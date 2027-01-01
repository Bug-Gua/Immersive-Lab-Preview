/* ==========================================================================
   HKBU AVA121 · Dual-Transport 'ILAB' TouchDesigner Bridge Client
   Primary Transport : Native Binary WebSocket (ws://host:port)
   Fallback Transport: Multiplexed HTTP Binary Bundles (http://host:port/api/*)
                       Automatically activates when campus/sandbox proxies block ws://

   ILAB Packet Format (16-byte Little-Endian Header + JPEG Payload):
     [0..3]   Magic ASCII 'ILAB' (0x49, 0x4C, 0x41, 0x42)
     [4]      uint8  surface_id (0=floor, 1=front, 2=back, 3=left, 4=right)
     [5]      uint8  tile_index (0..N-1)
     [6]      uint8  grid_cols  (1 for whole surface; 2 or 3 for Super-Res 4K)
     [7]      uint8  grid_rows  (1 or 2)
     [8..9]   uint16 width
     [10..11] uint16 height
     [12..15] uint32 frame_number
     [16..]   JPEG bytes from TOP.saveByteArray('.jpg', quality)
   ========================================================================== */
(function (global) {
  'use strict';

  class TDBridgeClient {
    constructor(callbacks) {
      this.cb = callbacks || {};
      this.ws = null;
      this.transport = 'none'; // 'ws' | 'http' | 'none'
      this.connected = false;
      this.host = '127.0.0.1';
      this.port = 9980;
      this.url = 'ws://127.0.0.1:9980';
      this.httpBase = 'http://127.0.0.1:9980';

      this.targetFps = 24;
      this.targetQuality = 0.78;
      this.paused = false;
      this._httpTimer = null;
      this._httpBusy = false;
      this._sessionId = 0;

      // Telemetry counters
      this.framesReceived = 0;
      this.bytesReceived = 0;
      this._fpsFrames = 0;
      this._roomFrames = 0;
      this._fpsBytes = 0;
      this._lastStatTime = performance.now();
      this.liveFps = 0;
      this.liveRoomFps = 0;
      this.liveMbps = 0;
      this.serverInfo = null;
      this.surfaceResolutions = {};
      this.awaitingSuperRes = false;
      this._inFlightDecodes = 0;
      this._maxInFlight = 8;
    }

    connect(host, port) {
      this.disconnect();
      const session = ++this._sessionId;

      let cleanHost = (host || '127.0.0.1').trim().replace(/^(ws|http)s?:\/\//, '').replace(/\/.*$/, '');
      const cleanPort = parseInt(port, 10) || 9980;
      // Match page hostname if opened directly from localhost vs 127.0.0.1
      if (
        (cleanHost === '127.0.0.1' && window.location.hostname === 'localhost') ||
        (cleanHost === 'localhost' && window.location.hostname === '127.0.0.1')
      ) {
        cleanHost = window.location.hostname;
      }

      this.host = cleanHost;
      this.port = cleanPort;
      this.url = 'ws://' + cleanHost + ':' + cleanPort;
      this.httpBase = 'http://' + cleanHost + ':' + cleanPort;

      if (this.cb.onStateChange) this.cb.onStateChange('connecting', this.url);

      let wsOpened = false;
      let fallbackAttempted = false;

      const tryHttpFallback = () => {
        if (fallbackAttempted || session !== this._sessionId) return;
        fallbackAttempted = true;
        this._startHttpTransport(session);
      };

      let ws;
      try {
        ws = new WebSocket(this.url);
      } catch (_) {
        tryHttpFallback();
        return;
      }

      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (session !== this._sessionId || this.ws !== ws) return;
        wsOpened = true;
        this.transport = 'ws';
        this.connected = true;
        this._resetTelemetry();
        if (this.cb.onStateChange) this.cb.onStateChange('connected', this.url);
        this.sendCommand({ cmd: 'hello', client: 'ImmersiveLabPreviewStudio', version: '1.1' });
      };

      ws.onmessage = ev => {
        if (session !== this._sessionId || this.ws !== ws) return;
        if (typeof ev.data === 'string') {
          this._handleTextMessage(ev.data);
        } else if (ev.data instanceof ArrayBuffer) {
          this._handleBinaryFrame(ev.data);
        }
      };

      ws.onerror = () => {
        if (session !== this._sessionId) return;
        if (!wsOpened) {
          try { ws.close(); } catch (_) {}
          this.ws = null;
          tryHttpFallback();
        }
      };

      ws.onclose = () => {
        if (session !== this._sessionId) return;
        if (!wsOpened) {
          this.ws = null;
          tryHttpFallback();
          return;
        }
        this.connected = false;
        this.transport = 'none';
        this.ws = null;
        if (this.cb.onStateChange) this.cb.onStateChange('disconnected', this.url);
      };
    }

    _startHttpTransport(session) {
      fetch(this.httpBase + '/api/status', { cache: 'no-store' })
        .then(res => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(info => {
          if (session !== this._sessionId) return;
          this.transport = 'http';
          this.connected = true;
          this._resetTelemetry();
          if (this.cb.onStateChange) this.cb.onStateChange('connected', this.httpBase + ' (HTTP)');
          this.serverInfo = info;
          if (this.cb.onServerInfo) this.cb.onServerInfo(info);
          this._scheduleNextHttpPoll(session, 10);
        })
        .catch(() => {
          if (session !== this._sessionId) return;
          this.connected = false;
          this.transport = 'none';
          const isHttps = window.location.protocol === 'https:';
          const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
          let hint = 'Connection failed (' + this.url + '). Make sure TouchDesigner is open and ImmersiveLabBridge is active.';
          if (isHttps && isSafari) {
            hint = 'Safari blocks local connections from HTTPS pages. Open in Chrome/Edge, or open index.html locally / via ' + this.httpBase;
          }
          if (this.cb.onStateChange) this.cb.onStateChange('error', hint);
        });
    }

    _scheduleNextHttpPoll(session, delayMs) {
      if (session !== this._sessionId || !this.connected || this.transport !== 'http') return;
      clearTimeout(this._httpTimer);
      this._httpTimer = setTimeout(() => this._pollHttpBundle(session), Math.max(8, delayMs));
    }

    setPaused(flag) {
      this.paused = !!flag;
      if (!this.paused) {
        this.awaitingSuperRes = false;
        if (this.connected && this.transport === 'http') {
          this._scheduleNextHttpPoll(this._sessionId, 10);
        }
      }
    }

    _pollHttpBundle(session) {
      if (session !== this._sessionId || !this.connected || this.transport !== 'http' || this.paused) return;
      if (this._httpBusy) {
        this._scheduleNextHttpPoll(session, 30);
        return;
      }
      this._httpBusy = true;
      const tStart = performance.now();
      const q = this.targetQuality.toFixed(2);

      fetch(this.httpBase + '/api/bundle?quality=' + q, { cache: 'no-store' })
        .then(res => {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.arrayBuffer();
        })
        .then(buf => {
          this._httpBusy = false;
          if (session !== this._sessionId || !this.connected || this.paused) return;
          this._unpackBundledFrames(buf);
          const interval = 1000 / Math.max(1, this.targetFps);
          const elapsed = performance.now() - tStart;
          this._scheduleNextHttpPoll(session, Math.max(16, interval - elapsed));
        })
        .catch(() => {
          this._httpBusy = false;
          if (session !== this._sessionId) return;
          this.disconnect();
        });
    }

    _unpackBundledFrames(bundleBuffer) {
      const view = new DataView(bundleBuffer);
      let offset = 0;
      const total = bundleBuffer.byteLength;
      while (offset + 4 <= total) {
        const pktLen = view.getUint32(offset, true);
        offset += 4;
        if (pktLen <= 16 || offset + pktLen > total) break;
        const pktBuf = bundleBuffer.slice(offset, offset + pktLen);
        this._handleBinaryFrame(pktBuf);
        offset += pktLen;
      }
    }

    disconnect() {
      this._sessionId++;
      clearTimeout(this._httpTimer);
      this._httpTimer = null;
      this._httpBusy = false;
      this.paused = false;
      this.awaitingSuperRes = false;
      const wasConnected = this.connected || this.ws !== null;
      this.connected = false;
      this.transport = 'none';
      if (this.ws) {
        const old = this.ws;
        this.ws = null;
        try { old.close(); } catch (_) {}
      }
      if (wasConnected && this.cb.onStateChange) {
        this.cb.onStateChange('disconnected', this.url);
      }
    }

    _resetTelemetry() {
      this._lastStatTime = performance.now();
      this._fpsFrames = 0;
      this._roomFrames = 0;
      this._fpsBytes = 0;
      this.surfaceResolutions = {};
    }

    sendCommand(payload) {
      if (this.transport === 'ws' && this.ws && this.connected && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(payload));
      }
    }

    setStreamConfig(fps, quality, resPreset) {
      this.targetFps = Math.max(5, Math.min(45, parseInt(fps, 10) || 24));
      this.targetQuality = Math.max(0.2, Math.min(0.98, parseFloat(quality) || 0.78));
      if (resPreset) {
        this.targetRes = resPreset;
      }
      const activeRes = this.targetRes || 'balanced';
      if (this.transport === 'ws') {
        this.sendCommand({
          cmd: 'config',
          fps: this.targetFps,
          quality: this.targetQuality,
          res: activeRes
        });
      } else if (this.transport === 'http' && this.connected) {
        fetch(
          this.httpBase + '/api/status?fps=' + this.targetFps +
          '&quality=' + this.targetQuality.toFixed(2) +
          '&res=' + encodeURIComponent(activeRes),
          { cache: 'no-store' }
        ).catch(() => {});
      }
    }

    requestSuperResSnapshot(quality) {
      const q = quality || 0.92;
      this.paused = true;
      this.awaitingSuperRes = true;
      clearTimeout(this._httpTimer);
      if (this.transport === 'ws') {
        this.sendCommand({
          cmd: 'superres_snapshot',
          quality: q
        });
      } else if (this.transport === 'http' && this.connected) {
        const session = this._sessionId;
        this._httpBusy = true;
        fetch(this.httpBase + '/api/superres?quality=' + q.toFixed(2), { cache: 'no-store' })
          .then(res => {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const resHeader = res.headers.get('X-ILAB-Resolution') || '3840x5400';
            const tilesHeader = parseInt(res.headers.get('X-ILAB-Tiles') || '16', 10);
            return res.arrayBuffer().then(buf => ({ buf: buf, resolution: resHeader, tiles: tilesHeader }));
          })
          .then(result => {
            this._httpBusy = false;
            if (session !== this._sessionId) return;
            const promises = this._unpackBundledFramesWithPromises(result.buf);
            Promise.all(promises).then(() => {
              this.awaitingSuperRes = false;
              if (this.cb.onSuperResComplete) {
                this.cb.onSuperResComplete({
                  type: 'superres_complete',
                  resolution: result.resolution,
                  tiles: result.tiles
                });
              }
            });
          })
          .catch(err => {
            this._httpBusy = false;
            this.setPaused(false);
            if (this.cb.onError) this.cb.onError('Super-Res capture failed: ' + err.message);
          });
      }
    }

    _unpackBundledFramesWithPromises(bundleBuffer) {
      const view = new DataView(bundleBuffer);
      let offset = 0;
      const total = bundleBuffer.byteLength;
      const tasks = [];
      while (offset + 4 <= total) {
        const pktLen = view.getUint32(offset, true);
        offset += 4;
        if (pktLen <= 16 || offset + pktLen > total) break;
        const pktBuf = bundleBuffer.slice(offset, offset + pktLen);
        const p = this._handleBinaryFrame(pktBuf);
        if (p) tasks.push(p);
        offset += pktLen;
      }
      return tasks;
    }

    _handleTextMessage(raw) {
      try {
        const msg = JSON.parse(raw);
        if (msg.type === 'hello' || msg.type === 'status') {
          this.serverInfo = msg;
          if (this.cb.onServerInfo) this.cb.onServerInfo(msg);
        } else if (msg.type === 'superres_complete') {
          this.awaitingSuperRes = false;
          if (this.cb.onSuperResComplete) this.cb.onSuperResComplete(msg);
        } else if (msg.type === 'error' && this.cb.onError) {
          this.cb.onError(msg.message || 'TouchDesigner bridge error');
        }
      } catch (_) {}
    }

    _handleBinaryFrame(buffer) {
      if (buffer.byteLength <= 16) return null;
      const view = new DataView(buffer);
      if (
        view.getUint8(0) !== 0x49 ||
        view.getUint8(1) !== 0x4C ||
        view.getUint8(2) !== 0x41 ||
        view.getUint8(3) !== 0x42
      ) {
        return null;
      }

      const surfaceId = view.getUint8(4);
      if (surfaceId > 5) return null;
      const tileIndex = view.getUint8(5);
      const gridCols = view.getUint8(6) || 1;
      const gridRows = view.getUint8(7) || 1;
      const width = view.getUint16(8, true);
      const height = view.getUint16(10, true);
      const frameNum = view.getUint32(12, true);

      const isSuperResTile = (gridCols > 1 || gridRows > 1);
      const isSuperResPacket = isSuperResTile || (this.awaitingSuperRes && surfaceId <= 4);
      if (this.paused && !isSuperResPacket) {
        return null;
      }

      this.framesReceived++;
      this.bytesReceived += buffer.byteLength;
      this._fpsFrames++;
      if (!isSuperResPacket && (surfaceId === 5 || surfaceId === 0)) {
        this._roomFrames++;
      }
      this._fpsBytes += buffer.byteLength;

      const now = performance.now();
      const elapsed = (now - this._lastStatTime) / 1000;
      if (elapsed >= 0.75 && !this.paused) {
        this.liveFps = Math.round(this._fpsFrames / elapsed);
        this.liveRoomFps = Math.round(this._roomFrames / elapsed);
        this.liveMbps = +(((this._fpsBytes * 8) / elapsed) / 1e6).toFixed(1);
        this._fpsFrames = 0;
        this._roomFrames = 0;
        this._fpsBytes = 0;
        this._lastStatTime = now;
        if (this.cb.onTelemetry) {
          this.cb.onTelemetry({
            fps: this.liveRoomFps,
            packetsPerSec: this.liveFps,
            mbps: this.liveMbps,
            surfaceResolutions: this.surfaceResolutions
          });
        }
      }

      if (!isSuperResPacket && this._inFlightDecodes >= this._maxInFlight) {
        return null;
      }

      const jpegSlice = new Uint8Array(buffer, 16);
      const blob = new Blob([jpegSlice], { type: 'image/jpeg' });
      const decodeSession = this._sessionId;

      this._inFlightDecodes++;
      return createImageBitmap(blob)
        .then(bitmap => {
          this._inFlightDecodes--;
          if (decodeSession !== this._sessionId || !this.connected) {
            bitmap.close();
            return;
          }
          const totalW = width * gridCols;
          const totalH = height * gridRows;
          if (surfaceId === 5) {
            delete this.surfaceResolutions[0];
            delete this.surfaceResolutions[1];
            this.surfaceResolutions[5] = totalW + '×' + totalH;
          } else {
            delete this.surfaceResolutions[5];
            this.surfaceResolutions[surfaceId] = totalW + '×' + totalH + (isSuperResTile ? ' (4K Tiled)' : '');
          }
          if (this.cb.onFrame) {
            this.cb.onFrame({
              surfaceId: surfaceId,
              tileIndex: tileIndex,
              gridCols: gridCols,
              gridRows: gridRows,
              width: width,
              height: height,
              frameNum: frameNum,
              isSuperRes: isSuperResPacket,
              bitmap: bitmap
            });
          }
          bitmap.close();
        })
        .catch(() => {
          this._inFlightDecodes--;
        });
    }
  }

  global.ImmersiveLab = global.ImmersiveLab || {};
  global.ImmersiveLab.TDBridgeClient = TDBridgeClient;
})(window);
