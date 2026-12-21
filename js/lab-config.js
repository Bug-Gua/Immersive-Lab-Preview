/* ==========================================================================
   HKBU AVA121 · Immersive Lab Official Specifications & i18n Config
   ========================================================================== */
(function (global) {
  'use strict';

  const LAB_SPECS = {
    name: 'HKBU AVA121 Immersive Lab',
    room: {
      width: 10.5,   // X: -5.25m (Left) to +5.25m (Right)
      depth: 6.0,    // Z: -3.0m (Front) to +3.0m (Back)
      height: 3.5,   // Y: 0.0m (Floor) to 3.5m (Top of walls, open ceiling)
      sweetSpot: { x: 0, y: 1.5, z: 0 },
      door: { wall: 'left', x: -5.25, y: 1.05, z: 0, width: 0.9, height: 2.1 }
    },
    atlas: {
      width: 3840,
      height: 5400
    },
    mediaLimits: {
      maxVideoMB: 500,        // Single surface/master video file cap (500 MB)
      maxImageMB: 50,         // Single static image file cap (50 MB)
      maxTotalVideoMB: 1800,  // Combined 5-wall active video memory budget (1.8 GB)
      maxDurationSec: 600     // Max playable video duration (10 minutes = 600s)
    },
    // Order matches binary protocol surface_id (0..4) and top-to-bottom 3840x5400 layout
    surfaces: [
      {
        id: 'floor',
        index: 0,
        labelZh: '地面 Floor',
        labelEn: 'Floor',
        shortName: 'FLOOR',
        physical: [10.5, 6.0],
        viewportPx: [3840, 2160],
        authoredPx: [3840, 2160],
        halfPx: [1920, 1080],
        atlasOffset: [0, 0],
        pos: [0, 0.002, 0],
        rot: [-Math.PI / 2, 0, 0],
        colorVar: '--s-floor',
        fallbackHex: '#d9d5cc',
        needs3to1Fix: false
      },
      {
        id: 'front',
        index: 1,
        labelZh: '前墙 Front',
        labelEn: 'Front Wall',
        shortName: 'FRONT',
        physical: [10.5, 3.5],
        viewportPx: [3840, 1080],
        authoredPx: [3840, 1280], // 3:1 physical aspect ratio to keep circles round!
        halfPx: [1920, 640],
        atlasOffset: [0, 2160],
        pos: [0, 1.75, -3.0],
        rot: [0, 0, 0],
        colorVar: '--s-front',
        fallbackHex: '#ebd6be',
        needs3to1Fix: true
      },
      {
        id: 'back',
        index: 2,
        labelZh: '后墙 Back',
        labelEn: 'Back Wall',
        shortName: 'BACK',
        physical: [10.5, 3.5],
        viewportPx: [3840, 1080],
        authoredPx: [3840, 1280], // 3:1 physical aspect ratio
        halfPx: [1920, 640],
        atlasOffset: [0, 3240],
        pos: [0, 1.75, 3.0],
        rot: [0, Math.PI, 0],
        colorVar: '--s-back',
        fallbackHex: '#cfe0d2',
        needs3to1Fix: true
      },
      {
        id: 'left',
        index: 3,
        labelZh: '左墙 Left (含门)',
        labelEn: 'Left Wall (Door)',
        shortName: 'LEFT',
        physical: [6.0, 3.5],
        viewportPx: [1920, 1080],
        authoredPx: [1920, 1080],
        halfPx: [960, 540],
        atlasOffset: [0, 4320],
        pos: [-5.25, 1.75, 0],
        rot: [0, Math.PI / 2, 0],
        colorVar: '--s-left',
        fallbackHex: '#d8d3e6',
        needs3to1Fix: false
      },
      {
        id: 'right',
        index: 4,
        labelZh: '右墙 Right',
        labelEn: 'Right Wall',
        shortName: 'RIGHT',
        physical: [6.0, 3.5],
        viewportPx: [1920, 1080],
        authoredPx: [1920, 1080],
        halfPx: [960, 540],
        atlasOffset: [1920, 4320],
        pos: [5.25, 1.75, 0],
        rot: [0, -Math.PI / 2, 0],
        colorVar: '--s-right',
        fallbackHex: '#c9dae4',
        needs3to1Fix: false
      }
    ],
    cameraPresets: {
      orbit: {
        id: 'orbit',
        mode: 'orbit',
        theta: 0.56,
        phi: 1.02,
        target: [0, 1.3, 0],
        captionZh: '<strong>外部鸟瞰漫游视角。</strong>拖拽旋转房间（10.5 × 6 × 3.5 m）。背向镜头的墙面会自动半透明，方便同时观察五面投影衔接。',
        captionEn: '<strong>Exterior Orbit View.</strong> Drag to orbit the 10.5 × 6 × 3.5 m room. Facing-away walls turn translucent so you can inspect all 5 surfaces at once.'
      },
      sweet: {
        id: 'sweet',
        mode: 'fp',
        pos: [0, 1.5, 0],
        yaw: 0,
        pitch: 0,
        fov: 75,
        captionZh: '<strong>最佳甜点位 Sweet Spot (0, 1.5, 0)。</strong>lab-3d 五台虚拟相机的共同视点：站在此处时跨越墙角的 3D 透视线条完全笔直对齐。按住拖拽环顾四周，WASD 自由走动。',
        captionEn: '<strong>The Sweet Spot (0, 1.5, 0).</strong> The exact eye point lab-3d renders from: 3D lines crossing corners align seamlessly here. Drag to look around, WASD to walk.'
      },
      door: {
        id: 'door',
        mode: 'fp',
        pos: [-4.55, 1.5, 0],
        yaw: -1.18,
        pitch: -0.04,
        fov: 78,
        captionZh: '<strong>左墙入口进门视角 (-4.55, 1.5, 0)。</strong>每位观众推门进入实验室前 3 秒看到的第一眼视角！距离中心约 4.6 m，用来检验非中心视角的构图与 3D 视差偏移。',
        captionEn: '<strong>By the Entrance Door (-4.55, 1.5, 0).</strong> Where every visitor enters and gets their first 3-second impression (~4.6 m off-centre). Check off-axis 3D distortion from here.'
      },
      corner: {
        id: 'corner',
        mode: 'fp',
        pos: [3.4, 1.5, 1.8],
        yaw: 0.52,
        pitch: -0.05,
        fov: 78,
        captionZh: '<strong>侧后方观众站位 (3.4, 1.5, 1.8)。</strong>多人小组展演时观众常站的偏角位置。贴在墙面上的 2D 画面在任何位置都不变形，悬浮 3D 物体在此会产生视差。',
        captionEn: '<strong>Off-Centre Audience Spot (3.4, 1.5, 1.8).</strong> Typical group viewing position. Wall-hugging visuals stay accurate everywhere; floating 3D objects shift off-axis.'
      },
      unfold: {
        id: 'unfold',
        mode: 'unfold',
        captionZh: '<strong>3840 × 5400 展开总画布 (One Big Picture)。</strong>实验室投影系统实际接收的单张竖长画面：顶部 Floor，随后 Front、Back，底部 Left 与 Right 并排。可一键导出完整 4K PNG。',
        captionEn: '<strong>Unfolded 3840 × 5400 Master Canvas.</strong> The exact tall image sent to the AVA121 projection system: Floor on top, Front, Back, and Left/Right side-by-side.'
      }
    }
  };

  const I18N = {
    zh: {
      appTitle: 'Immersive Lab 4K Preview',
      tabMedia: '1 · 4K 素材直读 (5面)',
      tabTdLive: '2 · TouchDesigner 实时连接',
      tabAtlas360: '3 · 整图 / 360° 全景',
      statusIdle: '本地 4K 校准就绪',
      statusLive: 'TD 实时推流已连接',
      statusConnecting: '正在连接 TD…',
      btnSetupGuide: 'TD 脚本配置指南',
      btnExportAtlas: '导出 3840×5400 合成图',
      secSurfaces: '五面独立高分素材 (突破 TD 1280 限制)',
      hintSurfaces: '无论视频/图片是横屏或竖屏、任意分辨率，默认均保持原比例最大化 Fit 适应每面物理墙壁而不拉伸变形。',
      batchTitle: '拖入多个视频 / 图片或点击批量选择',
      batchSub: '单视频 ≤500MB / ≤10分钟 · 文件名含 floor/front/back/left/right 自动归位',
      btnResetDemo: '恢复校准测试图',
      secTdLive: 'TouchDesigner 实时桥接 (Non-Commercial 兼容)',
      hintTdLive: '配合仓库中的 td/immersive_lab_toolkit.py，无需付费授权即可分路抓取 5 个 1280p 画面，或对 lab-3d 开启 16 分块原生 3840×5400 超分渲染。',
      btnConnect: '连接 TD',
      btnDisconnect: '断开',
      btnSuperResSnap: '抓取 3840×5400 4K 超分帧 (lab-3d)',
      secAtlas360: '整张 3840×5400 合成图 或 360° 全景图/视频',
      hintAtlas360: '支持导入实验室标准 3840×5400 竖幅合成图/视频，或导入 2:1 等距柱状 360° 全景影像模拟球面投射到五面墙的效果。',
      dropAtlasTitle: '导入 3840×5400 竖幅总画布 (图片/视频)',
      drop360Title: '导入 360° 全景影像 (Equirectangular 2:1)',
      secOverlays: '空间辅助与实验室实地检查',
      ovDoor: '左墙门洞 (0.9×2.1m)',
      ovPerson: '1.7m 观众比例',
      ovCams: '甜点位五相机视锥',
      ovGrid: '跨墙角对齐网格',
      ovCeiling: '3.5m 无天花边界',
      camOrbit: '3D 外部鸟瞰',
      camSweet: '甜点位 (中心)',
      camDoor: '进门第一眼',
      camCorner: '侧边观众位',
      camUnfold: '展开 3840×5400',
      pickFile: '选择文件',
      demoPattern: '内置校准图',
      fitLabel: '画面适配:',
      fitContain: '等比适应 Fit',
      fitCover: '等比裁切 Cover',
      fitStretch: '拉伸铺满 Stretch',
      fitFullOk: '✓ 等比完美铺满墙面 ({size}m)',
      fitPreserved: '✓ 已保持原比例 Fit ({size}m，其余留黑)',
      fitCropped: '✓ 已保持原比例铺满墙面 (超出部分裁切)',
      warn1080Stretch: '当前为拉伸模式且比例 3.56:1 (如 3840×1080)：上墙会被纵向拉长约 18.5%！建议切换为「等比适应 Fit」或制作 3:1 素材。',
      warnOtherRatio: '当前为拉伸模式，素材比例与墙面物理比例 ({target}) 不一致，画面将变形。',
      ratioOk3to1: '✓ 3:1 物理防拉伸比例正确',
      ratioOk: '✓ 比例匹配',
      errVideoSize: '✕ 视频过大 ({size}MB)：单个视频上限 {max}MB，请压缩为 H.264 MP4 以保障五面流畅同播。',
      errImageSize: '✕ 图片过大 ({size}MB)：单张图片上限 {max}MB。',
      errTotalVideoSize: '✕ 五面视频总大小将达 {size}MB（上限 {max}MB），请适当降低视频码率以免显存卡顿。',
      errVideoDuration: '✕ 视频时长 ({dur}s) 超出上限 {max}s (10分钟)，请裁剪片段后再上传。',
      errMediaDecode: '✕ 无法解码该媒体文件 ({name})，请转换为标准 H.264 MP4 / WebM 或 PNG / JPG。'
    },
    en: {
      appTitle: 'Immersive Lab 4K Preview',
      tabMedia: '1 · 4K Surfaces (5 Files)',
      tabTdLive: '2 · TouchDesigner Live',
      tabAtlas360: '3 · Full Atlas / 360°',
      statusIdle: '4K Calibration Ready',
      statusLive: 'TD Live Connected',
      statusConnecting: 'Connecting TD…',
      btnSetupGuide: 'TD Script Guide',
      btnExportAtlas: 'Export 3840×5400 PNG',
      secSurfaces: '5 High-Res Surface Slots (Bypasses TD 1280 Cap)',
      hintSurfaces: 'Landscape or portrait videos/images of any resolution automatically Fit each physical wall while preserving their original aspect ratio.',
      batchTitle: 'Drop 5 videos/images here or click to browse',
      batchSub: 'Video ≤500MB / ≤10min · floor/front/back/left/right auto-assign',
      btnResetDemo: 'Reset Test Pattern',
      secTdLive: 'TouchDesigner Live Bridge (Non-Commercial Ready)',
      hintTdLive: 'Use td/immersive_lab_toolkit.py inside free TD to stream all 5 surfaces at 1280p each, or trigger 16-tile native 3840×5400 Super-Res rendering for lab-3d.',
      btnConnect: 'Connect TD',
      btnDisconnect: 'Disconnect',
      btnSuperResSnap: 'Capture True 4K 3840×5400 Snapshot (lab-3d)',
      secAtlas360: '3840×5400 Master Atlas or 360° Equirectangular',
      hintAtlas360: 'Load a pre-stitched 3840×5400 canvas image/video, or load a 2:1 360° equirectangular photo/video projected from the Sweet Spot onto all 5 walls.',
      dropAtlasTitle: 'Load 3840×5400 Master Canvas (Image / Video)',
      drop360Title: 'Load 360° Equirectangular Media (2:1)',
      secOverlays: 'Spatial Diagnostics & Room Guides',
      ovDoor: 'Left-Wall Door',
      ovPerson: '1.7m Visitor',
      ovCams: '5 Sweet-Spot Frusta',
      ovGrid: 'Corner Alignment Grid',
      ovCeiling: '3.5m Open Ceiling',
      camOrbit: '3D Orbit',
      camSweet: 'Sweet Spot',
      camDoor: 'By the Door',
      camCorner: 'Side Audience',
      camUnfold: 'Unfold 3840×5400',
      pickFile: 'Choose',
      demoPattern: 'Calibration Pattern',
      fitLabel: 'Fit Mode:',
      fitContain: 'Fit (Ratio)',
      fitCover: 'Cover (Crop)',
      fitStretch: 'Stretch',
      fitFullOk: '✓ Fits 100% of wall ({size}m)',
      fitPreserved: '✓ Ratio preserved ({size}m active, letterboxed)',
      fitCropped: '✓ Ratio preserved (fills wall, edges cropped)',
      warn1080Stretch: 'Stretch mode with 3.56:1 (3840×1080): stretches ~18.5% tall! Use Fit mode or author at 3:1 (3840×1280).',
      warnOtherRatio: 'Stretch mode: aspect ratio differs from physical surface ({target}).',
      ratioOk3to1: '✓ 3:1 unstretched ratio OK',
      ratioOk: '✓ Aspect ratio OK',
      errVideoSize: '✕ Video too large ({size}MB): max {max}MB per video. Compress to H.264 MP4 for smooth 5-wall playback.',
      errImageSize: '✕ Image too large ({size}MB): max {max}MB per image.',
      errTotalVideoSize: '✕ Combined 5-wall videos would reach {size}MB (max {max}MB). Lower bitrate to avoid GPU memory drops.',
      errVideoDuration: '✕ Video duration ({dur}s) exceeds {max}s (10 min) limit. Please trim the clip first.',
      errMediaDecode: '✕ Could not decode "{name}". Convert to standard H.264 MP4 / WebM or PNG / JPG.'
    }
  };

  global.ImmersiveLab = global.ImmersiveLab || {};
  global.ImmersiveLab.SPECS = LAB_SPECS;
  global.ImmersiveLab.I18N = I18N;
})(window);
