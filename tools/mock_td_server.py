#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Standalone TouchDesigner 'ILAB' Protocol Simulator & Local Dev Server
Simulates TouchDesigner's Web Server DAT on port 9980 (HTTP static files + WebSocket ILAB binary frames)
so you can test the 5-surface live stream and 16-tile 3840x5400 Super-Res stitcher without TD open.

Usage:
    python3 tools/mock_td_server.py --port 9980
"""

import argparse
import base64
import hashlib
import io
import json
import math
import mimetypes
import os
import socket
import struct
import threading
import time
from PIL import Image, ImageDraw

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

SURFACES = [
    (0, 'FLOOR', 1280, 720, 3840, 2160, 3, 2, (38, 46, 58)),
    (1, 'FRONT', 1280, 360, 3840, 1080, 3, 1, (64, 42, 24)),
    (2, 'BACK',  1280, 360, 3840, 1080, 3, 1, (28, 54, 40)),
    (3, 'LEFT',  1280, 720, 1920, 1080, 2, 1, (48, 38, 66)),
    (4, 'RIGHT', 1280, 720, 1920, 1080, 2, 1, (28, 52, 66)),
]


def encode_ws_frame(payload: bytes, opcode: int = 0x02) -> bytes:
    header = bytearray([0x80 | opcode])
    n = len(payload)
    if n < 126:
        header.append(n)
    elif n < 65536:
        header.append(126)
        header.extend(struct.pack('!H', n))
    else:
        header.append(127)
        header.extend(struct.pack('!Q', n))
    return bytes(header) + payload


def recv_ws_frame(sock: socket.socket):
    hdr = sock.recv(2)
    if len(hdr) < 2:
        return None, None
    opcode = hdr[0] & 0x0F
    masked = (hdr[1] & 0x80) != 0
    length = hdr[1] & 0x7F
    if length == 126:
        ext = sock.recv(2)
        if len(ext) < 2:
            return None, None
        length = struct.unpack('!H', ext)[0]
    elif length == 127:
        ext = sock.recv(8)
        if len(ext) < 8:
            return None, None
        length = struct.unpack('!Q', ext)[0]
    mask = sock.recv(4) if masked else b''
    data = bytearray()
    while len(data) < length:
        chunk = sock.recv(length - len(data))
        if not chunk:
            return None, None
        data.extend(chunk)
    if masked:
        for i in range(length):
            data[i] ^= mask[i % 4]
    return opcode, bytes(data)


def render_surface_jpeg(name, w, h, base_rgb, t_sec, quality=78, tile_box=None):
    img = Image.new('RGB', (w, h), base_rgb)
    drw = ImageDraw.Draw(img)

    # Animated travelling wave bars across walls to test corner continuity
    phase = (t_sec * 0.25) % 1.0
    bar_x = int(phase * w)
    drw.rectangle([bar_x - 18, 0, bar_x + 18, h], fill=(240, 130, 30))

    # Grid lines
    step = max(64, w // 12)
    for x in range(0, w, step):
        drw.line([(x, 0), (x, h)], fill=(85, 82, 76), width=2)
    for y in range(0, h, step):
        drw.line([(0, y), (w, y)], fill=(85, 82, 76), width=2)

    drw.rectangle([3, 3, w - 4, h - 4], outline=(239, 236, 230), width=4)
    cx, cy = w // 2, h // 2
    r = min(w, h) // 3
    drw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(255, 190, 120), width=5)
    label = f'TD LIVE · {name} · {w}x{h}'
    drw.text((28, 24), label, fill=(255, 255, 255))

    if tile_box is not None:
        img = img.crop(tile_box)

    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=int(quality))
    return img.width, img.height, buf.getvalue()


def handle_ws_client(sock: socket.socket):
    state = {'fps': 12, 'quality': 78, 'running': True, 'superres_req': False}
    lock = threading.Lock()

    hello = {
        'type': 'hello',
        'server': 'Mock TouchDesigner ImmersiveLabBridge',
        'version': '1.0',
        'template': 'lab-3d',
        'nonCommercial': True,
        'fps': state['fps'],
        'quality': state['quality'] / 100.0,
    }
    sock.sendall(encode_ws_frame(json.dumps(hello).encode('utf-8'), opcode=0x01))

    def reader():
        while state['running']:
            try:
                opcode, data = recv_ws_frame(sock)
                if opcode is None or opcode == 0x08:
                    state['running'] = False
                    break
                if opcode == 0x01:
                    msg = json.loads(data.decode('utf-8'))
                    cmd = msg.get('cmd')
                    if cmd == 'config':
                        with lock:
                            if 'fps' in msg:
                                state['fps'] = max(1, min(30, int(msg['fps'])))
                            if 'quality' in msg:
                                state['quality'] = int(float(msg['quality']) * 100)
                    elif cmd == 'superres_snapshot':
                        with lock:
                            state['superres_req'] = True
            except Exception:
                state['running'] = False
                break

    threading.Thread(target=reader, daemon=True).start()

    frame_num = 0
    t0 = time.time()
    try:
        while state['running']:
            t_now = time.time() - t0
            with lock:
                do_sr = state['superres_req']
                state['superres_req'] = False
                fps = state['fps']
                qual = state['quality']

            if do_sr:
                # Stream 16-tile native 3840x5400 Super-Res tiles (each <= 1280x1080)
                for sid, name, _, _, fw, fh, cols, rows, rgb in SURFACES:
                    tw = fw // cols
                    th = fh // rows
                    for ry in range(rows):
                        for cx in range(cols):
                            tidx = ry * cols + cx
                            box = (cx * tw, ry * th, (cx + 1) * tw, (ry + 1) * th)
                            ow, oh, jpg = render_surface_jpeg(name + ' 4K', fw, fh, rgb, t_now, quality=90, tile_box=box)
                            hdr = struct.pack('<4sBBBBHHI', b'ILAB', sid, tidx, cols, rows, ow, oh, frame_num)
                            sock.sendall(encode_ws_frame(hdr + jpg, opcode=0x02))
                done = {'type': 'superres_complete', 'resolution': '3840x5400', 'tiles': 16}
                sock.sendall(encode_ws_frame(json.dumps(done).encode('utf-8'), opcode=0x01))
            else:
                for sid, name, ncw, nch, _, _, _, _, rgb in SURFACES:
                    ow, oh, jpg = render_surface_jpeg(name, ncw, nch, rgb, t_now, quality=qual)
                    hdr = struct.pack('<4sBBBBHHI', b'ILAB', sid, 0, 1, 1, ow, oh, frame_num)
                    sock.sendall(encode_ws_frame(hdr + jpg, opcode=0x02))

            frame_num += 1
            time.sleep(1.0 / max(1, fps))
    except Exception:
        pass
    finally:
        state['running'] = False
        try:
            sock.close()
        except Exception:
            pass


HTTP_STATE = {'fps': 12, 'quality': 78, 'frame': 0, 't0': time.time()}


def _pack_chunk(sid, tidx, cols, rows, ow, oh, frame_num, jpg):
    pkt = struct.pack('<4sBBBBHHI', b'ILAB', sid, tidx, cols, rows, ow, oh, frame_num & 0xFFFFFFFF) + jpg
    return struct.pack('<I', len(pkt)) + pkt


def handle_connection(conn: socket.socket):
    try:
        raw = conn.recv(4096).decode('utf-8', errors='replace')
        if not raw:
            conn.close()
            return
        lines = raw.split('\r\n')
        req_line = lines[0].split()
        if len(req_line) < 2:
            conn.close()
            return
        raw_uri = req_line[1]
        path, _, query_str = raw_uri.partition('?')
        qpars = {}
        for kv in query_str.split('&'):
            if '=' in kv:
                k, v = kv.split('=', 1)
                qpars[k] = v

        headers = {}
        for line in lines[1:]:
            if ':' in line:
                k, v = line.split(':', 1)
                headers[k.strip().lower()] = v.strip()

        if headers.get('upgrade', '').lower() == 'websocket':
            key = headers.get('sec-websocket-key', '')
            accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode('utf-8')).digest()).decode('utf-8')
            resp = (
                'HTTP/1.1 101 Switching Protocols\r\n'
                'Upgrade: websocket\r\n'
                'Connection: Upgrade\r\n'
                f'Sec-WebSocket-Accept: {accept}\r\n\r\n'
            )
            conn.sendall(resp.encode('utf-8'))
            handle_ws_client(conn)
            return

        if path == '/api/status':
            if 'fps' in qpars:
                HTTP_STATE['fps'] = max(1, min(60, int(qpars['fps'])))
            if 'quality' in qpars:
                HTTP_STATE['quality'] = int(float(qpars['quality']) * 100)
            body = json.dumps({
                'type': 'hello',
                'server': 'Mock TouchDesigner ImmersiveLabBridge',
                'version': '1.0',
                'template': 'lab-3d',
                'nonCommercial': True,
                'fps': HTTP_STATE['fps'],
                'quality': HTTP_STATE['quality'] / 100.0,
            }).encode('utf-8')
            hdr = (
                'HTTP/1.1 200 OK\r\n'
                'Content-Type: application/json; charset=utf-8\r\n'
                f'Content-Length: {len(body)}\r\n'
                'Access-Control-Allow-Origin: *\r\n'
                'Connection: close\r\n\r\n'
            )
            conn.sendall(hdr.encode('utf-8') + body)
            conn.close()
            return

        if path == '/api/bundle':
            qual = int(float(qpars.get('quality', HTTP_STATE['quality'] / 100.0)) * 100)
            HTTP_STATE['frame'] += 1
            fnum = HTTP_STATE['frame']
            t_now = time.time() - HTTP_STATE['t0']
            chunks = []
            for sid, name, ncw, nch, _, _, _, _, rgb in SURFACES:
                ow, oh, jpg = render_surface_jpeg(name, ncw, nch, rgb, t_now, quality=qual)
                chunks.append(_pack_chunk(sid, 0, 1, 1, ow, oh, fnum, jpg))
            body = b''.join(chunks)
            hdr = (
                'HTTP/1.1 200 OK\r\n'
                'Content-Type: application/octet-stream\r\n'
                f'Content-Length: {len(body)}\r\n'
                'Access-Control-Allow-Origin: *\r\n'
                'Connection: close\r\n\r\n'
            )
            conn.sendall(hdr.encode('utf-8') + body)
            conn.close()
            return

        if path == '/api/superres':
            HTTP_STATE['frame'] += 1
            fnum = HTTP_STATE['frame']
            t_now = time.time() - HTTP_STATE['t0']
            chunks = []
            for sid, name, _, _, fw, fh, cols, rows, rgb in SURFACES:
                tw = fw // cols
                th = fh // rows
                for ry in range(rows):
                    for cx in range(cols):
                        tidx = ry * cols + cx
                        box = (cx * tw, ry * th, (cx + 1) * tw, (ry + 1) * th)
                        ow, oh, jpg = render_surface_jpeg(name + ' 4K', fw, fh, rgb, t_now, quality=90, tile_box=box)
                        chunks.append(_pack_chunk(sid, tidx, cols, rows, ow, oh, fnum, jpg))
            body = b''.join(chunks)
            hdr = (
                'HTTP/1.1 200 OK\r\n'
                'Content-Type: application/octet-stream\r\n'
                f'Content-Length: {len(body)}\r\n'
                'X-ILAB-Resolution: 3840x5400\r\n'
                'X-ILAB-Tiles: 16\r\n'
                'Access-Control-Allow-Origin: *\r\n'
                'Access-Control-Expose-Headers: X-ILAB-Resolution, X-ILAB-Tiles\r\n'
                'Connection: close\r\n\r\n'
            )
            conn.sendall(hdr.encode('utf-8') + body)
            conn.close()
            return

        # Serve static files from repository root
        if path == '/':
            path = '/index.html'
        rel = os.path.normpath(path.lstrip('/'))
        full = os.path.abspath(os.path.join(ROOT_DIR, rel))
        if not full.startswith(ROOT_DIR) or not os.path.isfile(full):
            conn.sendall(b'HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\n\r\nNot Found')
            conn.close()
            return

        ctype, _ = mimetypes.guess_type(full)
        with open(full, 'rb') as fh:
            body = fh.read()
        hdr = (
            'HTTP/1.1 200 OK\r\n'
            f'Content-Type: {ctype or "application/octet-stream"}\r\n'
            f'Content-Length: {len(body)}\r\n'
            'Access-Control-Allow-Origin: *\r\n'
            'Connection: close\r\n\r\n'
        )
        conn.sendall(hdr.encode('utf-8') + body)
        conn.close()
    except Exception:
        try:
            conn.close()
        except Exception:
            pass


def main():
    parser = argparse.ArgumentParser(description='Mock TouchDesigner ILAB Server')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=9980)
    args = parser.parse_args()

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((args.host, args.port))
    srv.listen(16)
    print(f'[Mock TD Server] Serving HTTP + ILAB WebSocket on http://{args.host}:{args.port}')
    try:
        while True:
            conn, _ = srv.accept()
            threading.Thread(target=handle_connection, args=(conn,), daemon=True).start()
    except KeyboardInterrupt:
        pass
    finally:
        srv.close()


if __name__ == '__main__':
    main()
