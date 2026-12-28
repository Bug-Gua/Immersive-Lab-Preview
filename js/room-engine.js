/* ==========================================================================
   HKBU AVA121 · Three.js 3D Room & Unfolded 3840×5400 Spatial Engine
   Supports Aspect-Preserving Physical Wall Fit (Contain / Cover / Stretch)
   ========================================================================== */
(function (global) {
  'use strict';

  const SPECS = global.ImmersiveLab.SPECS;

  const SURFACE_VERT = [
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = uv;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');

  const SURFACE_FRAG = [
    'precision highp float;',
    'uniform sampler2D uMap;',
    'uniform float uOpacity;',
    'uniform vec4 uFitBox;',
    'uniform vec4 uAtlasSub;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec2 tc = (vUv - uFitBox.xy) / uFitBox.zw;',
    '  if (tc.x < 0.0 || tc.x > 1.0 || tc.y < 0.0 || tc.y > 1.0) {',
    '    gl_FragColor = vec4(0.025, 0.024, 0.022, uOpacity);',
    '    return;',
    '  }',
    '  vec2 sampleUv = uAtlasSub.xy + tc * uAtlasSub.zw;',
    '  vec4 texel = texture2D(uMap, sampleUv);',
    '  gl_FragColor = vec4(texel.rgb, texel.a * uOpacity);',
    '}'
  ].join('\n');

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
      this.host.appendChild(this.renderer.domElement);

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(42, 1.6, 0.08, 220);

      this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.U = SPECS.room.width / SPECS.atlas.width; // 10.5 / 3840 metres per atlas pixel
      this.CY = 2.2;

      // Navigation state: 'orbit' | 'fp' | 'unfold'
      this.navMode = 'orbit';
      this.orbit = { theta: 0.56, phi: 1.02, radius: 17.5, target: new THREE.Vector3(0, 1.3, 0) };
      this.fp = { pos: new THREE.Vector3(0, 1.5, 0), yaw: 0, pitch: 0, fov: 75 };
      this.keys = {};

      // Morph animation (0 = 3D room, 1 = unfolded 3840×5400 canvas)
      this.unfoldTarget = 0;
      this.unfoldT = 0;
      this.animStart = 0;
      this.animFrom = 0;
      this.animating = false;

      // Content mode & Media Fit Mode ('fit' = aspect-preserving contain, 'cover', 'stretch')
      this.contentMode = 'surfaces';
      this.mediaFitMode = 'fit';
      this.equirectTexture = null;
      this.equirectYaw = 0;
      this.liveAtlasCanvas = null;
      this.liveAtlasCtx = null;
      this.liveAtlasTex = null;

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

    /**
     * Compute normalized wall UV placement (u0, v0, fracW, fracH) and physical metre coverage
     * so any landscape or portrait video/image fits the physical wall without distortion.
     */
    computeFitBox(spec, mediaW, mediaH, mode) {
      const fitMode = mode || this.mediaFitMode || 'fit';
      const wallW = spec.physical[0];
      const wallH = spec.physical[1];
      const wallAspect = wallW / wallH;
      const mediaAspect = (mediaW > 0 && mediaH > 0) ? (mediaW / mediaH) : wallAspect;

      let fracW = 1.0;
      let fracH = 1.0;

      if (fitMode === 'fit') {
        if (mediaAspect <= wallAspect) {
          fracH = 1.0;
          fracW = mediaAspect / wallAspect;
        } else {
          fracW = 1.0;
          fracH = wallAspect / mediaAspect;
        }
      } else if (fitMode === 'cover') {
        if (mediaAspect <= wallAspect) {
          fracW = 1.0;
          fracH = wallAspect / mediaAspect;
        } else {
          fracH = 1.0;
          fracW = mediaAspect / wallAspect;
        }
      }

      const u0 = (1.0 - fracW) * 0.5;
      const v0 = (1.0 - fracH) * 0.5;
      return {
        u0: u0,
        v0: v0,
        fracW: fracW,
        fracH: fracH,
        activePhysW: Math.min(wallW, fracW * wallW),
        activePhysH: Math.min(wallH, fracH * wallH),
        exactMatch: Math.abs(mediaAspect - wallAspect) / wallAspect <= 0.03
      };
    }

    setMediaFitMode(mode) {
      this.mediaFitMode = mode || 'fit';
      this.surfaces.forEach(s => {
        this._syncSurfaceFitUniforms(s);
      });
    }

    _syncSurfaceFitUniforms(s) {
      if (s.sourceType === 'media') {
        const box = this.computeFitBox(s.spec, s.mediaW, s.mediaH, this.mediaFitMode);
        s.stdMat.uniforms.uFitBox.value.set(box.u0, box.v0, box.fracW, box.fracH);
        s.stdMat.uniforms.uAtlasSub.value.set(0, 0, 1, 1);
      } else if (s.sourceType === 'atlas' || s.sourceType === 'live-atlas') {
        const W = SPECS.atlas.width;
        const H = SPECS.atlas.height;
        const ox = s.spec.atlasOffset[0];
        const oy = s.spec.atlasOffset[1];
        const pw = s.spec.viewportPx[0];
        const ph = s.spec.viewportPx[1];
        let u0 = ox / W;
        let v0 = 1.0 - (oy + ph) / H;
        let uw = pw / W;
        let vh = ph / H;
        // Half-texel inset prevents bilinear seam bleeding between packed walls
        if (s.sourceType === 'live-atlas' && this.liveAtlasCanvas && this.liveAtlasCanvas.width > 4 && this.liveAtlasCanvas.height > 4) {
          const hu = 0.5 / this.liveAtlasCanvas.width;
          const hv = 0.5 / this.liveAtlasCanvas.height;
          u0 += hu;
          v0 += hv;
          uw = Math.max(0.001, uw - 2.0 * hu);
          vh = Math.max(0.001, vh - 2.0 * hv);
        }
        s.stdMat.uniforms.uFitBox.value.set(0, 0, 1, 1);
        s.stdMat.uniforms.uAtlasSub.value.set(u0, v0, uw, vh);
      } else {
        s.stdMat.uniforms.uFitBox.value.set(0, 0, 1, 1);
        s.stdMat.uniforms.uAtlasSub.value.set(0, 0, 1, 1);
      }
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

        const calCanvas = document.createElement('canvas');
        const liveCanvas = document.createElement('canvas');
        liveCanvas.width = spec.viewportPx[0];
        liveCanvas.height = spec.viewportPx[1];

        const stdMat = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uOpacity: { value: 1.0 },
            uFitBox: { value: new THREE.Vector4(0, 0, 1, 1) },
            uAtlasSub: { value: new THREE.Vector4(0, 0, 1, 1) }
          },
          vertexShader: SURFACE_VERT,
          fragmentShader: SURFACE_FRAG,
          side: THREE.DoubleSide,
          transparent: true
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
          mediaW: 0,
          mediaH: 0,
          sourceType: 'calibration', // 'calibration' | 'media' | 'live' | 'atlas'
          gridLines: null
        };

        this._drawCalibrationCanvas(surf);
        surf.calTex = new THREE.CanvasTexture(calCanvas);
        surf.calTex.anisotropy = this.maxAniso;
        stdMat.uniforms.uMap.value = surf.calTex;

        this.surfaces.push(surf);
      });
    }

    _drawCalibrationCanvas(surf) {
      const spec = surf.spec;
      const scale = 0.5;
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

      g.strokeStyle = '#1b1a18';
      g.lineWidth = 5;
      g.strokeRect(2.5, 2.5, cw - 5, ch - 5);

      const cx = cw / 2;
      const cy = ch / 2;
      const physRadiusM = Math.min(spec.physical[0], spec.physical[1]) * 0.30;
      const rxPx = (physRadiusM / spec.physical[0]) * cw;
      const ryPx = (physRadiusM / spec.physical[1]) * ch;

      if (spec.needs3to1Fix) {
        g.save();
        g.setLineDash([10, 8]);
        g.strokeStyle = 'rgba(185, 45, 32, 0.65)';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(cx, cy, ryPx, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      g.strokeStyle = '#1b1a18';
      g.lineWidth = 4;
      g.beginPath();
      g.ellipse(cx, cy, rxPx, ryPx, 0, 0, Math.PI * 2);
      g.stroke();

      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx - rxPx * 1.15, cy); g.lineTo(cx + rxPx * 1.15, cy);
      g.moveTo(cx, cy - ryPx * 1.15); g.lineTo(cx, cy + ryPx * 1.15);
      g.stroke();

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
        g.fillText('Full-wall flat ratio: ' + spec.authoredPx[0] + ' × ' + spec.authoredPx[1] + ' (3:1)', 26, ch - 22 - lineGap * 2);
      }
      g.fillStyle = '#1b1a18';
      g.fillText('Physical: ' + spec.physical[0] + ' × ' + spec.physical[1] + ' m', 26, ch - 22 - lineGap);
      g.fillText('Viewport: ' + spec.viewportPx[0] + ' × ' + spec.viewportPx[1] + ' px', 26, ch - 22);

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

    setSurfaceTexture(surfaceId, texture, mediaEl, sourceType, mediaW, mediaH) {
      const s = this.getSurface(surfaceId);
      if (!s) return;
      if (s.customTex && s.customTex !== texture) {
        s.customTex.dispose();
      }
      texture.anisotropy = this.maxAniso;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      s.customTex = texture;
      s.mediaEl = mediaEl || null;
      s.mediaW = mediaW || (mediaEl && (mediaEl.videoWidth || mediaEl.naturalWidth)) || 0;
      s.mediaH = mediaH || (mediaEl && (mediaEl.videoHeight || mediaEl.naturalHeight)) || 0;
      s.sourceType = sourceType || 'media';
      s.stdMat.uniforms.uMap.value = texture;
      this._syncSurfaceFitUniforms(s);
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
      s.mediaW = 0;
      s.mediaH = 0;
      s.sourceType = 'calibration';
      this._drawCalibrationCanvas(s);
      s.stdMat.uniforms.uMap.value = s.calTex;
      this._syncSurfaceFitUniforms(s);
    }

    resetAllToCalibration() {
      this.setContentMode('surfaces');
      this.surfaces.forEach(s => this.resetSurfaceToCalibration(s.id));
    }

    blitLiveTile(surfaceIndex, bitmap, tileIndex, cols, rows) {
      // surfaceIndex === 5: Single-pass GPU-packed 5-in-1 live atlas from TD `stream_pack`
      if (surfaceIndex === 5) {
        const aw = bitmap.width;
        const ah = bitmap.height;
        let resized = false;
        if (!this.liveAtlasCanvas) {
          this.liveAtlasCanvas = document.createElement('canvas');
          this.liveAtlasCtx = this.liveAtlasCanvas.getContext('2d');
        }
        if (this.liveAtlasCanvas.width !== aw || this.liveAtlasCanvas.height !== ah) {
          this.liveAtlasCanvas.width = aw;
          this.liveAtlasCanvas.height = ah;
          resized = true;
          if (this.liveAtlasTex) {
            this.liveAtlasTex.dispose();
            this.liveAtlasTex = null;
          }
        }
        this.liveAtlasCtx.drawImage(bitmap, 0, 0, aw, ah);
        if (!this.liveAtlasTex) {
          this.liveAtlasTex = new THREE.CanvasTexture(this.liveAtlasCanvas);
          this.liveAtlasTex.anisotropy = this.maxAniso;
          this.liveAtlasTex.minFilter = THREE.LinearFilter;
          this.liveAtlasTex.magFilter = THREE.LinearFilter;
          this.liveAtlasTex.wrapS = THREE.ClampToEdgeWrapping;
          this.liveAtlasTex.wrapT = THREE.ClampToEdgeWrapping;
        } else {
          this.liveAtlasTex.needsUpdate = true;
        }
        this.surfaces.forEach(surf => {
          if (resized || surf.sourceType !== 'live-atlas' || surf.stdMat.uniforms.uMap.value !== this.liveAtlasTex) {
            surf.sourceType = 'live-atlas';
            surf.stdMat.uniforms.uMap.value = this.liveAtlasTex;
            this._syncSurfaceFitUniforms(surf);
          }
        });
        if (this.contentMode !== 'surfaces') {
          this.setContentMode('surfaces');
        }
        return;
      }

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
        s.liveTex.anisotropy = this.maxAniso;
        s.liveTex.minFilter = THREE.LinearFilter;
        s.liveTex.magFilter = THREE.LinearFilter;
      } else {
        s.liveTex.needsUpdate = true;
      }

      if (s.sourceType !== 'live' || s.stdMat.uniforms.uMap.value !== s.liveTex) {
        s.sourceType = 'live';
        s.stdMat.uniforms.uMap.value = s.liveTex;
        this._syncSurfaceFitUniforms(s);
      }
      if (this.contentMode !== 'surfaces') {
        this.setContentMode('surfaces');
      }
    }

    setMasterAtlasSource(baseTexture, mediaEl) {
      this.setContentMode('surfaces');
      baseTexture.anisotropy = this.maxAniso;
      baseTexture.wrapS = THREE.ClampToEdgeWrapping;
      baseTexture.wrapT = THREE.ClampToEdgeWrapping;

      this.surfaces.forEach(s => {
        if (s.customTex && s.customTex !== baseTexture) {
          s.customTex.dispose();
        }
        s.customTex = baseTexture;
        s.mediaEl = mediaEl || null;
        s.sourceType = 'atlas';
        s.stdMat.uniforms.uMap.value = baseTexture;
        this._syncSurfaceFitUniforms(s);
      });
    }

    setEquirectSource(texture, mediaEl) {
      if (this.equirectTexture && this.equirectTexture !== texture) {
        this.equirectTexture.dispose();
      }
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

        const rt = new THREE.WebGLRenderTarget(W, H);
        this.renderer.setRenderTarget(rt);
        this.renderer.render(this.scene, ortho);
        const pixels = new Uint8Array(W * H * 4);
        this.renderer.readRenderTargetPixels(rt, 0, 0, W, H, pixels);
        this.renderer.setRenderTarget(null);
        rt.dispose();

        const imgData = ctx.createImageData(W, H);
        const rowBytes = W * 4;
        for (let y = 0; y < H; y++) {
          const srcOff = (H - 1 - y) * rowBytes;
          const dstOff = y * rowBytes;
          imgData.data.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
        }
        ctx.putImageData(imgData, 0, 0);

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
        this.surfaces.forEach(s => {
          const ox = s.spec.atlasOffset[0];
          const oy = s.spec.atlasOffset[1];
          const pw = s.spec.viewportPx[0];
          const ph = s.spec.viewportPx[1];

          if ((s.sourceType === 'atlas' && s.mediaEl) || (s.sourceType === 'live-atlas' && this.liveAtlasCanvas)) {
            const srcEl = (s.sourceType === 'live-atlas') ? this.liveAtlasCanvas : s.mediaEl;
            const srcW = srcEl.videoWidth || srcEl.naturalWidth || srcEl.width || W;
            const srcH = srcEl.videoHeight || srcEl.naturalHeight || srcEl.height || H;
            ctx.drawImage(
              srcEl,
              (ox / W) * srcW, (oy / H) * srcH, (pw / W) * srcW, (ph / H) * srcH,
              ox, oy, pw, ph
            );
          } else if (s.sourceType === 'live') {
            ctx.drawImage(s.liveCanvas, ox, oy, pw, ph);
          } else if (s.sourceType === 'media' && s.mediaEl) {
            const mw = s.mediaW || s.mediaEl.videoWidth || s.mediaEl.naturalWidth || pw;
            const mh = s.mediaH || s.mediaEl.videoHeight || s.mediaEl.naturalHeight || ph;
            const box = this.computeFitBox(s.spec, mw, mh, this.mediaFitMode);
            ctx.save();
            ctx.beginPath();
            ctx.rect(ox, oy, pw, ph);
            ctx.clip();
            ctx.drawImage(
              s.mediaEl,
              ox + box.u0 * pw,
              oy + box.v0 * ph,
              box.fracW * pw,
              box.fracH * ph
            );
            ctx.restore();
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

      const vTmp = new THREE.Vector3();
      this.surfaces.forEach(s => {
        let want = 1.0;
        if (this.navMode === 'orbit' && s.id !== 'floor') {
          vTmp.subVectors(this.camera.position, s.pRoom);
          if (vTmp.dot(s.normal) < 0) want = 0.08;
        }
        want = want + (1 - want) * e;
        s.opacity += (want - s.opacity) * 0.18;
        s.stdMat.uniforms.uOpacity.value = s.opacity;
        s.stdMat.depthWrite = s.opacity > 0.97;
        s.eqMat.uniforms.uOpacity.value = s.opacity;
      });

      const leftSurf = this.getSurface('left');
      this.doorMesh.visible = this.overlays.door;
      this.doorMat.opacity = leftSurf.opacity * 0.88;

      const fade3D = 1 - clamp(this.unfoldT * 2.5, 0, 1);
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
