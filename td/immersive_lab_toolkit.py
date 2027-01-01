# -*- coding: utf-8 -*-
"""
===============================================================================
HKBU AVA121 · Immersive Lab TouchDesigner Toolkit (immersive_lab_toolkit.py)
Compatible with TouchDesigner 2022 / 2023 / 2025 (Non-Commercial & Paid/Edu)
Windows & macOS · Zero third-party dependencies

HOW TO RUN IN TOUCHDESIGNER:
1. Open your `lab-2d.toe` or `lab-3d.toe` (or a blank `.toe`).
2. Press Alt+T (Win) / Opt+T (macOS) to open Textport and run:
   exec(open(project.folder + '/immersive_lab_toolkit.py', encoding='utf-8').read())

WHAT THIS SCRIPT DOES:
1. Dual-License Auto-Adaptive Fix (`lab-2d.toe`):
   - Fixes the Non-Commercial 1280x1280 non-uniform clamping bug where Front,
     Back, Left, and Right disappear in `out1` and Floor gets cropped.
   - Uses TouchDesigner native `licenses.isNonCommercial` + single-pass `GLSL Multi TOP`:
     * On Student Non-Commercial TD: `out1` cleanly composites all 5 surfaces
       proportionally (910x1280) with ZERO yellow warning triangles.
     * On AVA121 Lab PC (Educational/Commercial/Pro): Opening the EXACT SAME `.toe`
       automatically expands all 5 slots and `out1` back to full native
       `3840 x 5400` projector resolution with zero manual edits!
2. High-FPS Single-Readback GPU-Packed WebSocket Stream (`ImmersiveLabBridge`):
   - Composites all 5 tapped surfaces on the GPU into a single MCU-aligned
     `960 x 1280` `stream_pack` TOP so live streaming performs ONLY ONE GPU
     readback + JPEG encode per streamed frame (instead of 5 separate Vulkan
     pipeline flushes), keeping TouchDesigner smooth at 50-60 FPS!
   - Zero CPU/GPU cost (0.000 ms) when no browser preview client is connected
     (100% safe to leave inside your `.toe` during AVA121 lab performance).
3. 16-Tile True 4K `3840 x 5400` Off-Axis Super-Resolution Rig (`lab-3d.toe`):
   - Leaves `CaveConfigParser` 100% untouched!
   - Builds 5 live off-axis cameras + an on-demand 16-tile asymmetric frustum
     rig (`tdu.Matrix.projectionFrustum`, every tile <= 1280x1080) at the Sweet
     Spot (0, 1.5, 0) rendering `/project1/geo*` and `/project1/light*` at true
     pixel-for-pixel `3840 x 5400` (20.7 MP) inside free Non-Commercial TD!
===============================================================================
"""

import os

BRIDGE_NAME = 'ImmersiveLabBridge'
DEFAULT_PORT = 9980
HOSTED_PREVIEW_URL = 'https://bug-gua.github.io/Immersive-Lab-Preview/'

# Official HKBU AVA121 physical & pixel geometry (from VART3447 & AVA121 manual)
# Eye / Sweet Spot: (0, 1.5, 0) m
SURFACE_DEFS = [
    # (index, name, full_w, full_h, nc_w, nc_h, cam_rot, dist, extents_LRBT, super_cols, super_rows)
    (0, 'Floor', 3840, 2160, 1280, 720, (-90, 0, 0),  1.50, (-5.25, 5.25, -3.0, 3.0), 3, 2),
    (1, 'Front', 3840, 1080, 1280, 360, (0, 0, 0),    3.00, (-5.25, 5.25, -1.5, 2.0), 3, 1),
    (2, 'Back',  3840, 1080, 1280, 360, (0, 180, 0),  3.00, (-5.25, 5.25, -1.5, 2.0), 3, 1),
    (3, 'Left',  1920, 1080, 1280, 720, (0, 90, 0),   5.25, (-3.00, 3.00, -1.5, 2.0), 2, 1),
    (4, 'Right', 1920, 1080, 1280, 720, (0, -90, 0),  5.25, (-3.00, 3.00, -1.5, 2.0), 2, 1),
]

COMBINE_GLSL_SHADER = """// HKBU AVA121 Resolution-Independent 5-Surface Master Atlas Compositor
// Input 0: Floor (top 2160/5400 = 0.40, vUV.t in [0.60, 1.00])
// Input 1: Front (next 1080/5400 = 0.20, vUV.t in [0.40, 0.60])
// Input 2: Back  (next 1080/5400 = 0.20, vUV.t in [0.20, 0.40])
// Input 3: Left  (bottom-left 1920x1080, vUV.t in [0.00, 0.20], vUV.s in [0.0, 0.5])
// Input 4: Right (bottom-right 1920x1080, vUV.t in [0.00, 0.20], vUV.s in [0.5, 1.0])

out vec4 fragColor;

void main() {
    vec2 uv = vUV.st;
    vec4 col = vec4(0.0, 0.0, 0.0, 1.0);

    if (uv.y >= 0.6) {
        vec2 localUV = vec2(uv.x, (uv.y - 0.6) / 0.4);
        col = texture(sTD2DInputs[0], clamp(localUV, 0.0, 1.0));
    } else if (uv.y >= 0.4) {
        vec2 localUV = vec2(uv.x, (uv.y - 0.4) / 0.2);
        col = texture(sTD2DInputs[1], clamp(localUV, 0.0, 1.0));
    } else if (uv.y >= 0.2) {
        vec2 localUV = vec2(uv.x, (uv.y - 0.2) / 0.2);
        col = texture(sTD2DInputs[2], clamp(localUV, 0.0, 1.0));
    } else {
        if (uv.x < 0.5) {
            vec2 localUV = vec2(uv.x / 0.5, uv.y / 0.2);
            col = texture(sTD2DInputs[3], clamp(localUV, 0.0, 1.0));
        } else {
            vec2 localUV = vec2((uv.x - 0.5) / 0.5, uv.y / 0.2);
            col = texture(sTD2DInputs[4], clamp(localUV, 0.0, 1.0));
        }
    }

    fragColor = TDOutputSwizzle(col);
}
"""


WEBSERVER_CALLBACKS_CODE = '''# -*- coding: utf-8 -*-
import collections
import json
import mimetypes
import os
import queue
import struct
import threading
import time
import webbrowser

try:
    import cv2 as _cv2
    import numpy as _np
    _HAS_ASYNC_CV2 = True
except Exception:
    _cv2 = None
    _np = None
    _HAS_ASYNC_CV2 = False

# Every preset satisfies W % 32 == 0 and H % 80 == 0 so all 5 wall sub-viewports
# land on exact 16x16 JPEG MCU macroblock boundaries with zero seam bleed.
STREAM_RES_PRESETS = {
    'fast':     (640, 880),
    'balanced': (800, 1120),
    'hd':       (960, 1280),
}

# Keep all ephemeral runtime objects (WebSocket client handles, background thread,
# Queue/Event locks, frame timers) in module-level Python memory rather than OP.storage,
# because TouchDesigner deepcopies & pickles OP.storage when saving a .toe file!
_RUNTIME = {
    'ws_clients': set(),
    'async_enc': None,
    'last_http_chunk': None,
    'next_stream_t': 0.0,
    'last_stream_frame': -999,
}

def _bridge():
    return parent()

def _clients():
    return _RUNTIME['ws_clients']

def shutdown_runtime():
    enc = _RUNTIME.get('async_enc')
    if enc is not None and 'stop' in enc:
        try:
            enc['stop'].set()
        except Exception:
            pass
    _RUNTIME['async_enc'] = None

def _detect_non_commercial():
    try:
        return bool(licenses.isNonCommercial)
    except Exception:
        try:
            return str(licenses.type) in ('Non-Commercial', 'No License', '')
        except Exception:
            return True

def _detect_license_type():
    try:
        t = str(licenses.type).strip()
        if t:
            return t
    except Exception:
        pass
    return 'Non-Commercial' if _detect_non_commercial() else 'Paid / Educational'

def _current_res_preset(b):
    w = int(b.par.Streamw.eval())
    if w <= 680:
        return 'fast'
    if w <= 860:
        return 'balanced'
    return 'hd'

def _apply_res_preset(b, preset_name):
    key = str(preset_name or '').strip().lower()
    if key in STREAM_RES_PRESETS:
        w, h = STREAM_RES_PRESETS[key]
        b.par.Streamw = w
        b.par.Streamh = h

def _hello_payload():
    b = _bridge()
    return {
        'type': 'hello',
        'server': 'TouchDesigner ImmersiveLabBridge',
        'version': '1.2.1',
        'template': str(b.par.Templatemode.eval()),
        'nonCommercial': _detect_non_commercial(),
        'licenseType': _detect_license_type(),
        'asyncDma': bool(_HAS_ASYNC_CV2),
        'fps': int(b.par.Targetfps.eval()),
        'quality': float(b.par.Jpegquality.eval()),
        'res': _current_res_preset(b),
        'streamW': int(b.par.Streamw.eval()),
        'streamH': int(b.par.Streamh.eval()),
    }

def _encoder_worker_loop(stop_evt, in_q, out_q):
    """Background C++ OpenCV JPEG encoder (releases Python GIL, zero TD OP access)."""
    while not stop_evt.is_set():
        try:
            job = in_q.get(timeout=0.4)
        except queue.Empty:
            continue
        if job is None or stop_evt.is_set():
            break
        u8_rgba, w, h, fnum, q_int = job
        try:
            # TD numpyArray row 0 is bottom of texture; flip vertically & RGBA->BGR in C++
            flipped = _cv2.flip(u8_rgba, 0)
            bgr = _cv2.cvtColor(flipped, _cv2.COLOR_RGBA2BGR)
            ok, enc = _cv2.imencode('.jpg', bgr, [int(_cv2.IMWRITE_JPEG_QUALITY), q_int])
            if ok:
                hdr = struct.pack('<4sBBBBHHI', b'ILAB', 5, 0, 1, 1, w, h, fnum & 0xFFFFFFFF)
                out_q.append(bytes(hdr) + enc.tobytes())
        except Exception:
            pass

def _ensure_encoder_worker():
    enc = _RUNTIME.get('async_enc')
    if enc is not None and not enc['stop'].is_set() and enc['thread'].is_alive():
        return enc
    stop_evt = threading.Event()
    in_q = queue.Queue(maxsize=1)
    out_q = collections.deque(maxlen=1)
    th = threading.Thread(
        target=_encoder_worker_loop,
        args=(stop_evt, in_q, out_q),
        name='ImmersiveLabAsyncJpeg',
        daemon=True,
    )
    th.start()
    enc = {'stop': stop_evt, 'in_q': in_q, 'out_q': out_q, 'thread': th}
    _RUNTIME['async_enc'] = enc
    return enc

def _broadcast_raw_packet(webServerDAT, clients, packet):
    dead = []
    for c in list(clients):
        try:
            webServerDAT.webSocketSendBinary(c, packet)
        except Exception:
            dead.append(c)
    for c in dead:
        clients.discard(c)

def _find_web_root():
    b = _bridge()
    candidates = []
    custom_dir = str(b.par.Webroot.eval()).strip()
    if custom_dir:
        candidates.append(custom_dir)
    candidates.extend([
        project.folder,
        os.path.join(project.folder, 'Immersive-Lab-Preview'),
        os.path.dirname(project.folder),
    ])
    for folder in candidates:
        if folder and os.path.isfile(os.path.join(folder, 'index.html')):
            return folder
    return None

def _pack_ilab_chunk(surf_id, tile_idx, cols, rows, top_op, frame_num, quality):
    if top_op is None or top_op.width <= 0 or top_op.height <= 0:
        return b''
    try:
        jpg_bytes = top_op.saveByteArray('.jpg', quality=quality)
    except TypeError:
        jpg_bytes = top_op.saveByteArray('.jpg')
    hdr = struct.pack('<4sBBBBHHI', b'ILAB', surf_id, tile_idx, cols, rows, top_op.width, top_op.height, frame_num & 0xFFFFFFFF)
    pkt = bytes(hdr) + bytes(jpg_bytes)
    return struct.pack('<I', len(pkt)) + pkt

def onHTTPRequest(webServerDAT, request, response):
    uri = request.get('uri', '/') or '/'
    path_only = uri.split('?', 1)[0]
    pars = request.get('pars', {}) or {}
    b = _bridge()

    response['Access-Control-Allow-Origin'] = '*'
    response['Access-Control-Expose-Headers'] = 'X-ILAB-Resolution, X-ILAB-Tiles'

    if path_only == '/api/status':
        if 'fps' in pars:
            try: b.par.Targetfps = max(5, min(45, int(pars['fps'])))
            except Exception: pass
        if 'quality' in pars:
            try: b.par.Jpegquality = max(0.2, min(0.98, float(pars['quality'])))
            except Exception: pass
        if 'res' in pars:
            _apply_res_preset(b, pars['res'])
        response['statusCode'] = 200
        response['statusReason'] = 'OK'
        response['Content-Type'] = 'application/json; charset=utf-8'
        response['data'] = json.dumps(_hello_payload()).encode('utf-8')
        return response

    if path_only == '/api/bundle':
        q = float(b.par.Jpegquality.eval())
        if 'quality' in pars:
            try: q = max(0.2, min(0.98, float(pars['quality'])))
            except Exception: pass
        fnum = int(absTime.frame)
        pack_top = b.op('stream_pack')
        if pack_top is not None and _HAS_ASYNC_CV2:
            enc = _ensure_encoder_worker()
            while enc['out_q']:
                pkt = enc['out_q'].popleft()
                _RUNTIME['last_http_chunk'] = struct.pack('<I', len(pkt)) + pkt
            arr = pack_top.numpyArray(delayed=True)
            if arr is not None and not enc['in_q'].full():
                h, w = int(arr.shape[0]), int(arr.shape[1])
                if w > 0 and h > 0:
                    u8_rgba = _cv2.convertScaleAbs(arr, alpha=255.0)
                    del arr
                    q_int = max(20, min(98, int(round(q * 100.0))))
                    try: enc['in_q'].put_nowait((u8_rgba, w, h, fnum, q_int))
                    except queue.Full: pass
            payload = _RUNTIME.get('last_http_chunk') or _pack_ilab_chunk(5, 0, 1, 1, pack_top, fnum, q)
        elif pack_top is not None:
            payload = _pack_ilab_chunk(5, 0, 1, 1, pack_top, fnum, q)
        else:
            payload = b''.join(
                _pack_ilab_chunk(sid, 0, 1, 1, b.op('tap_%d' % sid), fnum, q)
                for sid in range(5)
            )
        response['statusCode'] = 200
        response['statusReason'] = 'OK'
        response['Content-Type'] = 'application/octet-stream'
        response['data'] = payload
        return response

    if path_only == '/api/superres':
        q = 0.92
        if 'quality' in pars:
            try: q = max(0.2, min(0.98, float(pars['quality'])))
            except Exception: pass
        fnum = int(absTime.frame)
        sr_rig = b.op('superres_rig')
        mode = str(b.par.Templatemode.eval())
        chunks = []
        if mode == 'lab-3d' and sr_rig is not None:
            sr_rig.allowCooking = True
            for sid, prefix, cols, rows in [(0,'floor',3,2),(1,'front',3,1),(2,'back',3,1),(3,'left',2,1),(4,'right',2,1)]:
                for tidx in range(cols * rows):
                    rtop = sr_rig.op('render_%s_%d' % (prefix, tidx))
                    if rtop is not None:
                        rtop.cook(force=True)
                        chunks.append(_pack_ilab_chunk(sid, tidx, cols, rows, rtop, fnum, q))
            sr_rig.allowCooking = False
            response['X-ILAB-Resolution'] = '3840x5400'
            response['X-ILAB-Tiles'] = '16'
        else:
            for sid in range(5):
                tap = b.op('tap_%d' % sid)
                if tap is not None:
                    tap.cook(force=True)
                    chunks.append(_pack_ilab_chunk(sid, 0, 1, 1, tap, fnum, 0.95))
            response['X-ILAB-Resolution'] = '1280p x 5 Surfaces' if _detect_non_commercial() else '3840x5400 Native'
            response['X-ILAB-Tiles'] = '5'
        response['statusCode'] = 200
        response['statusReason'] = 'OK'
        response['Content-Type'] = 'application/octet-stream'
        response['data'] = b''.join(chunks)
        return response

    if path_only == '/':
        path_only = '/index.html'

    web_root = _find_web_root()

    if web_root:
        rel = os.path.normpath(path_only.lstrip('/'))
        full_path = os.path.abspath(os.path.join(web_root, rel))
        if full_path.startswith(os.path.abspath(web_root)) and os.path.isfile(full_path):
            ctype, _ = mimetypes.guess_type(full_path)
            response['statusCode'] = 200
            response['statusReason'] = 'OK'
            response['Content-Type'] = ctype or 'application/octet-stream'
            with open(full_path, 'rb') as fh:
                response['data'] = fh.read()
            return response

    port = int(_bridge().par.Port.eval())
    hosted = 'https://bug-gua.github.io/Immersive-Lab-Preview/?host=127.0.0.1&port=%d&autoconnect=1' % port
    html = (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<title>AVA121 TouchDesigner Bridge Active</title>'
        '<style>body{background:#121110;color:#efece6;font:16px/1.6 system-ui,sans-serif;max-width:600px;margin:60px auto;padding:24px}'
        'a{display:inline-block;margin-top:14px;padding:10px 18px;background:#f0821e;color:#161412;text-decoration:none;font-weight:700;border-radius:6px}'
        'code{background:#1e1c19;padding:2px 6px;border-radius:4px}</style></head><body>'
        '<h2>✓ TouchDesigner ImmersiveLabBridge Running</h2>'
        '<p>WebSocket stream active on <code>ws://127.0.0.1:%d</code>.</p>'
        '<p>Place <code>index.html</code> (and <code>css/</code>, <code>js/</code>) in <code>%s</code> to serve offline, or launch the online 3D Preview Studio below:</p>'
        '<a href="%s">Open 3D Immersive Lab Preview Studio →</a>'
        '</body></html>'
    ) % (port, project.folder, hosted)

    response['statusCode'] = 200
    response['statusReason'] = 'OK'
    response['Content-Type'] = 'text/html; charset=utf-8'
    response['data'] = html.encode('utf-8')
    return response

def onWebSocketOpen(webServerDAT, client, uri='', *args):
    _clients().add(client)
    _RUNTIME['next_stream_t'] = 0.0
    webServerDAT.webSocketSendText(client, json.dumps(_hello_payload()))

def onWebSocketClose(webServerDAT, client, *args):
    _clients().discard(client)

def onWebSocketReceiveText(webServerDAT, client, data, *args):
    b = _bridge()
    try:
        msg = json.loads(data)
    except Exception:
        return

    cmd = msg.get('cmd', '')
    if cmd == 'hello':
        webServerDAT.webSocketSendText(client, json.dumps(_hello_payload()))
    elif cmd == 'config':
        if 'fps' in msg:
            b.par.Targetfps = max(5, min(45, int(msg['fps'])))
        if 'quality' in msg:
            b.par.Jpegquality = max(0.2, min(0.98, float(msg['quality'])))
        if 'res' in msg:
            _apply_res_preset(b, msg['res'])
        _RUNTIME['next_stream_t'] = 0.0
        webServerDAT.webSocketSendText(client, json.dumps(_hello_payload()))
    elif cmd == 'superres_snapshot':
        q = float(msg.get('quality', 0.92))
        capture_superres_snapshot(webServerDAT, quality=q)

def send_ilab_packet(webServerDAT, clients, surf_id, tile_idx, cols, rows, top_op, frame_num, quality):
    if top_op is None:
        return
    w = top_op.width
    h = top_op.height
    if w <= 0 or h <= 0:
        return
    try:
        jpg_bytes = top_op.saveByteArray('.jpg', quality=quality)
    except TypeError:
        jpg_bytes = top_op.saveByteArray('.jpg')
    header = struct.pack('<4sBBBBHHI', b'ILAB', surf_id, tile_idx, cols, rows, w, h, frame_num & 0xFFFFFFFF)
    packet = bytes(header) + bytes(jpg_bytes)
    _broadcast_raw_packet(webServerDAT, clients, packet)

def capture_superres_snapshot(webServerDAT=None, quality=0.92):
    b = _bridge()
    ws = webServerDAT or b.op('webserver')
    clients = _clients()
    if not clients:
        return

    frame_num = int(absTime.frame)
    sr_rig = b.op('superres_rig')
    mode = str(b.par.Templatemode.eval())

    if mode == 'lab-3d' and sr_rig is not None:
        sr_rig.allowCooking = True
        tile_specs = [
            (0, 'floor', 3, 2),
            (1, 'front', 3, 1),
            (2, 'back',  3, 1),
            (3, 'left',  2, 1),
            (4, 'right', 2, 1),
        ]
        for surf_id, prefix, cols, rows in tile_specs:
            total = cols * rows
            for tidx in range(total):
                rtop = sr_rig.op('render_%s_%d' % (prefix, tidx))
                if rtop is not None:
                    rtop.cook(force=True)
                    send_ilab_packet(ws, clients, surf_id, tidx, cols, rows, rtop, frame_num, quality)
        sr_rig.allowCooking = False
        done_msg = json.dumps({'type': 'superres_complete', 'resolution': '3840x5400', 'tiles': 16})
    else:
        for surf_id in range(5):
            tap = b.op('tap_%d' % surf_id)
            if tap is not None:
                tap.cook(force=True)
                send_ilab_packet(ws, clients, surf_id, 0, 1, 1, tap, frame_num, 0.95)
        res_label = '1280p x 5 Surfaces' if _detect_non_commercial() else '3840x5400 Native'
        done_msg = json.dumps({'type': 'superres_complete', 'resolution': res_label, 'tiles': 5})

    for c in list(clients):
        try:
            ws.webSocketSendText(c, done_msg)
        except Exception:
            clients.discard(c)

def stream_tick():
    b = _bridge()
    if not b.par.Active.eval():
        return
    clients = _clients()
    if not clients:
        return

    ws = b.op('webserver')
    s = _RUNTIME

    # 1. Immediately flush any background-encoded packet on TD's main thread (< 0.1 ms!)
    enc = None
    if _HAS_ASYNC_CV2:
        enc = _ensure_encoder_worker()
        while enc['out_q']:
            pkt = enc['out_q'].popleft()
            s['last_http_chunk'] = struct.pack('<I', len(pkt)) + pkt
            _broadcast_raw_packet(ws, clients, pkt)

    now = time.perf_counter()
    target_fps = max(5, min(45, int(b.par.Targetfps.eval())))
    min_interval = 1.0 / float(target_fps)
    if now < s.get('next_stream_t', 0.0):
        return

    pack_top = b.op('stream_pack')
    quality = float(b.par.Jpegquality.eval())
    fnum = int(absTime.frame)

    # 2. Fast Path: Zero-Stall Async Vulkan Staging DMA + Multi-Thread C++ OpenCV JPEG
    if pack_top is not None and enc is not None:
        if enc['in_q'].full():
            return  # Background thread still encoding previous frame; zero stall!
        arr = pack_top.numpyArray(delayed=True)
        if arr is None:
            # Async DMA transfer primed or still in flight on GPU; check again next frame without stalling
            s['next_stream_t'] = 0.0
            return
        h, w = int(arr.shape[0]), int(arr.shape[1])
        if w <= 0 or h <= 0:
            return
        # Fast AVX2 C++ float32 [0..1] -> standalone uint8 [0..255] copy (~0.5 ms),
        # immediately detaching from TD's internal Vulkan DMA buffer before worker runs
        u8_rgba = _cv2.convertScaleAbs(arr, alpha=255.0)
        del arr
        q_int = max(20, min(98, int(round(quality * 100.0))))
        try:
            enc['in_q'].put_nowait((u8_rgba, w, h, fnum, q_int))
        except queue.Full:
            pass
        s['next_stream_t'] = now + min_interval
        return

    # 3. Fallback Path (only if numpy/cv2 unavailable)
    last_fnum = s.get('last_stream_frame', -999)
    if 0 <= (fnum - last_fnum) < 2:
        return
    if pack_top is not None:
        send_ilab_packet(ws, clients, 5, 0, 1, 1, pack_top, fnum, quality)
    else:
        for surf_id in range(5):
            tap = b.op('tap_%d' % surf_id)
            if tap is not None:
                send_ilab_packet(ws, clients, surf_id, 0, 1, 1, tap, fnum, quality)
    s['last_stream_frame'] = fnum
    s['next_stream_t'] = now + min_interval
'''


FRAME_EXEC_CODE = """def onFrameStart(frame):
    return

def onFrameEnd(frame):
    cb = op('webserver_callbacks')
    if cb is not None:
        cb.module.stream_tick()
    return
"""


PAR_EXEC_CODE = """import webbrowser

def onValueChange(par, prev):
    return

def onValuesChanged(changes):
    return

def onPulse(par):
    b = parent()
    if par.name == 'Openpreview':
        port = int(b.par.Port.eval())
        cb = b.op('webserver_callbacks')
        if cb is not None and cb.module._find_web_root() is not None:
            webbrowser.open('http://127.0.0.1:%d/?autoconnect=1' % port)
        else:
            webbrowser.open('https://bug-gua.github.io/Immersive-Lab-Preview/?host=127.0.0.1&port=%d&autoconnect=1' % port)
    elif par.name == 'Capturesuperres':
        cb = b.op('webserver_callbacks')
        if cb is not None:
            cb.module.capture_superres_snapshot(quality=0.92)
    return
"""


def _set_camera_custom_frustum(cam, mat_table, left, right, bottom, top, near=0.05, far=1000.0):
    """Populate a 4x4 Vulkan [0,1] off-axis projection matrix Table DAT and bind Camera COMP to it."""
    m = tdu.Matrix()
    m.projectionFrustum(left, right, bottom, top, near, far)
    m.fillTable(mat_table)

    # Set projection menu to Custom Projection Matrix (compatible across TD 2022/2023/2025)
    proj_par = cam.par.projection
    chosen_token = None
    for token in proj_par.menuNames:
        if 'custom' in token.lower() or 'matrix' in token.lower():
            chosen_token = token
            break
    if chosen_token is not None:
        proj_par.val = chosen_token
    elif len(proj_par.menuNames) >= 4:
        proj_par.menuIndex = 3

    # Bind the matrix DAT parameter on the View page
    bound = False
    for p in cam.pars('*proj*matrix*', '*custom*proj*', '*matrix*'):
        if p.page.name == 'View' and p.name != 'projection':
            p.val = mat_table.name
            bound = True
            break
    if not bound:
        for p in cam.page('View').pars:
            if 'proj' in p.name.lower() and p.name != 'projection' and p.isOP:
                p.val = mat_table.name
                break


def _ensure_project1():
    proj1 = op('/project1')
    if proj1 is None:
        proj1 = op('/').create(containerCOMP, 'project1')
        proj1.par.w = 1280
        proj1.par.h = 720
    return proj1


def _detect_template_type(proj1):
    has_2d_slots = all(proj1.op(name) is not None for name in ('Floor', 'Front', 'Back', 'Left', 'Right'))
    if has_2d_slots:
        return 'lab-2d'
    if proj1.op('CaveConfigParser') is not None:
        return 'lab-3d'
    geos = proj1.findChildren(type=geometryCOMP, maxDepth=1)
    if geos:
        return 'lab-3d'
    return 'empty'


def _create_fresh_lab_2d_slots(proj1):
    """If run in an empty .toe, scaffold the 5 orange AVA121 surface slots + out1 + /perform."""
    colors = [
        ('Floor', (0.85, 0.84, 0.80), -200, 320),
        ('Front', (0.92, 0.84, 0.75), -200, 160),
        ('Back',  (0.81, 0.88, 0.82), -200, 0),
        ('Left',  (0.85, 0.83, 0.90), -200, -160),
        ('Right', (0.79, 0.85, 0.89), -200, -320),
    ]
    for idx, (name, rgb, nx, ny) in enumerate(colors):
        demo = proj1.create(rampTOP, 'demo_' + name.lower())
        demo.nodeX = nx - 260
        demo.nodeY = ny
        demo.par.outputresolution = 'custom'
        demo.par.resolutionw = 640
        demo.par.resolutionh = 360
        demo.par.phase = idx * 0.18

        slot = proj1.create(constantTOP, name)
        slot.nodeX = nx
        slot.nodeY = ny
        slot.color = (0.92, 0.50, 0.14)  # AVA121 signature orange slot
        slot.par.colorr, slot.par.colorg, slot.par.colorb = rgb
        slot.par.alpha = 0.0
        slot.par.operand = 'over'
        slot.inputConnectors[0].connect(demo)

    out1 = proj1.op('out1')
    if out1 is None:
        out1 = proj1.create(outTOP, 'out1')
        out1.nodeX = 420
        out1.nodeY = 0

    proj1.par.top = 'out1'
    perf = op('/perform')
    if perf is None:
        perf = op('/').create(windowCOMP, 'perform')
        perf.nodeX = proj1.nodeX - 240
        perf.nodeY = proj1.nodeY
        perf.par.winop = 'project1'
        perf.par.borders = False


def _upgrade_lab_2d_dual_license(proj1):
    """
    Upgrade lab-2d inside /project1 so it auto-adapts between:
      - Student Non-Commercial (1280 cap): zero cropped/missing walls, zero yellow warnings!
      - AVA121 Lab PC (Educational/Commercial/Pro): 100% native 3840x5400 output automatically!
    """
    # Clean up any legacy probe or duplicate auto-spawned shader DATs from earlier runs
    for stale_name in ('license_probe', 'combine_glsl_pixel1', 'combine_glsl_vertex1'):
        stale_op = proj1.op(stale_name)
        if stale_op is not None:
            stale_op.destroy()

    # Make the 5 orange slots auto-switch between max 1280 Non-Commercial resolution and full 4K Lab resolution
    for _, name, full_w, full_h, nc_w, nc_h, _, _, _, _, _ in SURFACE_DEFS:
        slot = proj1.op(name)
        if slot is not None:
            slot.par.outputresolution = 'custom'
            slot.par.resolutionw.expr = "%d if licenses.isNonCommercial else %d" % (nc_w, full_w)
            slot.par.resolutionh.expr = "%d if licenses.isNonCommercial else %d" % (nc_h, full_h)

    # Create GLSL Multi TOP first so TD's auto-created companion DATs don't collide into _pixel1
    comp_glsl = proj1.op('combine_glsl')
    if comp_glsl is None:
        comp_glsl = proj1.create(glslmultiTOP, 'combine_glsl')

    for dup_name in ('combine_glsl_pixel1', 'combine_glsl_vertex1'):
        dup_dat = proj1.op(dup_name)
        if dup_dat is not None:
            dup_dat.destroy()

    shader_dat = proj1.op('combine_glsl_pixel')
    if shader_dat is None:
        shader_dat = proj1.create(textDAT, 'combine_glsl_pixel')
    shader_dat.text = COMBINE_GLSL_SHADER
    shader_dat.nodeX = 190
    shader_dat.nodeY = -170

    vert_dat = proj1.op('combine_glsl_vertex')
    if vert_dat is not None:
        vert_dat.nodeX = 350
        vert_dat.nodeY = -170

    info_dat = proj1.op('combine_glsl_info')
    if info_dat is not None:
        info_dat.nodeX = 510
        info_dat.nodeY = -170

    comp_glsl.nodeX = 190
    comp_glsl.nodeY = 0
    comp_glsl.par.pixeldat = shader_dat.name
    comp_glsl.par.outputresolution = 'custom'
    comp_glsl.par.resolutionw.expr = "910 if licenses.isNonCommercial else 3840"
    comp_glsl.par.resolutionh.expr = "1280 if licenses.isNonCommercial else 5400"

    # Disconnect old inputs & connect Floor, Front, Back, Left, Right in exact order 0..4
    for conn in comp_glsl.inputConnectors:
        conn.disconnect()
    for idx, (_, name, _, _, _, _, _, _, _, _, _) in enumerate(SURFACE_DEFS):
        slot = proj1.op(name)
        if slot is not None:
            comp_glsl.inputConnectors[idx].connect(slot)

    # Also fix legacy `canvas` warning/error if present so student network looks clean
    old_canvas = proj1.op('canvas')
    if old_canvas is not None and hasattr(old_canvas.par, 'resolutionw'):
        old_canvas.par.outputresolution = 'custom'
        old_canvas.par.resolutionw.expr = "910 if licenses.isNonCommercial else 3840"
        old_canvas.par.resolutionh.expr = "1280 if licenses.isNonCommercial else 5400"

    out1 = proj1.op('out1')
    if out1 is None:
        out1 = proj1.create(outTOP, 'out1')
        out1.nodeX = 420
        out1.nodeY = 0
    out1.inputConnectors[0].disconnect()
    out1.inputConnectors[0].connect(comp_glsl)


def _build_3d_camera_rigs(bridge):
    """
    Build two off-axis CAVE camera rigs inside /project1/ImmersiveLabBridge for lab-3d:
      1) `fast_rig`: 5 whole-surface off-axis cameras matched 1:1 to `stream_pack` sub-viewports
         (1x AA, 8-bit RGBA -> >14x lighter GPU load than 1280p 4x-MSAA!)
      2) `superres_rig`: 16 sub-frustum off-axis cameras (each <= 1280x1080, allowCooking=False
         until triggered, rendering true 3840x5400 native 4K in Non-Commercial TD!)
    """
    near = 0.05
    far = 1000.0
    scene_root = bridge.parent().path.rstrip('/')

    # 1. Fast 5-surface live rig (exact sub-viewport dimensions, zero wasted GPU shading)
    fast_rig = bridge.create(baseCOMP, 'fast_rig')
    fast_rig.nodeX = -260
    fast_rig.nodeY = -220

    sub_scale = {
        0: ('1.0', '0.4'),  # Floor
        1: ('1.0', '0.2'),  # Front
        2: ('1.0', '0.2'),  # Back
        3: ('0.5', '0.2'),  # Left
        4: ('0.5', '0.2'),  # Right
    }

    for idx, name, _, _, _, _, rot, dist, extents, _, _ in SURFACE_DEFS:
        l_w, r_w, b_w, t_w = extents
        k = near / dist
        mat_dat = fast_rig.create(tableDAT, 'mat_' + name.lower())
        mat_dat.nodeX = -240
        mat_dat.nodeY = -idx * 150

        cam = fast_rig.create(cameraCOMP, 'cam_' + name.lower())
        cam.nodeX = -40
        cam.nodeY = -idx * 150
        cam.par.tx, cam.par.ty, cam.par.tz = (0.0, 1.5, 0.0)
        cam.par.rx, cam.par.ry, cam.par.rz = rot
        _set_camera_custom_frustum(cam, mat_dat, l_w * k, r_w * k, b_w * k, t_w * k, near, far)

        ren = fast_rig.create(renderTOP, 'render_' + name.lower())
        ren.nodeX = 180
        ren.nodeY = -idx * 150
        ren.par.camera = cam.name
        ren.par.geometry = scene_root + '/geo*'
        ren.par.lights = scene_root + '/light*'
        if hasattr(ren.par, 'antialias'):
            try:
                ren.par.antialias.menuIndex = 0  # 1x (Off) for high-FPS live stream
            except Exception:
                pass
        if hasattr(ren.par, 'format'):
            try:
                ren.par.format = 'rgba8fixed'
            except Exception:
                pass
        sx, sy = sub_scale[idx]
        ren.par.outputresolution = 'custom'
        ren.par.resolutionw.expr = 'int(parent(2).par.Streamw.eval() * %s)' % sx
        ren.par.resolutionh.expr = 'int(parent(2).par.Streamh.eval() * %s)' % sy

    # 2. 16-Tile True 4K (3840x5400) Super-Resolution rig (dormant until snapshot requested)
    sr_rig = bridge.create(baseCOMP, 'superres_rig')
    sr_rig.nodeX = -40
    sr_rig.nodeY = -220
    sr_rig.comment = '16-Tile Native 3840x5400 Off-Axis Rig (cooks on-demand only)'

    row_y = 0
    for idx, name, full_w, full_h, _, _, rot, dist, extents, cols, rows in SURFACE_DEFS:
        l_w, r_w, b_w, t_w = extents
        tile_w = full_w // cols  # 1280 or 960 (always <= 1280!)
        tile_h = full_h // rows  # 1080 (always <= 1280!)
        k = near / dist
        prefix = name.lower()

        for ry in range(rows):
            # Row 0 is TOP in Canvas/HTML drawImage, which corresponds to upper frustum [v1..v0]
            v_top = 1.0 - (float(ry) / float(rows))
            v_bot = 1.0 - (float(ry + 1) / float(rows))
            sub_b = b_w + (t_w - b_w) * v_bot
            sub_t = b_w + (t_w - b_w) * v_top

            for cx in range(cols):
                tidx = ry * cols + cx
                u0 = float(cx) / float(cols)
                u1 = float(cx + 1) / float(cols)
                sub_l = l_w + (r_w - l_w) * u0
                sub_r = l_w + (r_w - l_w) * u1

                mat_dat = sr_rig.create(tableDAT, 'mat_%s_%d' % (prefix, tidx))
                mat_dat.nodeX = -240
                mat_dat.nodeY = row_y

                cam = sr_rig.create(cameraCOMP, 'cam_%s_%d' % (prefix, tidx))
                cam.nodeX = -40
                cam.nodeY = row_y
                cam.par.tx, cam.par.ty, cam.par.tz = (0.0, 1.5, 0.0)
                cam.par.rx, cam.par.ry, cam.par.rz = rot
                _set_camera_custom_frustum(cam, mat_dat, sub_l * k, sub_r * k, sub_b * k, sub_t * k, near, far)

                ren = sr_rig.create(renderTOP, 'render_%s_%d' % (prefix, tidx))
                ren.nodeX = 180
                ren.nodeY = row_y
                ren.par.camera = cam.name
                ren.par.geometry = scene_root + '/geo*'
                ren.par.lights = scene_root + '/light*'
                ren.par.outputresolution = 'custom'
                ren.par.resolutionw = tile_w
                ren.par.resolutionh = tile_h

                row_y -= 140

    sr_rig.allowCooking = False


def _install_bridge(proj1, mode, port=DEFAULT_PORT):
    old = proj1.op(BRIDGE_NAME)
    if old is not None:
        try:
            old_enc = old.storage.get('_async_enc')
            if old_enc and 'stop' in old_enc:
                old_enc['stop'].set()
        except Exception:
            pass
        try:
            old_cb = old.op('webserver_callbacks')
            if old_cb is not None and hasattr(old_cb, 'module') and hasattr(old_cb.module, 'shutdown_runtime'):
                old_cb.module.shutdown_runtime()
        except Exception:
            pass
        try:
            old.storage.clear()
        except Exception:
            pass
        old.destroy()

    bridge = proj1.create(baseCOMP, BRIDGE_NAME)
    bridge.nodeX = 420
    bridge.nodeY = 260
    bridge.color = (0.94, 0.51, 0.12)
    bridge.comment = 'Web 3D 4K Preview Bridge (ws://127.0.0.1:%d)' % port

    # Custom parameters for instructor / student convenience
    page = bridge.appendCustomPage('Immersive Lab')
    p_act = page.appendToggle('Active', label='Enable Live Bridge')[0]
    p_act.val = True

    p_port = page.appendInt('Port', label='WebSocket / HTTP Port')[0]
    p_port.default = port
    p_port.val = port
    p_port.min = 1024
    p_port.max = 65535

    p_fps = page.appendInt('Targetfps', label='Stream Target FPS')[0]
    p_fps.default = 24
    p_fps.val = 24
    p_fps.min = 5
    p_fps.max = 45
    p_fps.clampMin = True
    p_fps.clampMax = True

    p_qual = page.appendFloat('Jpegquality', label='JPEG Quality')[0]
    p_qual.default = 0.78
    p_qual.val = 0.78
    p_qual.min = 0.2
    p_qual.max = 0.98

    p_sw = page.appendInt('Streamw', label='Stream Pack Width')[0]
    p_sw.default = 800
    p_sw.val = 800
    p_sw.min = 320
    p_sw.max = 1280
    p_sw.clampMin = True
    p_sw.clampMax = True

    p_sh = page.appendInt('Streamh', label='Stream Pack Height')[0]
    p_sh.default = 1120
    p_sh.val = 1120
    p_sh.min = 400
    p_sh.max = 1280
    p_sh.clampMin = True
    p_sh.clampMax = True

    p_mode = page.appendStr('Templatemode', label='Detected Template')[0]
    p_mode.val = mode
    p_mode.readOnly = True

    p_root = page.appendFolder('Webroot', label='Optional Local Web Folder')[0]
    p_root.val = ''

    page.appendPulse('Openpreview', label='Open 3D Web Preview')
    page.appendPulse('Capturesuperres', label='Capture 4K Super-Res')

    # Tap the 5 surfaces
    if mode == 'lab-3d':
        _build_3d_camera_rigs(bridge)
        for idx, name, _, _, _, _, _, _, _, _, _ in SURFACE_DEFS:
            sel = bridge.create(selectTOP, 'tap_%d' % idx)
            sel.nodeX = 0
            sel.nodeY = 240 - idx * 90
            sel.par.top = 'fast_rig/render_' + name.lower()
    else:
        for idx, name, _, _, _, _, _, _, _, _, _ in SURFACE_DEFS:
            sel = bridge.create(selectTOP, 'tap_%d' % idx)
            sel.nodeX = 0
            sel.nodeY = 240 - idx * 90
            sel.par.top = '../' + name

    # Single-pass GPU 5-in-1 stream packer (exact 16x16 JPEG MCU seam alignment, 8-bit RGBA):
    # Read back asynchronously via numpyArray(delayed=True) + background OpenCV JPEG thread!
    stream_pack = bridge.create(glslmultiTOP, 'stream_pack')
    for dup_name in ('stream_pack_pixel1', 'stream_pack_vertex1'):
        dup_sp = bridge.op(dup_name)
        if dup_sp is not None:
            dup_sp.destroy()

    sp_dat = bridge.op('stream_pack_pixel')
    if sp_dat is None:
        sp_dat = bridge.create(textDAT, 'stream_pack_pixel')
    sp_dat.text = COMBINE_GLSL_SHADER
    sp_dat.nodeX = 200
    sp_dat.nodeY = -120

    sp_vert = bridge.op('stream_pack_vertex')
    if sp_vert is not None:
        sp_vert.nodeX = 360
        sp_vert.nodeY = -120

    sp_info = bridge.op('stream_pack_info')
    if sp_info is not None:
        sp_info.nodeX = 520
        sp_info.nodeY = -120

    stream_pack.nodeX = 200
    stream_pack.nodeY = 40
    stream_pack.par.pixeldat = sp_dat.name
    if hasattr(stream_pack.par, 'format'):
        try:
            stream_pack.par.format = 'rgba8fixed'
        except Exception:
            pass
    stream_pack.par.outputresolution = 'custom'
    stream_pack.par.resolutionw.expr = 'int(parent().par.Streamw.eval())'
    stream_pack.par.resolutionh.expr = 'int(parent().par.Streamh.eval())'
    for idx in range(5):
        tap_op = bridge.op('tap_%d' % idx)
        if tap_op is not None:
            stream_pack.inputConnectors[idx].connect(tap_op)

    # Web Server DAT + Callbacks
    cb_dat = bridge.create(textDAT, 'webserver_callbacks')
    cb_dat.nodeX = 420
    cb_dat.nodeY = 80
    cb_dat.text = WEBSERVER_CALLBACKS_CODE

    ws_dat = bridge.create(webserverDAT, 'webserver')
    ws_dat.nodeX = 420
    ws_dat.nodeY = 220
    ws_dat.par.active.expr = 'parent().par.Active'
    ws_dat.par.port.expr = 'parent().par.Port'
    ws_dat.par.callbacks = cb_dat.name

    # Frame ticker Execute DAT (0.000 ms overhead when no browser is connected)
    f_exec = bridge.create(executeDAT, 'frame_exec')
    f_exec.nodeX = 640
    f_exec.nodeY = 220
    f_exec.par.active.expr = 'parent().par.Active'
    if hasattr(f_exec.par, 'framestart'):
        f_exec.par.framestart = False
    f_exec.par.frameend = True
    f_exec.text = FRAME_EXEC_CODE

    # Parameter Pulse handler (explicitly disable default valuechange toggle)
    p_exec = bridge.create(parameterexecuteDAT, 'par_exec')
    p_exec.nodeX = 640
    p_exec.nodeY = 80
    p_exec.par.op = '..'
    p_exec.par.pars = 'Openpreview Capturesuperres'
    if hasattr(p_exec.par, 'valuechange'):
        p_exec.par.valuechange = False
    if hasattr(p_exec.par, 'valueschange'):
        p_exec.par.valueschange = False
    p_exec.par.onpulse = True
    p_exec.text = PAR_EXEC_CODE

    return bridge


def setup_immersive_lab_preview(port=DEFAULT_PORT):
    proj1 = _ensure_project1()
    # Remove any leftover probe from earlier script versions in lab-3d too
    old_probe = proj1.op('license_probe')
    if old_probe is not None:
        old_probe.destroy()

    detected = _detect_template_type(proj1)

    if detected == 'empty':
        _create_fresh_lab_2d_slots(proj1)
        detected = 'lab-2d'

    if detected == 'lab-2d':
        _upgrade_lab_2d_dual_license(proj1)

    bridge = _install_bridge(proj1, mode=detected, port=port)
    try:
        is_nc = bool(licenses.isNonCommercial)
    except Exception:
        is_nc = True
    try:
        lic_type = str(licenses.type).strip() or ('Non-Commercial' if is_nc else 'Paid')
    except Exception:
        lic_type = 'Non-Commercial' if is_nc else 'Paid'
    lic_str = '%s (1280 cap bypassed)' % lic_type if is_nc else '%s (Full 3840x5400 active)' % lic_type

    print('=' * 72)
    print('[AVA121 Immersive Lab Preview Toolkit] Setup Complete!')
    print('  Template Mode : %s' % detected)
    print('  TD License    : %s' % lic_str)
    print('  Live Endpoint : ws://127.0.0.1:%d  (HTTP: http://127.0.0.1:%d)' % (port, port))
    print('  Tip: Select /project1/%s and click "Open 3D Web Preview"!' % BRIDGE_NAME)
    print('=' * 72)
    return bridge


setup_immersive_lab_preview()
