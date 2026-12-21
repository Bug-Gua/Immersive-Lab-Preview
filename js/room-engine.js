/* ==========================================================================
   HKBU AVA121 · Three.js 3D Room & Unfolded 3840×5400 Spatial Engine
   ========================================================================== */
(function (global) {
  'use strict';

  const SPECS = global.ImmersiveLab.SPECS;

  const EQUIRECT_VERT = [
    'varying vec2 vUv;',
    'uniform vec3 uRoomCenter;',
    'uniform vec3 uRoomRight;',
    'uniform vec3 uRoomUp;',
    'varying vec3 vRoomPos;',
    'void main() {',
    '  vUv = uv;',
    '  vRoomPos = uRoomCenter + (uv.x - 0.5) * uRoomRight + (uv.y - 0.5) * uRoomUp;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');

  const EQUIRECT_FRAG = [
    'precision highp float;',
    'uniform sampler2D uMap;',
    'uniform float uOpacity;',
    'uniform float uYawOffset;',
    'varying vec3 vRoomPos;',
    'const float PI = 3.141592653589793;',
    'void main() {',
    '  vec3 dir = normalize(vRoomPos - vec3(0.0, 1.5, 0.0));',
    '  float u = fract(atan(dir.x, -dir.z) / (2.0 * PI) + 0.5 + uYawOffset);',
    '  float v = clamp(asin(clamp(dir.y, -1.0, 1.0)) / PI + 0.5, 0.0, 1.0);',
    '  vec4 texel = texture2D(uMap, vec2(u, v));',
    '  gl_FragColor = vec4(texel.rgb, texel.a * uOpacity);',
    '}'
  ].join('\n');

  class RoomEngine {
    constructor(hostEl, options) {
      this.host = hostEl;
      this.opts = options || {};
      this.onCameraMove = this.opts.onCameraMove || function () {};

      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      this.host.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1.6, 0.08, 220);

      this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.U = SPECS.room.width / SPECS.atlas.width; // 10.5 / 3840 metres per atlas pixel
      this.CY = 2.2;

      // Navigation state: 'orbit' | 'fp' | 'unfold'
      this.navMode = 'orbit';
      this.orbit = { theta: 0.56, phi: 1.02, radius: 17.5, target: new THREE.Vector3(0, 1.3, 0), autoRotate: false };
      this.fp = { pos: new THREE.Vector3(0, 1.5, 0), yaw: 0, pitch: 0, fov: 75 };
      this.keys = {};

      // Morph animation (0 = 3D room, 1 = unfolded 3840×5400 canvas)
      this.unfoldTarget = 0;
      this.unfoldT = 0;
      this.animStart = 0;
      this.animFrom = 0;
      this.animating = false;

      // Content mode: 'surfaces' | 'equirect'
      this.contentMode = 'surfaces';
      this.equirectTexture = null;
      this.equirectYaw = 0;

      // Overlay visibility flags
      this.overlays = {
        door: true,
        person: true,
        cams: false,
        grid: false,
        ceiling: true
      };

      this.surfaces = [];
      this._buildRoom();
      this._buildOverlays();
      this._bindEvents();
      this.updateThemeColors();
      this.resize();

      this._lastFrameTs = performance.now();
      this._rafId = requestAnimationFrame(ts => this._tick(ts));
    }

    _cssVar(name, fallback) {
      const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return val || fallback;
    }

    updateThemeColors() {
      const bg = this._cssVar('--viewer-bg', '#151412');
      this.renderer.setClearColor(new THREE.Color(bg), 1);
      this.surfaces.forEach(s => {
        if (s.sourceType === 'calibration') {
          this._drawCalibrationCanvas(s);
        }
      });
    }

    _buildRoom() {
      const planeGeo = new THREE.PlaneGeometry(1, 1);

      SPECS.surfaces.forEach(spec => {
        const pRoom = new THREE.Vector3(spec.pos[0], spec.pos[1], spec.pos[2]);
        const qRoom = new THREE.Quaternion().setFromEuler(new THREE.Euler(spec.rot[0], spec.rot[1], spec.rot[2]));
        const sRoom = new THREE.Vector3(spec.physical[0], spec.physical[1], 1);

        const pw = spec.viewportPx[0];
        const ph = spec.viewportPx[1];
        const pCanvas = new THREE.Vector3(
          (spec.atlasOffset[0] + pw / 2 - SPECS.atlas.width / 2) * this.U,
          this.CY - (spec.atlasOffset[1] + ph / 2 - SPECS.atlas.height / 2) * this.U,
          0
        );
        const qCanvas = new THREE.Quaternion();
        const sCanvas = new THREE.Vector3(pw * this.U, ph * this.U, 1);

        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(qRoom);
        const rightVec = new THREE.Vector3(spec.physical[0], 0, 0).applyQuaternion(qRoom);
        const upVec = new THREE.Vector3(0, spec.physical[1], 0).applyQuaternion(qRoom);

        // Calibration canvas
        const calCanvas = document.createElement('canvas');
        // Stitched tile buffer canvas (used for TD live frames & 16-tile 4K super-res)
        const liveCanvas = document.createElement('canvas');
        liveCanvas.width = spec.viewportPx[0];
        liveCanvas.height = spec.viewportPx[1];

        const stdMat = new THREE.MeshBasicMaterial({
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 1
        });

        const eqMat = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uOpacity: { value: 1.0 },
            uYawOffset: { value: 0.0 },
            uRoomCenter: { value: pRoom.clone() },
            uRoomRight: { value: rightVec },
            uRoomUp: { value: upVec }
          },
          vertexShader: EQUIRECT_VERT,
          fragmentShader: EQUIRECT_FRAG,
          side: THREE.DoubleSide,
          transparent: true
        });

        const mesh = new THREE.Mesh(planeGeo, stdMat);
        mesh.position.copy(pRoom);
        mesh.quaternion.copy(qRoom);
        mesh.scale.copy(sRoom);
        this.scene.add(mesh);

        const surf = {
          spec: spec,
          id: spec.id,
          mesh: mesh,
          stdMat: stdMat,
          eqMat: eqMat,
          pRoom: pRoom,
          qRoom: qRoom,
          sRoom: sRoom,
          pCanvas: pCanvas,
          qCanvas: qCanvas,
          sCanvas: sCanvas,
          normal: normal,
          opacity: 1,
          calCanvas: calCanvas,
          calTex: null,
          liveCanvas: liveCanvas,
          liveCtx: liveCanvas.getContext('2d'),
          liveTex: null,
          customTex: null,
          mediaEl: null,
          sourceType: 'calibration', // 'calibration' | 'media' | 'live' | 'atlas'
          gridGroup: null
        };

        this._drawCalibrationCanvas(surf);
        surf.calTex = new THREE.CanvasTexture(calCanvas);
        surf.calTex.encoding = THREE.sRGBEncoding;
        surf.calTex.anisotropy = this.maxAniso;
        stdMat.map = surf.calTex;

        this.surfaces.push(surf);
      });
    }

    _drawCalibrationCanvas(surf) {
      const spec = surf.spec;
      const scale = 0.5; // 1920px wide high-DPI crisp procedural calibration texture
      const cw = Math.round(spec.viewportPx[0] * scale);
      const ch = Math.round(spec.viewportPx[1] * scale);
      const c = surf.calCanvas;
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      const g = c.getContext('2d');
      const fill = this._cssVar(spec.colorVar, spec.fallbackHex);
      g.fillStyle = fill;
      g.fillRect(0, 0, cw, ch);

      // 0.5m physical metric grid!
      // Note: horizontally cw covers physical[0] metres, vertically ch covers physical[1] metres.
      const stepX = cw / (spec.physical[0] / 0.5);
      const stepY = ch / (spec.physical[1] / 0.5);

      g.lineWidth = 1;
      for (let i = 1; i < Math.round(spec.physical[0] / 0.5); i++) {
        const x = i * stepX;
        g.strokeStyle = (i % 2 === 0) ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.08)';
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ch); g.stroke();
      }
      for (let j = 1; j < Math.round(spec.physical[1] / 0.5); j++) {
        const y = j * stepY;
        g.strokeStyle = (j % 2 === 0) ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.08)';
        g.beginPath(); g.moveTo(0, y); g.lineTo(cw, y); g.stroke();
      }

      // Outer border
      g.strokeStyle = '#1b1a18';
      g.lineWidth = 5;
      g.strokeRect(2.5, 2.5, cw - 5, ch - 5);

      // Center physical circle (pre-squeezed in pixel space so it projects as a TRUE round circle on the physical 10.5×3.5m wall!)
      const cx = cw / 2;
      const cy = ch / 2;
      const physRadiusM = Math.min(spec.physical[0], spec.physical[1]) * 0.30;
      const rxPx = (physRadiusM / spec.physical[0]) * cw;
      const ryPx = (physRadiusM / spec.physical[1]) * ch;

      if (spec.needs3to1Fix) {
        // Dashed red circle showing what happens if student draws a naive circle in 3840x1080 pixel space
        g.save();
        g.setLineDash([10, 8]);
        g.strokeStyle = 'rgba(185, 45, 32, 0.65)';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(cx, cy, ryPx, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // Solid true-physical round circle
      g.strokeStyle = '#1b1a18';
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(cx, cy, rxPx, ryPx, 0, 0, Math.PI * 2);
      g.stroke();

      // Crosshair
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx - rxPx * 1.15, cy); g.lineTo(cx + rxPx * 1.15, cy);
      g.moveTo(cx, cy - ryPx * 1.15); g.lineTo(cx, cy + ryPx * 1.15);
      g.stroke();

      // Typography
      g.fillStyle = '#1b1a18';
      const titleSize = Math.round(Math.min(ch * 0.16, 86));
      g.font = '800 ' + titleSize + 'px "Rethink Sans", system-ui, sans-serif';
      g.textBaseline = 'top';
      g.fillText(spec.shortName, 26, 22);

      const metaSize = Math.max(20, Math.round(titleSize * 0.34));
      g.font = '600 ' + metaSize + 'px "JetBrains Mono", monospace';
      g.textBaseline = 'bottom';
      const lineGap = metaSize * 1.35;
      if (spec.needs3to1Fix) {
        g.fillStyle = '#a54804';
        g.fillText('Make flat media: ' + spec.authoredPx[0] + ' × ' + spec.authoredPx[1] + ' (3:1)', 26, ch - 22 - lineGap * 2);
      }
      g.fillStyle = '#1b1a18';
      g.fillText('Physical: ' + spec.physical[0] + ' × ' + spec.physical[1] + ' m', 26, ch - 22 - lineGap);
      g.fillText('Viewport: ' + spec.viewportPx[0] + ' × ' + spec.viewportPx[1] + ' px', 26, ch - 22);

      // Eye-level 1.5m reference line on the 4 walls
      if (spec.id !== 'floor') {
        const eyeYFromTop = ((3.5 - 1.5) / 3.5) * ch;
        g.save();
        g.setLineDash([12, 8]);
        g.strokeStyle = 'rgba(224, 114, 16, 0.85)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(0, eyeYFromTop);
        g.lineTo(cw, eyeYFromTop);
        g.stroke();
        g.fillStyle = '#a54804';
        g.font = '700 ' + Math.round(metaSize * 0.82) + 'px "JetBrains Mono", monospace';
        g.textAlign = 'right';
        g.fillText('EYE 1.5m', cw - 24, eyeYFromTop - 8);
        g.restore();
      }

      if (surf.calTex) {
        surf.calTex.needsUpdate = true;
      }
    }

    _buildOverlays() {
      const planeGeo = new THREE.PlaneGeometry(1, 1);

      // 1. Door patch attached to Left Wall mesh so it folds/unfolds with Left Wall!
      const leftSurf = this.getSurface('left');
      const dc = document.createElement('canvas');
      dc.width = 200;
      dc.height = 460;
      const dg = dc.getContext('2d');
      dg.fillStyle = 'rgba(46, 43, 39, 0.78)';
      dg.fillRect(0, 0, 200, 460);
      dg.strokeStyle = '#f0821e';
      dg.lineWidth = 10;
      dg.strokeRect(5, 5, 190, 450);
      dg.fillStyle = '#efece6';
      dg.beginPath();
      dg.arc(162, 240, 9, 0, Math.PI * 2);
      dg.fill();
      dg.font = '800 34px "Rethink Sans", sans-serif';
      dg.textAlign = 'center';
      dg.fillText('DOOR', 100, 74);
      dg.font = '600 20px "JetBrains Mono", monospace';
      dg.fillStyle = '#ffb067';
      dg.fillText('0.9 × 2.1m', 100, 110);

      const doorTex = new THREE.CanvasTexture(dc);
      doorTex.encoding = THREE.sRGBEncoding;
      this.doorMat = new THREE.MeshBasicMaterial({
        map: doorTex,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
      this.doorMesh = new THREE.Mesh(planeGeo, this.doorMat);
      this.doorMesh.position.set(0, (1.05 - 1.75) / 3.5, 0.012);
      this.doorMesh.scale.set(0.9 / 6.0, 2.1 / 3.5, 1);
      this.doorMesh.renderOrder = 3;
      leftSurf.mesh.add(this.doorMesh);

      // 2. Corner-crossing 0.5m physical alignment wireframes parented to each surface mesh
      this.gridMats = [];
      this.surfaces.forEach(s => {
        const pts = [];
        const nx = Math.round(s.spec.physical[0] / 1.0);
        const ny = Math.round(s.spec.physical[1] / 0.5);
        for (let i = 0; i <= nx; i++) {
          const u = i / nx - 0.5;
          pts.push(new THREE.Vector3(u, -0.5, 0.008), new THREE.Vector3(u, 0.5, 0.008));
        }
        for (let j = 0; j <= ny; j++) {
          const v = j / ny - 0.5;
          pts.push(new THREE.Vector3(-0.5, v, 0.008), new THREE.Vector3(0.5, v, 0.008));
        }
        const gMat = new THREE.LineBasicMaterial({
          color: 0xf0821e,
          transparent: true,
          opacity: 0.65,
          depthTest: true
        });
        const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), gMat);
        lines.renderOrder = 4;
        lines.visible = this.overlays.grid;
        s.mesh.add(lines);
        s.gridLines = lines;
        this.gridMats.push(gMat);
      });

      // 3. Open Ceiling boundary at y = 3.5m
      const ceilPts = [
        new THREE.Vector3(-5.25, 3.5, -3),
        new THREE.Vector3(5.25, 3.5, -3),
        new THREE.Vector3(5.25, 3.5, 3),
        new THREE.Vector3(-5.25, 3.5, 3),
        new THREE.Vector3(-5.25, 3.5, -3)
      ];
      this.ceilingMat = new THREE.LineDashedMaterial({
        color: 0x9b958b,
        dashSize: 0.25,
        gapSize: 0.18,
        transparent: true
      });
      this.ceilingLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ceilPts), this.ceilingMat);
      this.ceilingLine.computeLineDistances();
      this.scene.add(this.ceilingLine);

      // 4. 1.7m Human Visitor + Sweet Spot Eye Marker at (0, 1.5, 0)
      this.personGroup = new THREE.Group();
      this.personMat = new THREE.MeshBasicMaterial({ color: 0x8f8a82, transparent: true, opacity: 0.85 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.36, 20), this.personMat);
      body.position.y = 0.68;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 14), this.personMat);
      head.position.y = 1.56;
      this.personGroup.add(body, head);
      this.scene.add(this.personGroup);

      this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xf0821e, depthTest: false, transparent: true });
      this.eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), this.eyeMat);
      this.eyeMesh.position.set(0, 1.5, 0);
      this.eyeMesh.renderOrder = 10;
      this.scene.add(this.eyeMesh);

      // 5. Five Camera Frusta from Sweet Spot (0, 1.5, 0)
      const eye = new THREE.Vector3(0, 1.5, 0);
      const frustaPts = [];
      this.surfaces.forEach(s => {
        [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(corner => {
          const p = new THREE.Vector3(corner[0] * s.spec.physical[0], corner[1] * s.spec.physical[1], 0)
            .applyQuaternion(s.qRoom)
            .add(s.pRoom);
          frustaPts.push(eye.clone(), p);
        });
      });
      this.frustaMat = new THREE.LineBasicMaterial({
        color: 0xf0821e,
        transparent: true,
        opacity: 0.72,
        depthTest: false
      });
      this.frustaLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(frustaPts), this.frustaMat);
      this.frustaLines.renderOrder = 9;
      this.frustaLines.visible = this.overlays.cams;
      this.scene.add(this.frustaLines);
    }

    getSurface(idOrIndex) {
      if (typeof idOrIndex === 'number') {
        return this.surfaces[idOrIndex] || null;
      }
      return this.surfaces.find(s => s.id === idOrIndex) || null;
    }

    /* ---------------- Content Setters ---------------- */

    setContentMode(mode) {
      this.contentMode = mode;
      this.surfaces.forEach(s => {
        s.mesh.material = (mode === 'equirect' && this.equirectTexture) ? s.eqMat : s.stdMat;
      });
    }

    setSurfaceTexture(surfaceId, texture, mediaEl, sourceType) {
      const s = this.getSurface(surfaceId);
      if (!s) return;
      if (s.customTex && s.customTex !== texture) {
        s.customTex.dispose();
      }
      texture.encoding = THREE.sRGBEncoding;
      texture.anisotropy = this.maxAniso;
      s.customTex = texture;
      s.mediaEl = mediaEl || null;
      s.sourceType = sourceType || 'media';
      s.stdMat.map = texture;
      s.stdMat.needsUpdate = true;
      if (this.contentMode !== 'surfaces') {
        this.setContentMode('surfaces');
      }
    }

    resetSurfaceToCalibration(surfaceId) {
      const s = this.getSurface(surfaceId);
      if (!s) return;
      if (s.customTex) {
        s.customTex.dispose();
        s.customTex = null;
      }
      s.mediaEl = null;
      s.sourceType = 'calibration';
      this._drawCalibrationCanvas(s);
      s.stdMat.map = s.calTex;
      s.stdMat.needsUpdate = true;
    }

    resetAllToCalibration() {
      this.setContentMode('surfaces');
      this.surfaces.forEach(s => this.resetSurfaceToCalibration(s.id));
    }

    /**
     * Draw an incoming live frame or Super-Res tile onto a surface's canvas texture.
     * Supports both whole-surface frames (cols=1, rows=1) and multi-tile 4K super-res (e.g. 3×2 Floor = 3840×2160).
     */
    blitLiveTile(surfaceIndex, bitmap, tileIndex, cols, rows) {
      const s = this.getSurface(surfaceIndex);
      if (!s) return;

      const gridCols = Math.max(1, cols || 1);
      const gridRows = Math.max(1, rows || 1);
      const targetW = (gridCols === 1 && gridRows === 1) ? bitmap.width : bitmap.width * gridCols;
      const targetH = (gridCols === 1 && gridRows === 1) ? bitmap.height : bitmap.height * gridRows;

      if (s.liveCanvas.width !== targetW || s.liveCanvas.height !== targetH) {
        s.liveCanvas.width = targetW;
        s.liveCanvas.height = targetH;
        if (s.liveTex) {
          s.liveTex.dispose();
          s.liveTex = null;
        }
      }

      const col = tileIndex % gridCols;
      const row = Math.floor(tileIndex / gridCols);
      const dx = col * bitmap.width;
      const dy = row * bitmap.height;

      s.liveCtx.drawImage(bitmap, dx, dy, bitmap.width, bitmap.height);

      if (!s.liveTex) {
        s.liveTex = new THREE.CanvasTexture(s.liveCanvas);
        s.liveTex.encoding = THREE.sRGBEncoding;
        s.liveTex.anisotropy = this.maxAniso;
        s.liveTex.minFilter = THREE.LinearFilter;
        s.liveTex.magFilter = THREE.LinearFilter;
      } else {
        s.liveTex.needsUpdate = true;
      }

      if (s.sourceType !== 'live' || s.stdMat.map !== s.liveTex) {
        s.sourceType = 'live';
        s.stdMat.map = s.liveTex;
        s.stdMat.needsUpdate = true;
      }
      if (this.contentMode !== 'surfaces') {
        this.setContentMode('surfaces');
      }
    }

    /**
     * Slice a full 3840×5400 Master Atlas image/video across all 5 surfaces without duplicating GPU memory.
     */
    setMasterAtlasSource(baseTexture, mediaEl) {
      this.setContentMode('surfaces');
      const W = SPECS.atlas.width;
      const H = SPECS.atlas.height;

      this.surfaces.forEach(s => {
        const subTex = baseTexture.clone();
        subTex.needsUpdate = true;
        subTex.encoding = THREE.sRGBEncoding;
        subTex.anisotropy = this.maxAniso;
        subTex.wrapS = THREE.ClampToEdgeWrapping;
        subTex.wrapT = THREE.ClampToEdgeWrapping;

        const ox = s.spec.atlasOffset[0];
        const oy = s.spec.atlasOffset[1];
        const pw = s.spec.viewportPx[0];
        const ph = s.spec.viewportPx[1];

        // WebGL UV origin is bottom-left; atlasOffset origin is top-left
        subTex.repeat.set(pw / W, ph / H);
        subTex.offset.set(ox / W, 1.0 - (oy + ph) / H);

        if (s.customTex) s.customTex.dispose();
        s.customTex = subTex;
        s.mediaEl = mediaEl || null;
        s.sourceType = 'atlas';
        s.stdMat.map = subTex;
        s.stdMat.needsUpdate = true;
      });
    }

    /**
     * Project a 2:1 360° Equirectangular image/video from the Sweet Spot (0, 1.5, 0) onto all 5 physical walls.
     */
    setEquirectSource(texture, mediaEl) {
      if (this.equirectTexture && this.equirectTexture !== texture) {
        this.equirectTexture.dispose();
      }
      texture.encoding = THREE.sRGBEncoding;
      texture.anisotropy = this.maxAniso;
      texture.minFilter = THREE.LinearFilter;
      this.equirectTexture = texture;
      this.equirectMediaEl = mediaEl || null;
      this.surfaces.forEach(s => {
        s.eqMat.uniforms.uMap.value = texture;
      });
      this.setContentMode('equirect');
    }

    setEquirectYaw(deg) {
      this.equirectYaw = (deg || 0) / 360;
      this.surfaces.forEach(s => {
        s.eqMat.uniforms.uYawOffset.value = this.equirectYaw;
      });
    }

    /* ---------------- Camera & View Presets ---------------- */

    applyCameraPreset(presetId) {
      const p = SPECS.cameraPresets[presetId];
      if (!p) return;

      if (p.mode === 'unfold') {
        this.navMode = 'unfold';
        this._startUnfoldAnim(1);
        this.host.classList.remove('fp-active');
      } else {
        if (this.unfoldTarget !== 0) {
          this._startUnfoldAnim(0);
        }
        if (p.mode === 'orbit') {
          this.navMode = 'orbit';
          this.orbit.theta = p.theta;
          this.orbit.phi = p.phi;
          this.orbit.target.set(p.target[0], p.target[1], p.target[2]);
          this.camera.fov = 42;
          this.camera.updateProjectionMatrix();
          this.host.classList.remove('fp-active');
        } else if (p.mode === 'fp') {
          this.navMode = 'fp';
          this.fp.pos.set(p.pos[0], p.pos[1], p.pos[2]);
          this.fp.yaw = p.yaw;
          this.fp.pitch = p.pitch;
          this.fp.fov = p.fov || 75;
          this.camera.fov = this.fp.fov;
          this.camera.updateProjectionMatrix();
          this.host.classList.add('fp-active');
        }
      }
      this._emitCameraTelemetry();
    }

    teleportViewer(x, z) {
      const cx = Math.max(-5.0, Math.min(5.0, x));
      const cz = Math.max(-2.75, Math.min(2.75, z));
      if (this.unfoldTarget !== 0) {
        this._startUnfoldAnim(0);
      }
      this.navMode = 'fp';
      this.fp.pos.set(cx, this.fp.pos.y || 1.5, cz);
      this.camera.fov = this.fp.fov;
      this.camera.updateProjectionMatrix();
      this.host.classList.add('fp-active');
      this._emitCameraTelemetry();
    }

    setOverlay(name, enabled) {
      this.overlays[name] = !!enabled;
      if (name === 'cams') this.frustaLines.visible = !!enabled;
      if (name === 'grid') {
        this.surfaces.forEach(s => { if (s.gridLines) s.gridLines.visible = !!enabled; });
      }
    }

    _startUnfoldAnim(target) {
      this.animFrom = this.unfoldT;
      this.unfoldTarget = target;
      this.animStart = performance.now();
      this.animating = true;
    }

    /* ---------------- Full 3840×5400 Master PNG Exporter ---------------- */

    exportMasterAtlasBlob(callback) {
      const W = SPECS.atlas.width;
      const H = SPECS.atlas.height;
      const out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);

      if (this.contentMode === 'equirect' && this.equirectTexture && this.equirectTexture.image) {
        // Render exact unfolded 3840×5400 offscreen via WebGL orthographic snapshot!
        const prevW = this.renderer.domElement.width;
        const prevH = this.renderer.domElement.height;
        const ortho = new THREE.OrthographicCamera(
          -W * this.U / 2, W * this.U / 2,
          this.CY + H * this.U / 2, this.CY - H * this.U / 2,
          0.1, 50
        );
        ortho.position.set(0, this.CY, 10);
        ortho.lookAt(0, this.CY, 0);

        const saved = this.surfaces.map(s => ({
          pos: s.mesh.position.clone(),
          quat: s.mesh.quaternion.clone(),
          scale: s.mesh.scale.clone(),
          op: s.eqMat.uniforms.uOpacity.value,
          gridVis: s.gridLines ? s.gridLines.visible : false
        }));
        const doorVis = this.doorMesh.visible;
        const personVis = this.personGroup.visible;
        const eyeVis = this.eyeMesh.visible;
        const ceilVis = this.ceilingLine.visible;
        const camVis = this.frustaLines.visible;

        this.doorMesh.visible = false;
        this.personGroup.visible = false;
        this.eyeMesh.visible = false;
        this.ceilingLine.visible = false;
        this.frustaLines.visible = false;

        this.surfaces.forEach(s => {
          s.mesh.position.copy(s.pCanvas);
          s.mesh.quaternion.copy(s.qCanvas);
          s.mesh.scale.copy(s.sCanvas);
          s.eqMat.uniforms.uOpacity.value = 1.0;
          if (s.gridLines) s.gridLines.visible = false;
        });

        const rt = new THREE.WebGLRenderTarget(W, H, { encoding: THREE.sRGBEncoding });
        this.renderer.setRenderTarget(rt);
        this.renderer.render(this.scene, ortho);
        const pixels = new Uint8Array(W * H * 4);
        this.renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);
        this.renderer.setRenderTarget(null);
        rt.dispose();

        // Flip Y from WebGL bottom-up to Canvas top-down
        const imgData = ctx.createImageData(W, H);
        const rowBytes = W * 4;
        for (let y = 0; y < H; y++) {
          const srcOff = (H - 1 - y) * rowBytes;
          const dstOff = y * rowBytes;
          imgData.data.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
        }
        ctx.putImageData(imgData, 0, 0);

        // Restore scene state
        this.doorMesh.visible = doorVis;
        this.personGroup.visible = personVis;
        this.eyeMesh.visible = eyeVis;
        this.ceilingLine.visible = ceilVis;
        this.frustaLines.visible = camVis;
        this.surfaces.forEach((s, i) => {
          s.mesh.position.copy(saved[i].pos);
          s.mesh.quaternion.copy(saved[i].quat);
          s.mesh.scale.copy(saved[i].scale);
          s.eqMat.uniforms.uOpacity.value = saved[i].op;
          if (s.gridLines) s.gridLines.visible = saved[i].gridVis;
        });
        this.renderer.setSize(prevW / this.renderer.getPixelRatio(), prevH / this.renderer.getPixelRatio(), false);
      } else {
        // Direct 2D native drawImage from each surface's highest-resolution backing source
        this.surfaces.forEach(s => {
          const ox = s.spec.atlasOffset[0];
          const oy = s.spec.atlasOffset[1];
          const pw = s.spec.viewportPx[0];
          const ph = s.spec.viewportPx[1];

          if (s.sourceType === 'atlas' && s.mediaEl) {
            const srcW = s.mediaEl.videoWidth || s.mediaEl.naturalWidth || s.mediaEl.width || W;
            const srcH = s.mediaEl.videoHeight || s.mediaEl.naturalHeight || s.mediaEl.height || H;
            ctx.drawImage(
              s.mediaEl,
              (ox / W) * srcW, (oy / H) * srcH, (pw / W) * srcW, (ph / H) * srcH,
              ox, oy, pw, ph
            );
          } else if (s.sourceType === 'live') {
            ctx.drawImage(s.liveCanvas, ox, oy, pw, ph);
          } else if (s.sourceType === 'media' && s.mediaEl) {
            ctx.drawImage(s.mediaEl, ox, oy, pw, ph);
          } else {
            ctx.drawImage(s.calCanvas, ox, oy, pw, ph);
          }
        });
      }

      out.toBlob(blob => callback(blob), 'image/png');
    }

    /* ---------------- Interaction & Render Loop ---------------- */

    resize() {
      const w = Math.max(100, this.host.clientWidth);
      const h = Math.max(100, this.host.clientHeight);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }

    _canvasCamPose() {
      const tan = Math.tan(THREE.MathUtils.degToRad(42 / 2));
      const H = SPECS.atlas.height * this.U;
      const W = SPECS.atlas.width * this.U;
      const d = Math.max((H / 2 * 1.08) / tan, (W / 2 * 1.14) / (tan * this.camera.aspect));
      return {
        pos: new THREE.Vector3(0, this.CY, d),
        tgt: new THREE.Vector3(0, this.CY, 0)
      };
    }

    _bindEvents() {
      new ResizeObserver(() => this.resize()).observe(this.host);

      let drag = null;
      this.host.addEventListener('pointerdown', ev => {
        if (this.navMode === 'unfold') return;
        drag = { x: ev.clientX, y: ev.clientY };
        this.host.setPointerCapture(ev.pointerId);
      });

      this.host.addEventListener('pointermove', ev => {
        if (!drag) return;
        const dx = ev.clientX - drag.x;
        const dy = ev.clientY - drag.y;
        drag.x = ev.clientX;
        drag.y = ev.clientY;

        if (this.navMode === 'orbit') {
          this.orbit.theta -= dx * 0.0075;
          this.orbit.phi = Math.max(0.12, Math.min(1.48, this.orbit.phi - dy * 0.0065));
        } else if (this.navMode === 'fp') {
          this.fp.yaw -= dx * 0.0045;
          this.fp.pitch = Math.max(-1.42, Math.min(1.42, this.fp.pitch - dy * 0.0045));
          this._emitCameraTelemetry();
        }
      });

      const endDrag = () => { drag = null; };
      this.host.addEventListener('pointerup', endDrag);
      this.host.addEventListener('pointercancel', endDrag);

      this.host.addEventListener('wheel', ev => {
        if (this.navMode === 'unfold') return;
        ev.preventDefault();
        if (this.navMode === 'orbit') {
          this.orbit.radius = Math.max(5.5, Math.min(34, this.orbit.radius + ev.deltaY * 0.012));
        } else if (this.navMode === 'fp') {
          this.fp.fov = Math.max(42, Math.min(105, this.fp.fov + ev.deltaY * 0.03));
          this.camera.fov = this.fp.fov;
          this.camera.updateProjectionMatrix();
        }
      }, { passive: false });

      window.addEventListener('keydown', ev => {
        const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        this.keys[ev.code] = true;
      });
      window.addEventListener('keyup', ev => {
        this.keys[ev.code] = false;
      });
    }

    _updateFirstPersonWalk(dt) {
      if (this.navMode !== 'fp') return;
      const speed = (this.keys.ShiftLeft || this.keys.ShiftRight) ? 5.2 : 2.8;
      let fwd = 0;
      let right = 0;
      let up = 0;
      if (this.keys.KeyW || this.keys.ArrowUp) fwd += 1;
      if (this.keys.KeyS || this.keys.ArrowDown) fwd -= 1;
      if (this.keys.KeyD || this.keys.ArrowRight) right += 1;
      if (this.keys.KeyA || this.keys.ArrowLeft) right -= 1;
      if (this.keys.KeyE) up += 1;
      if (this.keys.KeyQ) up -= 1;

      if (fwd !== 0 || right !== 0 || up !== 0) {
        const sinY = Math.sin(this.fp.yaw);
        const cosY = Math.cos(this.fp.yaw);
        // Forward vector in Three.js with yaw around Y (yaw=0 looks towards -Z Front Wall)
        const fx = -sinY;
        const fz = -cosY;
        const rx = cosY;
        const rz = -sinY;

        this.fp.pos.x = Math.max(-5.0, Math.min(5.0, this.fp.pos.x + (fx * fwd + rx * right) * speed * dt));
        this.fp.pos.z = Math.max(-2.75, Math.min(2.75, this.fp.pos.z + (fz * fwd + rz * right) * speed * dt));
        this.fp.pos.y = Math.max(0.55, Math.min(2.4, this.fp.pos.y + up * 1.8 * dt));
        this._emitCameraTelemetry();
      }
    }

    _emitCameraTelemetry() {
      const pos = (this.navMode === 'fp') ? this.fp.pos : null;
      const distSweet = pos ? Math.hypot(pos.x, pos.y - 1.5, pos.z) : 0;
      this.onCameraMove({
        navMode: this.navMode,
        pos: pos ? { x: pos.x, y: pos.y, z: pos.z } : null,
        yaw: this.fp.yaw,
        distFromSweetSpot: distSweet
      });
    }

    _tick(now) {
      this._rafId = requestAnimationFrame(ts => this._tick(ts));
      const dt = Math.min(0.05, (now - this._lastFrameTs) / 1000);
      this._lastFrameTs = now;

      this._updateFirstPersonWalk(dt);

      const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

      if (this.animating) {
        const raw = clamp((now - this.animStart) / 950, 0, 1);
        this.unfoldT = this.animFrom + (this.unfoldTarget - this.animFrom) * raw;
        if (raw >= 1) this.animating = false;
      }

      const qTmp = new THREE.Quaternion();
      this.surfaces.forEach((s, idx) => {
        const lt = ease(clamp((this.unfoldT - idx * 0.05) / 0.80, 0, 1));
        s.mesh.position.lerpVectors(s.pRoom, s.pCanvas, lt);
        qTmp.copy(s.qRoom).slerp(s.qCanvas, lt);
        s.mesh.quaternion.copy(qTmp);
        s.mesh.scale.lerpVectors(s.sRoom, s.sCanvas, lt);
      });

      // Compute active 3D camera pose
      const activePos = new THREE.Vector3();
      const activeLook = new THREE.Vector3();
      if (this.navMode === 'fp') {
        activePos.copy(this.fp.pos);
        const dir = new THREE.Vector3(
          -Math.sin(this.fp.yaw) * Math.cos(this.fp.pitch),
          Math.sin(this.fp.pitch),
          -Math.cos(this.fp.yaw) * Math.cos(this.fp.pitch)
        );
        activeLook.copy(activePos).add(dir);
      } else {
        activePos.set(
          this.orbit.target.x + this.orbit.radius * Math.sin(this.orbit.phi) * Math.sin(this.orbit.theta),
          this.orbit.target.y + this.orbit.radius * Math.cos(this.orbit.phi),
          this.orbit.target.z + this.orbit.radius * Math.sin(this.orbit.phi) * Math.cos(this.orbit.theta)
        );
        activeLook.copy(this.orbit.target);
      }

      const e = ease(this.unfoldT);
      if (e > 0.0001) {
        const cc = this._canvasCamPose();
        this.camera.fov = this.navMode === 'fp' ? (this.fp.fov * (1 - e) + 42 * e) : 42;
        this.camera.updateProjectionMatrix();
        const lerpPos = new THREE.Vector3().lerpVectors(activePos, cc.pos, e);
        const lerpTgt = new THREE.Vector3().lerpVectors(activeLook, cc.tgt, e);
        this.camera.position.copy(lerpPos);
        this.camera.lookAt(lerpTgt);
      } else {
        this.camera.position.copy(activePos);
        this.camera.lookAt(activeLook);
      }

      // Smart back-facing wall translucency ONLY in exterior Orbit mode
      const vTmp = new THREE.Vector3();
      this.surfaces.forEach(s => {
        let want = 1.0;
        if (this.navMode === 'orbit' && s.id !== 'floor') {
          vTmp.subVectors(this.camera.position, s.pRoom);
          if (vTmp.dot(s.normal) < 0) want = 0.08;
        }
        want = want + (1 - want) * e;
        s.opacity += (want - s.opacity) * 0.18;
        s.stdMat.opacity = s.opacity;
        s.stdMat.depthWrite = s.opacity > 0.97;
        s.eqMat.uniforms.uOpacity.value = s.opacity;
      });

      const leftSurf = this.getSurface('left');
      this.doorMesh.visible = this.overlays.door;
      this.doorMat.opacity = leftSurf.opacity * 0.88;

      const fade3D = 1 - clamp(this.unfoldT * 2.5, 0, 1);
      // Hide 1.7m silhouette when standing right at Sweet Spot in FP mode so you aren't inside the cylinder
      const standingOnCenter = (this.navMode === 'fp' && Math.hypot(this.fp.pos.x, this.fp.pos.z) < 0.45);
      this.personGroup.visible = this.overlays.person && fade3D > 0.02 && !standingOnCenter;
      this.personMat.opacity = 0.85 * fade3D;

      this.eyeMesh.visible = this.overlays.person && fade3D > 0.02 && !standingOnCenter;
      this.eyeMat.opacity = fade3D;

      this.ceilingLine.visible = this.overlays.ceiling && fade3D > 0.02;
      this.ceilingMat.opacity = 0.85 * fade3D;

      this.frustaLines.visible = this.overlays.cams && fade3D > 0.02;
      this.frustaMat.opacity = 0.72 * fade3D;

      this.renderer.render(this.scene, this.camera);
    }
  }

  global.ImmersiveLab = global.ImmersiveLab || {};
  global.ImmersiveLab.RoomEngine = RoomEngine;
})(window);
