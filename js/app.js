/* ==========================================================================
   HKBU AVA121 · Immersive Lab 4K Preview Studio UI Controller
   ========================================================================== */
(function (global) {
  'use strict';

  const SPECS = global.ImmersiveLab.SPECS;
  const I18N = global.ImmersiveLab.I18N;
  const RoomEngine = global.ImmersiveLab.RoomEngine;
  const TDBridgeClient = global.ImmersiveLab.TDBridgeClient;

  const SVG_AUDIO_MUTED = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>';
  const SVG_AUDIO_ON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';

  const state = {
    lang: 'en',
    theme: 'dark',
    activeTab: 'media', // 'media' | 'td' | 'atlas360'
    activePreset: 'orbit',
    fitMode: 'fit', // 'fit' (aspect-preserving contain) | 'cover' | 'stretch'
    videoSourceMode: 'surfaces', // 'surfaces' (Tab 1) | 'atlas360' (Tab 3)
    videos: [], // active HTMLVideoElements for synchronized transport
    isPlaying: true,
    objectUrls: [],
    surfaceMeta: {}, // surfaceId -> { filename, width, height, diag, isVideo, fileBytes }
    surfaceErrors: {}, // surfaceId -> { key, params }
    surfaceVideoBytes: {}, // surfaceId -> active/pending video byte size
    surfaceLoadSeq: {}, // surfaceId -> monotonic sequence id
    globalLimitError: null, // { key, params } | null
    livePausedFor4K: false,
    tdResPreset: 'balanced',
    tdAsyncDma: false
  };

  let engine = null;
  let tdClient = null;

  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.zh[key] || key;
  }

  function fmt(key, params) {
    let msg = t(key);
    if (params) {
      Object.keys(params).forEach(k => {
        msg = msg.replace('{' + k + '}', String(params[k]));
      });
    }
    return msg;
  }

  function el(id) {
    return document.getElementById(id);
  }

  function renderAudioBtnState(btn, isUnmuted) {
    if (!btn) return;
    const on = Boolean(isUnmuted);
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = on ? SVG_AUDIO_ON : SVG_AUDIO_MUTED;
    const tip = on ? t('tipMuteAudio') : t('tipUnmuteAudio');
    btn.title = tip;
    btn.setAttribute('aria-label', tip);
  }

  function syncAtlas360AudioUI() {
    const row = el('atlas360-audio-row');
    const btn = el('btn-atlas360-audio');
    if (!row || !btn) return;
    const hasAtlas360Video = (state.videoSourceMode === 'atlas360' && state.videos.length > 0);
    row.hidden = !hasAtlas360Video;
    if (hasAtlas360Video) {
      renderAudioBtnState(btn, !state.videos[0].muted);
    } else {
      renderAudioBtnState(btn, false);
    }
  }

  function toggleSurfaceAudio(surfaceId) {
    const surf = engine && engine.getSurface(surfaceId);
    if (!surf || !surf.mediaEl || surf.mediaEl.tagName !== 'VIDEO') return;
    const vid = surf.mediaEl;
    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    if (!nextMuted) {
      vid.volume = 1.0;
      if (state.isPlaying && vid.paused) {
        vid.play().catch(() => {});
      }
    }
    renderAudioBtnState(el('audio-' + surfaceId), !vid.muted);
  }

  function toggleAtlas360Audio() {
    if (state.videoSourceMode !== 'atlas360' || !state.videos.length) return;
    const vid = state.videos[0];
    const nextMuted = !vid.muted;
    vid.muted = nextMuted;
    if (!nextMuted) {
      vid.volume = 1.0;
      if (state.isPlaying && vid.paused) {
        vid.play().catch(() => {});
      }
    }
    renderAudioBtnState(el('btn-atlas360-audio'), !vid.muted);
  }

  function revokeTrackedUrls() {
    while (state.objectUrls.length) {
      try { URL.revokeObjectURL(state.objectUrls.pop()); } catch (_) {}
    }
  }

  function cleanupVideos() {
    state.videos.forEach(v => {
      try {
        v.muted = true;
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch (_) {}
    });
    state.videos = [];
    updateTransportVisibility();
  }

  /* ---------------- Initialization ---------------- */

  function init() {
    // Check query param ?ws=host:port for 1-click launch from TouchDesigner
    const params = new URLSearchParams(window.location.search);
    if (params.get('lang') === 'en' || params.get('lang') === 'zh') {
      state.lang = params.get('lang');
    }

    engine = new RoomEngine(el('canvas-host'), {
      onCameraMove: updateHudAndRadar
    });

    tdClient = new TDBridgeClient({
      onStateChange: handleTdStateChange,
      onServerInfo: handleTdServerInfo,
      onTelemetry: handleTdTelemetry,
      onFrame: handleTdFrame,
      onSuperResComplete: handleSuperResComplete,
      onError: handleTdError
    });

    buildSurfaceSlotsUI();
    bindUIEvents();
    bindRadarEvents();
    applyLanguage();
    engine.applyCameraPreset('orbit');

    // Auto-connect if ?autoconnect=1 or served directly from TD Web Server DAT HTTP port
    if (params.get('port')) {
      el('td-port').value = params.get('port');
    }
    if (params.get('host')) {
      el('td-host').value = params.get('host');
    }
    if (params.get('autoconnect') === '1' || window.location.port === el('td-port').value) {
      switchTab('td');
      tdClient.connect(el('td-host').value, el('td-port').value);
    }

    setInterval(syncVideoTimelineUI, 200);
  }

  /* ---------------- Surface Slots & Aspect Ratio Diagnostics ---------------- */

  function buildSurfaceSlotsUI() {
    const container = el('surface-list');
    container.innerHTML = '';

    SPECS.surfaces.forEach(spec => {
      const card = document.createElement('div');
      card.className = 'surface-slot';
      card.id = 'slot-' + spec.id;
      card.dataset.surface = spec.id;

      const targetText = spec.viewportPx[0] + '×' + spec.viewportPx[1];

      card.innerHTML = [
        '<div class="slot-top">',
        '  <div class="slot-title">',
        '    <span class="swatch" style="background:var(' + spec.colorVar + ')"></span>',
        '    <span class="slot-label" data-sid="' + spec.id + '"></span>',
        '  </div>',
        '  <span class="slot-spec">' + targetText + '</span>',
        '</div>',
        '<div class="slot-meta">',
        '  <span class="slot-filename" id="fname-' + spec.id + '"></span>',
        '  <div class="btn-row">',
        '    <label class="btn btn-subtle" for="file-' + spec.id + '" data-i18n="pickFile"></label>',
        '    <input type="file" id="file-' + spec.id + '" accept="image/*,video/*" hidden>',
        '  </div>',
        '</div>',
        '<div class="slot-foot" id="foot-' + spec.id + '" hidden>',
        '  <div id="diag-' + spec.id + '" hidden></div>',
        '  <button type="button" class="btn btn-subtle btn-audio" id="audio-' + spec.id + '" aria-pressed="false" hidden></button>',
        '</div>'
      ].join('');

      const fileInput = card.querySelector('#file-' + spec.id);
      fileInput.addEventListener('change', ev => {
        if (ev.target.files && ev.target.files[0]) {
          loadFileIntoSurface(spec.id, ev.target.files[0]);
          ev.target.value = '';
        }
      });

      const audioBtn = card.querySelector('#audio-' + spec.id);
      renderAudioBtnState(audioBtn, false);
      audioBtn.addEventListener('click', ev => {
        ev.stopPropagation();
        toggleSurfaceAudio(spec.id);
      });

      // Individual slot drag & drop
      card.addEventListener('dragover', ev => {
        ev.preventDefault();
        card.classList.add('dragover');
      });
      card.addEventListener('dragleave', () => card.classList.remove('dragover'));
      card.addEventListener('drop', ev => {
        ev.preventDefault();
        card.classList.remove('dragover');
        if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
          loadFileIntoSurface(spec.id, ev.dataTransfer.files[0]);
        }
      });

      container.appendChild(card);
    });
  }

  function evaluateAspectRatio(spec, w, h) {
    if (!w || !h) return { ok: true, key: '' };
    const box = engine.computeFitBox(spec, w, h, state.fitMode);
    const sizeStr = box.activePhysW.toFixed(1) + '×' + box.activePhysH.toFixed(1);

    if (state.fitMode === 'fit') {
      if (box.exactMatch) {
        return { ok: true, key: 'fitFullOk', size: sizeStr };
      }
      return { ok: true, key: 'fitPreserved', size: sizeStr };
    }

    if (state.fitMode === 'cover') {
      if (box.exactMatch) {
        return { ok: true, key: 'fitFullOk', size: sizeStr };
      }
      return { ok: true, key: 'fitCropped', size: sizeStr };
    }

    // Stretch mode: warn if ratio differs from physical wall ratio
    const ratio = w / h;
    const physRatio = spec.physical[0] / spec.physical[1];
    if (spec.needs3to1Fix) {
      if (Math.abs(ratio - 3840 / 1080) < 0.12) {
        return { ok: false, key: 'warn1080Stretch' };
      }
      if (Math.abs(ratio - 3.0) <= 0.12) {
        return { ok: true, key: 'ratioOk3to1' };
      }
      return { ok: false, key: 'warnOtherRatio', target: '3:1 (3840×1280)' };
    }
    if (Math.abs(ratio - physRatio) / physRatio <= 0.08) {
      return { ok: true, key: 'ratioOk' };
    }
    return {
      ok: false,
      key: 'warnOtherRatio',
      target: spec.authoredPx[0] + '×' + spec.authoredPx[1]
    };
  }

  function renderGlobalLimitAlert() {
    const box = el('media-limit-alert');
    if (!box) return;
    if (!state.globalLimitError) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.hidden = false;
    box.textContent = fmt(state.globalLimitError.key, state.globalLimitError.params);
  }

  function setGlobalLimitAlert(errObj) {
    state.globalLimitError = errObj || null;
    renderGlobalLimitAlert();
  }

  function renderSlotMeta(surfaceId) {
    const meta = state.surfaceMeta[surfaceId];
    const slotErr = state.surfaceErrors[surfaceId];
    const fnameEl = el('fname-' + surfaceId);
    const diagEl = el('diag-' + surfaceId);
    const footEl = el('foot-' + surfaceId);
    const audioBtn = el('audio-' + surfaceId);
    if (!fnameEl || !diagEl) return;

    const surf = engine && engine.getSurface(surfaceId);
    const hasVideo = Boolean(meta && meta.isVideo && surf && surf.mediaEl && surf.mediaEl.tagName === 'VIDEO');
    if (audioBtn) {
      audioBtn.hidden = !hasVideo;
      renderAudioBtnState(audioBtn, hasVideo ? !surf.mediaEl.muted : false);
    }

    if (!meta) {
      fnameEl.textContent = t('demoPattern');
      if (slotErr) {
        diagEl.hidden = false;
        diagEl.className = 'slot-error';
        diagEl.textContent = fmt(slotErr.key, slotErr.params);
      } else {
        diagEl.hidden = true;
        diagEl.className = '';
        diagEl.textContent = '';
      }
      if (footEl) footEl.hidden = Boolean(diagEl.hidden && (!audioBtn || audioBtn.hidden));
      return;
    }

    const spec = SPECS.surfaces.find(s => s.id === surfaceId);
    if (spec && meta.width && meta.height) {
      meta.diag = evaluateAspectRatio(spec, meta.width, meta.height);
    }

    const durTag = (meta.isVideo && meta.durationSec > 0)
      ? (' · ' + Math.round(meta.durationSec) + 's')
      : '';
    fnameEl.textContent = meta.filename + (meta.width ? (' · ' + meta.width + '×' + meta.height) : '') + durTag;

    if (slotErr) {
      diagEl.hidden = false;
      diagEl.className = 'slot-error';
      diagEl.textContent = fmt(slotErr.key, slotErr.params);
    } else if (meta.diag && meta.diag.key) {
      let msg = t(meta.diag.key);
      if (meta.diag.target) {
        msg = msg.replace('{target}', meta.diag.target);
      }
      if (meta.diag.size) {
        msg = msg.replace('{size}', meta.diag.size);
      }
      diagEl.hidden = false;
      diagEl.className = meta.diag.ok ? 'slot-ok' : 'slot-warning';
      diagEl.textContent = msg;
    } else {
      diagEl.hidden = true;
    }

    if (footEl) footEl.hidden = Boolean(diagEl.hidden && (!audioBtn || audioBtn.hidden));
  }

  function isVideoFile(file) {
    return Boolean(file && (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)));
  }

  function validateFileSizeLimits(file, replaceSurfaceId) {
    const limits = SPECS.mediaLimits || {
      maxVideoMB: 600,
      maxAtlas360VideoMB: 3072,
      maxImageMB: 50,
      maxTotalVideoMB: 3000,
      maxDurationSec: 900
    };
    const isVideo = isVideoFile(file);
    const sizeMB = file.size / (1024 * 1024);

    if (isVideo) {
      if (replaceSurfaceId) {
        if (sizeMB > limits.maxVideoMB) {
          return {
            ok: false,
            err: { key: 'errVideoSize', params: { size: Math.round(sizeMB), max: limits.maxVideoMB } }
          };
        }
        let otherBytes = 0;
        Object.keys(state.surfaceVideoBytes).forEach(sid => {
          if (sid !== replaceSurfaceId) {
            otherBytes += (state.surfaceVideoBytes[sid] || 0);
          }
        });
        const totalMB = (otherBytes + file.size) / (1024 * 1024);
        if (totalMB > limits.maxTotalVideoMB) {
          return {
            ok: false,
            err: { key: 'errTotalVideoSize', params: { size: Math.round(totalMB), max: limits.maxTotalVideoMB } }
          };
        }
      } else {
        const atlasMaxMB = limits.maxAtlas360VideoMB || 3072;
        if (sizeMB > atlasMaxMB) {
          return {
            ok: false,
            err: {
              key: 'errAtlas360VideoSize',
              params: { size: (sizeMB / 1024).toFixed(2), max: Math.round(atlasMaxMB / 1024) }
            }
          };
        }
      }
    } else if (sizeMB > limits.maxImageMB) {
      return {
        ok: false,
        err: { key: 'errImageSize', params: { size: Math.round(sizeMB), max: limits.maxImageMB } }
      };
    }

    return { ok: true, isVideo: isVideo };
  }

  /**
   * Returns the active video element with the LONGEST finite duration so the
   * playable timeline always adapts to the longest uploaded video rather than videos[0].
   */
  function getMasterVideo() {
    if (!state.videos.length) return null;
    let best = state.videos[0];
    let bestDur = (isFinite(best.duration) && best.duration > 0) ? best.duration : 0;
    for (let i = 1; i < state.videos.length; i++) {
      const v = state.videos[i];
      const d = (isFinite(v.duration) && v.duration > 0) ? v.duration : 0;
      if (d > bestDur) {
        best = v;
        bestDur = d;
      }
    }
    return best;
  }

  function loadMediaElementFromFile(file, onReady, onError) {
    const limits = SPECS.mediaLimits || { maxVideoMB: 600, maxImageMB: 50, maxTotalVideoMB: 3000, maxDurationSec: 900 };
    const isVideo = isVideoFile(file);
    const url = URL.createObjectURL(file);

    function failAndCleanup(videoEl, errObj) {
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute('src');
          videoEl.load();
        } catch (_) {}
      }
      try { URL.revokeObjectURL(url); } catch (_) {}
      if (onError) onError(errObj);
    }

    if (isVideo) {
      const video = document.createElement('video');
      video.src = url;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.crossOrigin = 'anonymous';
      video.preload = 'auto';

      let settled = false;

      video.addEventListener('loadedmetadata', () => {
        if (settled) return;
        settled = true;
        const dur = video.duration;
        if (isFinite(dur) && dur > limits.maxDurationSec) {
          failAndCleanup(video, {
            key: 'errVideoDuration',
            params: { dur: Math.round(dur), max: limits.maxDurationSec }
          });
          return;
        }

        state.objectUrls.push(url);
        const tex = new THREE.VideoTexture(video);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        onReady(tex, video, video.videoWidth, video.videoHeight, true, isFinite(dur) ? dur : 0, url);
      }, { once: true });

      video.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        failAndCleanup(video, { key: 'errMediaDecode', params: { name: file.name } });
      }, { once: true });

      video.load();
    } else {
      const img = new Image();
      img.onload = () => {
        state.objectUrls.push(url);
        const tex = new THREE.Texture(img);
        tex.needsUpdate = true;
        onReady(tex, img, img.naturalWidth, img.naturalHeight, false, 0, url);
      };
      img.onerror = () => {
        failAndCleanup(null, { key: 'errMediaDecode', params: { name: file.name } });
      };
      img.src = url;
    }
  }

  function registerActiveVideo(video) {
    const prevMaster = getMasterVideo();
    const prevTime = prevMaster ? (prevMaster.currentTime || 0) : 0;
    state.videos.push(video);
    if (prevMaster && isFinite(video.duration) && video.duration > 0) {
      try {
        video.currentTime = prevTime % video.duration;
      } catch (_) {}
    }
    if (state.isPlaying) {
      video.play().catch(() => {});
    }
    updateTransportVisibility();
    syncVideoTimelineUI();
  }

  function loadFileIntoSurface(surfaceId, file) {
    const spec = SPECS.surfaces.find(s => s.id === surfaceId);
    if (!spec || !file) return;

    const sizeCheck = validateFileSizeLimits(file, surfaceId);
    if (!sizeCheck.ok) {
      state.surfaceErrors[surfaceId] = sizeCheck.err;
      setGlobalLimitAlert(sizeCheck.err);
      renderSlotMeta(surfaceId);
      return;
    }

    if (tdClient && tdClient.connected) tdClient.disconnect();
    setGlobalLimitAlert(null);
    delete state.surfaceErrors[surfaceId];

    const prevCommittedBytes = (state.surfaceMeta[surfaceId] && state.surfaceMeta[surfaceId].isVideo)
      ? (state.surfaceMeta[surfaceId].fileBytes || 0)
      : 0;
    state.surfaceVideoBytes[surfaceId] = sizeCheck.isVideo ? file.size : 0;

    const seq = (state.surfaceLoadSeq[surfaceId] || 0) + 1;
    state.surfaceLoadSeq[surfaceId] = seq;

    loadMediaElementFromFile(
      file,
      (tex, mediaEl, w, h, isVideo, durationSec, blobUrl) => {
        if (state.surfaceLoadSeq[surfaceId] !== seq) {
          if (isVideo && mediaEl) {
            try { mediaEl.pause(); mediaEl.removeAttribute('src'); mediaEl.load(); } catch (_) {}
          }
          tex.dispose();
          try { URL.revokeObjectURL(blobUrl); } catch (_) {}
          return;
        }

        // If transitioning back from Tab 3 (Atlas / 360°) to Tab 1 (5 Surfaces), retire Tab 3 video cleanly
        const hadAtlasOr360 = (
          state.videoSourceMode === 'atlas360' ||
          engine.contentMode === 'equirect' ||
          SPECS.surfaces.some(s => engine.getSurface(s.id).sourceType === 'atlas')
        );
        if (hadAtlasOr360) {
          cleanupVideos();
          SPECS.surfaces.forEach(s => {
            if (s.id !== surfaceId) engine.resetSurfaceToCalibration(s.id);
          });
          el('atlas-file-info').style.color = '';
          el('atlas-file-info').textContent = 'Floor + Front + Back + Left/Right';
          el('equirect-file-info').style.color = '';
          el('equirect-file-info').textContent = 'Sweet Spot (0, 1.5, 0) → 5 Walls';
          el('equirect-yaw-row').hidden = true;
        }

        // Cleanly retire previous video on this surface only after the new media validated
        const surf = engine.getSurface(surfaceId);
        if (surf && surf.mediaEl && surf.mediaEl.tagName === 'VIDEO') {
          try {
            surf.mediaEl.muted = true;
            surf.mediaEl.pause();
            surf.mediaEl.removeAttribute('src');
            surf.mediaEl.load();
          } catch (_) {}
          state.videos = state.videos.filter(v => v !== surf.mediaEl);
        }

        state.videoSourceMode = 'surfaces';
        engine.setSurfaceTexture(surfaceId, tex, mediaEl, 'media', w, h);

        if (isVideo) {
          registerActiveVideo(mediaEl);
        } else {
          updateTransportVisibility();
          syncVideoTimelineUI();
        }

        delete state.surfaceErrors[surfaceId];
        state.surfaceVideoBytes[surfaceId] = isVideo ? file.size : 0;
        state.surfaceMeta[surfaceId] = {
          filename: file.name,
          width: w,
          height: h,
          isVideo: isVideo,
          fileBytes: file.size,
          durationSec: durationSec,
          diag: evaluateAspectRatio(spec, w, h)
        };
        renderSlotMeta(surfaceId);
      },
      errObj => {
        if (state.surfaceLoadSeq[surfaceId] !== seq) return;
        state.surfaceVideoBytes[surfaceId] = prevCommittedBytes;
        state.surfaceErrors[surfaceId] = errObj;
        setGlobalLimitAlert(errObj);
        renderSlotMeta(surfaceId);
      }
    );
  }

  function handleBatchFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const patterns = [
      { id: 'floor', re: /(floor|ground|bottom|地)/i },
      { id: 'front', re: /(front|fwd|前)/i },
      { id: 'back', re: /(back|rear|后|後)/i },
      { id: 'left', re: /(left|door|左)/i },
      { id: 'right', re: /(right|右)/i }
    ];

    const unmatched = [];
    const assigned = {};

    files.forEach(f => {
      const hit = patterns.find(p => p.re.test(f.name) && !assigned[p.id]);
      if (hit) {
        assigned[hit.id] = f;
      } else {
        unmatched.push(f);
      }
    });

    // Assign remaining files in order to unfilled slots if user dropped <=5 unnamed files
    SPECS.surfaces.forEach(s => {
      if (!assigned[s.id] && unmatched.length > 0 && files.length <= 5) {
        assigned[s.id] = unmatched.shift();
      }
    });

    Object.keys(assigned).forEach(sid => {
      loadFileIntoSurface(sid, assigned[sid]);
    });
  }

  /* ---------------- Master Atlas (3840×5400) & 360° Equirectangular ---------------- */

  function clearIndividualSurfaceState() {
    SPECS.surfaces.forEach(s => {
      state.surfaceLoadSeq[s.id] = (state.surfaceLoadSeq[s.id] || 0) + 1;
    });
    state.surfaceMeta = {};
    state.surfaceErrors = {};
    state.surfaceVideoBytes = {};
    setGlobalLimitAlert(null);
    SPECS.surfaces.forEach(s => renderSlotMeta(s.id));
  }

  function loadMasterAtlasFile(file) {
    const infoEl = el('atlas-file-info');
    const sizeCheck = validateFileSizeLimits(file, null);
    if (!sizeCheck.ok) {
      infoEl.textContent = fmt(sizeCheck.err.key, sizeCheck.err.params);
      infoEl.style.color = 'var(--bad)';
      return;
    }
    if (tdClient && tdClient.connected) tdClient.disconnect();
    loadMediaElementFromFile(
      file,
      (tex, mediaEl, w, h, isVideo) => {
        cleanupVideos();
        clearIndividualSurfaceState();
        state.videoSourceMode = isVideo ? 'atlas360' : 'surfaces';
        engine.setMasterAtlasSource(tex, mediaEl);
        if (isVideo) {
          registerActiveVideo(mediaEl);
        } else {
          updateTransportVisibility();
        }
        el('equirect-yaw-row').hidden = true;
        el('equirect-file-info').style.color = '';
        el('equirect-file-info').textContent = 'Sweet Spot (0, 1.5, 0) → 5 Walls';
        infoEl.style.color = '';
        infoEl.textContent = file.name + ' · ' + w + '×' + h + ' px';
      },
      errObj => {
        infoEl.textContent = fmt(errObj.key, errObj.params);
        infoEl.style.color = 'var(--bad)';
      }
    );
  }

  function loadEquirectFile(file) {
    const infoEl = el('equirect-file-info');
    const sizeCheck = validateFileSizeLimits(file, null);
    if (!sizeCheck.ok) {
      infoEl.textContent = fmt(sizeCheck.err.key, sizeCheck.err.params);
      infoEl.style.color = 'var(--bad)';
      return;
    }
    if (tdClient && tdClient.connected) tdClient.disconnect();
    loadMediaElementFromFile(
      file,
      (tex, mediaEl, w, h, isVideo) => {
        cleanupVideos();
        clearIndividualSurfaceState();
        state.videoSourceMode = isVideo ? 'atlas360' : 'surfaces';
        engine.setEquirectSource(tex, mediaEl);
        if (isVideo) {
          registerActiveVideo(mediaEl);
        } else {
          updateTransportVisibility();
        }
        el('atlas-file-info').style.color = '';
        el('atlas-file-info').textContent = 'Floor + Front + Back + Left/Right';
        infoEl.style.color = '';
        infoEl.textContent = file.name + ' · ' + w + '×' + h + ' px (360°)';
        el('equirect-yaw-row').hidden = false;
      },
      errObj => {
        infoEl.textContent = fmt(errObj.key, errObj.params);
        infoEl.style.color = 'var(--bad)';
      }
    );
  }

  /* ---------------- Synchronized Multi-Video Transport ---------------- */

  function updateTransportVisibility() {
    el('transport-bar').hidden = state.videos.length === 0;
    syncAtlas360AudioUI();
  }

  function togglePlayPause() {
    state.isPlaying = !state.isPlaying;
    el('btn-play-pause').textContent = state.isPlaying ? '⏸' : '▶';
    const master = getMasterVideo();
    const refTime = master ? (master.currentTime || 0) : 0;
    state.videos.forEach(v => {
      try {
        const vDur = (isFinite(v.duration) && v.duration > 0) ? v.duration : 0;
        const expected = (v === master || !vDur) ? refTime : (refTime % vDur);
        let drift = Math.abs((v.currentTime || 0) - expected);
        if (vDur > 0) drift = Math.min(drift, Math.abs(vDur - drift));
        if (drift > 0.12) v.currentTime = expected;
        if (state.isPlaying) v.play().catch(() => {});
        else v.pause();
      } catch (_) {}
    });
  }

  function syncVideoTimelineUI() {
    const master = getMasterVideo();
    if (!master) return;
    const dur = master.duration || 0;
    const cur = master.currentTime || 0;
    if (dur > 0 && isFinite(dur)) {
      el('video-scrub').value = String(Math.round((cur / dur) * 1000));
      el('video-time').textContent = cur.toFixed(1) + 's / ' + dur.toFixed(0) + 's';
    }
  }

  /* ---------------- TouchDesigner Live Bridge Callbacks ---------------- */

  function handleTdStateChange(status, detail) {
    const badge = el('status-badge');
    const txt = el('status-text');
    const btnConn = el('btn-td-connect');
    const btnDisc = el('btn-td-disconnect');
    const btnSnap = el('btn-td-superres');

    if (status === 'connected') {
      badge.dataset.state = 'live';
      txt.textContent = t('statusLive');
      btnConn.disabled = true;
      btnDisc.disabled = false;
      btnSnap.disabled = false;
      el('td-error-box').hidden = true;
      state.livePausedFor4K = false;
      // Push initial FPS, quality & resolution settings
      tdClient.setStreamConfig(
        parseInt(el('td-fps').value, 10) || 24,
        parseFloat(el('td-quality').value) || 0.78,
        state.tdResPreset || 'balanced'
      );
    } else if (status === 'connecting') {
      badge.dataset.state = 'warn';
      txt.textContent = t('statusConnecting');
      btnConn.disabled = true;
      btnDisc.disabled = false;
    } else {
      badge.dataset.state = 'idle';
      txt.textContent = t('statusIdle');
      btnConn.disabled = false;
      btnDisc.disabled = true;
      btnSnap.disabled = true;
      if (detail && status === 'error') {
        handleTdError(detail);
      }
    }
  }

  function handleTdServerInfo(info) {
    el('td-info-template').textContent = info.template || 'Custom';
    state.tdAsyncDma = Boolean(info.asyncDma);
    if (info.res) {
      state.tdResPreset = info.res;
      document.querySelectorAll('[data-td-res]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.tdRes === info.res));
      });
    }
    if (info.nonCommercial) {
      const licName = (info.licenseType && info.licenseType !== 'Paid / Educational') ? info.licenseType : 'Non-Commercial';
      el('td-info-license').textContent = licName + ' (1280 cap bypassed)';
    } else {
      const licName = info.licenseType || 'Paid / Educational';
      el('td-info-license').textContent = licName + ' (Full 3840×5400)';
    }
    el('btn-td-superres').disabled = !tdClient.connected;
  }

  function handleTdTelemetry(stats) {
    const fpsText = (typeof stats.fps === 'number' && stats.fps > 0)
      ? (stats.fps + ' fps')
      : (stats.packetsPerSec + ' pkt/s');
    el('td-info-rate').textContent = fpsText + ' · ' + stats.mbps + ' Mbps';
    if (stats.surfaceResolutions[5]) {
      const dmaTag = state.tdAsyncDma ? ' · Async DMA' : '';
      el('td-info-res').textContent = '5-in-1 GPU Pack ' + stats.surfaceResolutions[5] + dmaTag;
    } else {
      const floorRes = stats.surfaceResolutions[0] || '—';
      const frontRes = stats.surfaceResolutions[1] || '—';
      el('td-info-res').textContent = 'Floor ' + floorRes + ' | Front ' + frontRes;
    }
  }

  function handleTdFrame(frame) {
    if (state.livePausedFor4K && !frame.isSuperRes) {
      return; // Freeze the Super-Res snapshot until user resumes live stream
    }
    engine.blitLiveTile(
      frame.surfaceId,
      frame.bitmap,
      frame.tileIndex,
      frame.gridCols,
      frame.gridRows
    );
  }

  function handleSuperResComplete(msg) {
    state.livePausedFor4K = true;
    el('td-superres-banner').hidden = false;
    const tag = (msg.tiles === 16) ? ' (16-Tile True 4K Locked)' : ' (5-Surface High-Res Locked)';
    el('td-info-res').textContent = (msg.resolution || '3840×5400') + tag;
  }

  function handleTdError(errMsg) {
    const box = el('td-error-box');
    box.hidden = false;
    box.textContent = errMsg;
  }

  /* ---------------- HUD, Camera Presets & Mini Top-Down Radar ---------------- */

  function selectCameraPreset(presetId) {
    state.activePreset = presetId;
    document.querySelectorAll('[data-cam]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.cam === presetId));
    });
    engine.applyCameraPreset(presetId);
  }

  function updateHudAndRadar(info) {
    const posEl = el('hud-pos');
    const distEl = el('hud-sweet');
    const radarDot = el('radar-you');
    const radarCone = el('radar-cone');

    if (!info.pos) {
      posEl.textContent = (info.navMode === 'unfold') ? '2D Atlas · 3840 × 5400 px' : '3D Room · 10.5 × 6.0 × 3.5 m';
      distEl.textContent = 'Sweet Spot: (0.0, 1.5, 0.0) m';
      radarDot.setAttribute('cx', '0');
      radarDot.setAttribute('cy', '0');
      radarCone.setAttribute('visibility', 'hidden');
      return;
    }

    const x = info.pos.x;
    const y = info.pos.y;
    const z = info.pos.z;
    posEl.textContent = 'Eye: (' + x.toFixed(2) + ', ' + y.toFixed(2) + ', ' + z.toFixed(2) + ') m';
    const d = info.distFromSweetSpot;
    if (d < 0.25) {
      distEl.textContent = '★ At Sweet Spot (0° 3D error)';
    } else {
      distEl.textContent = 'Offset from Sweet Spot: ' + d.toFixed(2) + ' m';
    }

    radarDot.setAttribute('cx', x.toFixed(2));
    radarDot.setAttribute('cy', z.toFixed(2));
    radarCone.setAttribute('visibility', 'visible');

    const len = 1.55;
    const spread = 0.48;
    const aLeft = info.yaw + spread;
    const aRight = info.yaw - spread;
    const x1 = x - Math.sin(aLeft) * len;
    const z1 = z - Math.cos(aLeft) * len;
    const x2 = x - Math.sin(aRight) * len;
    const z2 = z - Math.cos(aRight) * len;
    radarCone.setAttribute('points', [
      x.toFixed(2) + ',' + z.toFixed(2),
      x1.toFixed(2) + ',' + z1.toFixed(2),
      x2.toFixed(2) + ',' + z2.toFixed(2)
    ].join(' '));
  }

  function bindRadarEvents() {
    const svg = el('radar-svg');
    let dragging = false;

    function moveFromEvent(ev) {
      const pt = svg.createSVGPoint();
      pt.x = ev.clientX;
      pt.y = ev.clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return;
      const p = pt.matrixTransform(ctm.inverse());
      state.activePreset = 'sweet';
      document.querySelectorAll('[data-cam]').forEach(btn => btn.setAttribute('aria-pressed', 'false'));
      engine.teleportViewer(p.x, p.y);
    }

    svg.addEventListener('pointerdown', ev => {
      dragging = true;
      svg.setPointerCapture(ev.pointerId);
      moveFromEvent(ev);
    });
    svg.addEventListener('pointermove', ev => {
      if (dragging) moveFromEvent(ev);
    });
    svg.addEventListener('pointerup', () => { dragging = false; });
    svg.addEventListener('pointercancel', () => { dragging = false; });
  }

  /* ---------------- Tabs, Language & Event Wiring ---------------- */

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.mode-tab').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === tabId));
    });
    el('sec-media').hidden = (tabId !== 'media');
    el('sec-td').hidden = (tabId !== 'td');
    el('sec-atlas360').hidden = (tabId !== 'atlas360');
  }

  function applyLanguage() {
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const key = node.dataset.i18n;
      node.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(node => {
      const key = node.dataset.i18nHtml;
      node.innerHTML = t(key);
    });
    document.querySelectorAll('.slot-label').forEach(node => {
      const spec = SPECS.surfaces.find(s => s.id === node.dataset.sid);
      if (spec) {
        node.textContent = (state.lang === 'en') ? spec.labelEn : spec.labelZh;
      }
    });
    SPECS.surfaces.forEach(s => renderSlotMeta(s.id));
    renderGlobalLimitAlert();
    syncAtlas360AudioUI();
    document.documentElement.lang = (state.lang === 'en') ? 'en' : 'zh-HK';
    el('btn-lang').textContent = (state.lang === 'zh') ? 'EN' : '中文';
    if (!tdClient.connected) {
      el('status-text').textContent = t('statusIdle');
    } else {
      el('status-text').textContent = t('statusLive');
    }
  }

  function bindUIEvents() {
    // Mode tabs
    document.querySelectorAll('.mode-tab').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Camera presets
    document.querySelectorAll('[data-cam]').forEach(btn => {
      btn.addEventListener('click', () => selectCameraPreset(btn.dataset.cam));
    });

    // Spatial Overlays
    document.querySelectorAll('[data-ov]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.ov;
        const next = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(next));
        engine.setOverlay(key, next);
      });
    });

    // Surface Media Fit Mode (fit = aspect-preserving contain, cover, stretch)
    document.querySelectorAll('[data-fit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.fit;
        state.fitMode = mode;
        document.querySelectorAll('[data-fit]').forEach(b => {
          b.setAttribute('aria-pressed', String(b.dataset.fit === mode));
        });
        engine.setMediaFitMode(mode);
        SPECS.surfaces.forEach(s => renderSlotMeta(s.id));
      });
    });

    // Batch 5-file dropzone
    const batchDrop = el('batch-dropzone');
    const batchInput = el('batch-file-input');
    batchDrop.addEventListener('click', () => batchInput.click());
    batchInput.addEventListener('change', ev => {
      handleBatchFiles(ev.target.files);
      ev.target.value = '';
    });
    batchDrop.addEventListener('dragover', ev => {
      ev.preventDefault();
      batchDrop.classList.add('dragover');
    });
    batchDrop.addEventListener('dragleave', () => batchDrop.classList.remove('dragover'));
    batchDrop.addEventListener('drop', ev => {
      ev.preventDefault();
      batchDrop.classList.remove('dragover');
      if (ev.dataTransfer && ev.dataTransfer.files) {
        handleBatchFiles(ev.dataTransfer.files);
      }
    });

    // Reset calibration pattern
    el('btn-reset-demo').addEventListener('click', () => {
      if (tdClient && tdClient.connected) tdClient.disconnect();
      SPECS.surfaces.forEach(s => {
        state.surfaceLoadSeq[s.id] = (state.surfaceLoadSeq[s.id] || 0) + 1;
      });
      state.videoSourceMode = 'surfaces';
      cleanupVideos();
      revokeTrackedUrls();
      state.surfaceMeta = {};
      state.surfaceErrors = {};
      state.surfaceVideoBytes = {};
      setGlobalLimitAlert(null);
      state.livePausedFor4K = false;
      el('td-superres-banner').hidden = true;
      el('equirect-yaw-row').hidden = true;
      el('atlas-file-info').style.color = '';
      el('atlas-file-info').textContent = 'Floor + Front + Back + Left/Right';
      el('equirect-file-info').style.color = '';
      el('equirect-file-info').textContent = 'Sweet Spot (0, 1.5, 0) → 5 Walls';
      engine.resetAllToCalibration();
      SPECS.surfaces.forEach(s => renderSlotMeta(s.id));
    });

    // Master Atlas & 360 dropzones
    const atlasDrop = el('atlas-dropzone');
    const atlasInput = el('atlas-file-input');
    atlasDrop.addEventListener('click', () => atlasInput.click());
    atlasInput.addEventListener('change', ev => {
      if (ev.target.files && ev.target.files[0]) loadMasterAtlasFile(ev.target.files[0]);
      ev.target.value = '';
    });
    atlasDrop.addEventListener('dragover', ev => { ev.preventDefault(); atlasDrop.classList.add('dragover'); });
    atlasDrop.addEventListener('dragleave', () => atlasDrop.classList.remove('dragover'));
    atlasDrop.addEventListener('drop', ev => {
      ev.preventDefault();
      atlasDrop.classList.remove('dragover');
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
        loadMasterAtlasFile(ev.dataTransfer.files[0]);
      }
    });

    const eqDrop = el('equirect-dropzone');
    const eqInput = el('equirect-file-input');
    eqDrop.addEventListener('click', () => eqInput.click());
    eqInput.addEventListener('change', ev => {
      if (ev.target.files && ev.target.files[0]) loadEquirectFile(ev.target.files[0]);
      ev.target.value = '';
    });
    eqDrop.addEventListener('dragover', ev => { ev.preventDefault(); eqDrop.classList.add('dragover'); });
    eqDrop.addEventListener('dragleave', () => eqDrop.classList.remove('dragover'));
    eqDrop.addEventListener('drop', ev => {
      ev.preventDefault();
      eqDrop.classList.remove('dragover');
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0]) {
        loadEquirectFile(ev.dataTransfer.files[0]);
      }
    });

    el('equirect-yaw').addEventListener('input', ev => {
      const deg = parseInt(ev.target.value, 10) || 0;
      el('equirect-yaw-val').textContent = deg + '°';
      engine.setEquirectYaw(deg);
    });

    // Video Transport & Audio Output Toggle
    el('btn-play-pause').addEventListener('click', togglePlayPause);
    el('btn-restart-video').addEventListener('click', () => {
      state.videos.forEach(v => { try { v.currentTime = 0; } catch (_) {} });
      syncVideoTimelineUI();
    });
    el('btn-atlas360-audio').addEventListener('click', toggleAtlas360Audio);
    el('video-scrub').addEventListener('input', ev => {
      const master = getMasterVideo();
      if (!master) return;
      const dur = master.duration || 0;
      if (dur > 0 && isFinite(dur)) {
        const frac = Math.min(1, Math.max(0, parseInt(ev.target.value, 10) / 1000));
        const rawTarget = frac * dur;
        const clampedMasterT = Math.min(rawTarget, Math.max(0, dur - 0.01));
        state.videos.forEach(v => {
          try {
            const vDur = (isFinite(v.duration) && v.duration > 0) ? v.duration : 0;
            if (v === master || !vDur || Math.abs(vDur - dur) < 0.02) {
              v.currentTime = Math.min(clampedMasterT, Math.max(0, (vDur || dur) - 0.01));
            } else {
              v.currentTime = rawTarget % vDur;
            }
          } catch (_) {}
        });
        syncVideoTimelineUI();
      }
    });

    // TD Live controls
    el('btn-td-connect').addEventListener('click', () => {
      tdClient.connect(el('td-host').value, el('td-port').value);
    });
    el('btn-td-disconnect').addEventListener('click', () => {
      tdClient.disconnect();
    });
    el('td-fps').addEventListener('input', ev => {
      const fps = parseInt(ev.target.value, 10) || 24;
      el('td-fps-val').textContent = fps + ' fps';
      tdClient.setStreamConfig(fps, parseFloat(el('td-quality').value) || 0.78, state.tdResPreset);
    });
    el('td-quality').addEventListener('input', ev => {
      const q = parseFloat(ev.target.value) || 0.78;
      el('td-quality-val').textContent = Math.round(q * 100) + '%';
      tdClient.setStreamConfig(parseInt(el('td-fps').value, 10) || 24, q, state.tdResPreset);
    });
    document.querySelectorAll('[data-td-res]').forEach(btn => {
      btn.addEventListener('click', () => {
        const res = btn.dataset.tdRes || 'balanced';
        state.tdResPreset = res;
        document.querySelectorAll('[data-td-res]').forEach(b => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        tdClient.setStreamConfig(
          parseInt(el('td-fps').value, 10) || 24,
          parseFloat(el('td-quality').value) || 0.78,
          res
        );
      });
    });
    el('btn-td-superres').addEventListener('click', () => {
      state.livePausedFor4K = false;
      el('td-superres-banner').hidden = true;
      tdClient.requestSuperResSnapshot(0.92);
    });
    el('btn-resume-live').addEventListener('click', () => {
      state.livePausedFor4K = false;
      el('td-superres-banner').hidden = true;
      tdClient.setPaused(false);
    });

    // Export 3840×5400 PNG
    el('btn-export-atlas').addEventListener('click', () => {
      const btn = el('btn-export-atlas');
      btn.disabled = true;
      engine.exportMasterAtlasBlob(blob => {
        btn.disabled = false;
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'AVA121_Master_3840x5400.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      });
    });

    // Theme & Language toggles
    el('btn-theme').addEventListener('click', () => {
      state.theme = (state.theme === 'dark') ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', state.theme);
      el('btn-theme').textContent = (state.theme === 'dark') ? '☀' : '☾';
      engine.updateThemeColors();
    });

    el('btn-lang').addEventListener('click', () => {
      state.lang = (state.lang === 'zh') ? 'en' : 'zh';
      applyLanguage();
    });

    // TD Setup Modal
    el('btn-open-guide').addEventListener('click', () => {
      el('guide-modal').hidden = false;
    });
    el('btn-open-guide-inline').addEventListener('click', () => {
      el('guide-modal').hidden = false;
    });
    el('btn-close-guide').addEventListener('click', () => {
      el('guide-modal').hidden = true;
    });
    el('guide-modal').addEventListener('click', ev => {
      if (ev.target === el('guide-modal')) el('guide-modal').hidden = true;
    });
    el('btn-copy-td-cmd').addEventListener('click', () => {
      const code = el('td-one-liner').textContent.trim();
      if (navigator.clipboard) {
        navigator.clipboard.writeText(code).then(() => {
          el('btn-copy-td-cmd').textContent = '✓ Copied';
          setTimeout(() => { el('btn-copy-td-cmd').textContent = 'Copy'; }, 1800);
        });
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
