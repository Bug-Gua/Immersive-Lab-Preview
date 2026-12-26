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
      maxVideoMB: 600,          // Single surface video file cap in 5-Surface mode (600 MB)
      maxAtlas360VideoMB: 3072, // Single video file cap in Full Atlas / 360° mode (3 GB = 3072 MiB)
      maxImageMB: 50,           // Single static image file cap (50 MB)
      maxTotalVideoMB: 3000,    // Combined 5-wall active video budget (5 × 600 MB = 3.0 GB)
      maxDurationSec: 900       // Max playable video duration (15 minutes = 900s)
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
        labelZh: '前牆 Front',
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
        labelZh: '後牆 Back',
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
        labelZh: '左牆 Left (含門)',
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
        labelZh: '右牆 Right',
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
        captionZh: '<strong>外部鳥瞰漫遊視角。</strong>拖曳旋轉房間（10.5 × 6 × 3.5 m）。背向鏡頭的牆面會自動半透明，方便同時觀察五面投影銜接。',
        captionEn: '<strong>Exterior Orbit View.</strong> Drag to orbit the 10.5 × 6 × 3.5 m room. Facing-away walls turn translucent so you can inspect all 5 surfaces at once.'
      },
      sweet: {
        id: 'sweet',
        mode: 'fp',
        pos: [0, 1.5, 0],
        yaw: 0,
        pitch: 0,
        fov: 75,
        captionZh: '<strong>最佳甜點位 Sweet Spot (0, 1.5, 0)。</strong>lab-3d 五部虛擬相機的共同視點：站在此處時跨越牆角的 3D 透視線條完全筆直對齊。按住拖曳環顧四周，WASD 自由走動。',
        captionEn: '<strong>The Sweet Spot (0, 1.5, 0).</strong> The exact eye point lab-3d renders from: 3D lines crossing corners align seamlessly here. Drag to look around, WASD to walk.'
      },
      door: {
        id: 'door',
        mode: 'fp',
        pos: [-4.55, 1.5, 0],
        yaw: -Math.PI / 2,
        pitch: Math.atan2(1.75 - 1.5, 5.25 - (-4.55)),
        fov: 78,
        captionZh: '<strong>左牆入口處視角 (-4.55, 1.5, 0)。</strong>觀眾從左牆門洞步入實驗室、正對右牆中心的第一視角（距中心約 4.6 m），用來檢驗入口直視構圖與非中心 3D 視差偏移。',
        captionEn: '<strong>Entrance View (-4.55, 1.5, 0).</strong> Visitor viewpoint stepping in through the left-wall door facing the centre of the Right Wall (~4.6 m off-centre). Check entry composition and off-axis 3D distortion here.'
      },
      corner: {
        id: 'corner',
        mode: 'fp',
        pos: [3.4, 1.5, 1.8],
        yaw: 0.52,
        pitch: -0.05,
        fov: 78,
        captionZh: '<strong>側後方觀眾站位 (3.4, 1.5, 1.8)。</strong>多人小組展演時觀眾常站的偏角位置。貼在牆面上的 2D 畫面在任何位置都不變形，懸浮 3D 物體在此會產生視差。',
        captionEn: '<strong>Off-Centre Audience Spot (3.4, 1.5, 1.8).</strong> Typical group viewing position. Wall-hugging visuals stay accurate everywhere; floating 3D objects shift off-axis.'
      },
      unfold: {
        id: 'unfold',
        mode: 'unfold',
        captionZh: '<strong>3840 × 5400 展開總畫布 (One Big Picture)。</strong>實驗室投影系統實際接收的單張直幅畫面：頂部 Floor，隨後 Front、Back，底部 Left 與 Right 並排。可一鍵匯出完整 4K PNG。',
        captionEn: '<strong>Unfolded 3840 × 5400 Master Canvas.</strong> The exact tall image sent to the AVA121 projection system: Floor on top, Front, Back, and Left/Right side-by-side.'
      }
    }
  };

  const I18N = {
    zh: {
      appTitle: 'Immersive Lab 4K Preview',
      tabMedia: '1 · 5面獨立控制',
      tabTdLive: '2 · TouchDesigner 實時連接',
      tabAtlas360: '3 · 整圖 / 360° 全景',
      statusIdle: '本地 4K 校準就緒',
      statusLive: 'TD 實時串流已連接',
      statusConnecting: '正在連接 TD…',
      btnSetupGuide: 'TD 腳本設定指南',
      btnExportAtlas: '匯出 3840×5400 合成圖',
      secSurfaces: '五面獨立高解像素材 (突破 TD 1280 限制)',
      hintSurfaces: '無論影片/圖片是橫向或直向、任何解像度，預設均保持原比例最大化 Fit 適應每面實體牆壁而不拉伸變形。',
      batchTitle: '拖入多個影片 / 圖片或點擊批量選擇',
      batchSub: '單一影片 ≤600MB / ≤15分鐘 · 檔名含 floor/front/back/left/right 自動歸位',
      btnResetDemo: '恢復校準測試圖',
      secTdLive: 'TouchDesigner 實時橋接 (Non-Commercial 兼容)',
      hintTdLive: '配合儲存庫中的 td/immersive_lab_toolkit.py，無需付費授權即可分路擷取 5 個 1280p 畫面，或對 lab-3d 開啟 16 分塊原生 3840×5400 超分渲染。',
      btnConnect: '連接 TD',
      btnDisconnect: '斷開',
      btnSuperResSnap: '擷取 3840×5400 4K 超分幀 (lab-3d)',
      superResLockedTitle: '✓ 已鎖定 16 分塊原生 3840×5400 4K 超分畫面',
      superResLockedDesc: '實時串流已暫停，以便在 3D 房間檢查 4K 細節或匯出合成圖。',
      btnResumeLive: '恢復實時串流',
      secAtlas360: '整張 3840×5400 合成圖 或 360° 全景圖/影片',
      hintAtlas360: '支援匯入實驗室標準 3840×5400 直幅合成圖/影片，或匯入 2:1 等距柱狀 360° 全景影像模擬球面投射到五面牆的效果（單一影片 ≤3GB / ≤15分鐘）。',
      dropAtlasTitle: '匯入 3840×5400 直幅總畫布 (圖片/影片)',
      drop360Title: '匯入 360° 全景影像 (Equirectangular 2:1)',
      secOverlays: '空間輔助與實驗室實地檢查',
      ovDoor: '左牆門洞 (0.9×2.1m)',
      ovPerson: '1.7m 觀眾比例',
      ovCams: '甜點位五相機視錐',
      ovGrid: '跨牆角對齊網格',
      ovCeiling: '3.5m 無天花邊界',
      camOrbit: '3D 外部鳥瞰',
      camSweet: '甜點位 (中心)',
      camDoor: '入口處',
      camCorner: '側邊觀眾位',
      camUnfold: '展開 3840×5400',
      radarTitle: 'TOP PLAN (點擊站位)',
      guideModalTitle: 'TouchDesigner Non-Commercial 一鍵設定指南',
      guideModalIntro: '本工具包附帶單一檔案腳本 <code>td/immersive_lab_toolkit.py</code>，同時兼容 <code>lab-2d.toe</code> 與 <code>lab-3d.toe</code>，無需安裝任何第三方套件：',
      guideStep1: '<strong>放入項目資料夾：</strong>將 <code>immersive_lab_toolkit.py</code>（可選連同本網頁資料夾）放到你的 <code>.toe</code> 同級或任意路徑。',
      guideStep2: '<strong>在 TouchDesigner 中一鍵運行：</strong>開啟 <code>lab-2d.toe</code> 或 <code>lab-3d.toe</code>，按 <code>Alt + T</code>（macOS 為 <code>Opt + T</code>）開啟 Textport，貼上下方指令並按 Enter（把路徑換成你的實際路徑）：',
      guideStep3: '<strong>它會自動為你完成三件事：</strong><br>① <strong>修復免費版合成裁切 Bug（雙授權自適應）：</strong>在你的免費版電腦上 <code>out1</code> 五面完整等比對齊且無報錯；把<strong>同一個 <code>.toe</code> 檔案</strong>帶到 AVA121 實驗室電腦（教育版/商業版授權）開啟時，自動零修改切換回原生 <code>3840 × 5400</code> 全尺寸投影輸出！<br>② <strong>五面分路高清直傳 Web 3D 預覽器：</strong>繞過 <code>out1</code> 壓縮，直接以每個面滿 <code>1280</code> 闊度的清晰度透過內置 <code>Web Server DAT</code> (端口 <code>9980</code>) 實時推送到本網頁。<br>③ <strong>lab-3d 16 分塊原生 3840×5400 超分引擎：</strong>在 <code>lab-3d.toe</code> 中自動建立 16 部離軸非對稱視錐相機（每塊 <code>≤ 1280×1080</code>，100% 符合免費版限制），點擊網頁上的「擷取 3840×5400 4K 超分幀」即可在免費版 TD 中渲染出像素級無損的 2073 萬像素真 4K 房間畫面！',
      pickFile: '選擇檔案',
      demoPattern: '內置校準圖',
      tipUnmuteAudio: '開啟聲音',
      tipMuteAudio: '靜音',
      fitLabel: '畫面適配:',
      fitContain: '等比適應 Fit',
      fitCover: '等比裁切 Cover',
      fitStretch: '拉伸鋪滿 Stretch',
      fitFullOk: '✓ 等比完美鋪滿牆面 ({size}m)',
      fitPreserved: '✓ 已保持原比例 Fit ({size}m，其餘留黑)',
      fitCropped: '✓ 已保持原比例鋪滿牆面 (超出部分裁切)',
      warn1080Stretch: '當前為拉伸模式且比例 3.56:1 (如 3840×1080)：上牆會被縱向拉長約 18.5%！建議切換為「等比適應 Fit」或製作 3:1 素材。',
      warnOtherRatio: '當前為拉伸模式，素材比例與牆面物理比例 ({target}) 不一致，畫面將變形。',
      ratioOk3to1: '✓ 3:1 物理防拉伸比例正確',
      ratioOk: '✓ 比例吻合',
      errVideoSize: '✕ 影片過大 ({size}MB)：單一影片上限 {max}MB，請壓縮為 H.264 MP4 以保障五面流暢同播。',
      errAtlas360VideoSize: '✕ 影片過大 ({size}GB)：整圖 / 360° 模式單一影片上限 {max}GB，請適當降低碼率後再匯入。',
      errImageSize: '✕ 圖片過大 ({size}MB)：單張圖片上限 {max}MB。',
      errTotalVideoSize: '✕ 五面影片總大小將達 {size}MB（上限 {max}MB），請適當降低影片碼率以免顯存卡頓。',
      errVideoDuration: '✕ 影片時長 ({dur}s) 超出上限 {max}s (15分鐘)，請裁剪片段後再上載。',
      errMediaDecode: '✕ 無法解碼該媒體檔案 ({name})，請轉換為標準 H.264 MP4 / WebM 或 PNG / JPG。'
    },
    en: {
      appTitle: 'Immersive Lab 4K Preview',
      tabMedia: '1 · 5-Surface Control',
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
      batchSub: 'Video ≤600MB / ≤15min · floor/front/back/left/right auto-assign',
      btnResetDemo: 'Reset Test Pattern',
      secTdLive: 'TouchDesigner Live Bridge (Non-Commercial Ready)',
      hintTdLive: 'Use td/immersive_lab_toolkit.py inside free TD to stream all 5 surfaces at 1280p each, or trigger 16-tile native 3840×5400 Super-Res rendering for lab-3d.',
      btnConnect: 'Connect TD',
      btnDisconnect: 'Disconnect',
      btnSuperResSnap: 'Capture True 4K 3840×5400 Snapshot (lab-3d)',
      superResLockedTitle: '✓ Locked 16-Tile Native 3840×5400 4K Super-Res Frame',
      superResLockedDesc: 'Live streaming is paused so you can inspect 4K details in 3D or export the master PNG.',
      btnResumeLive: 'Resume Live Stream',
      secAtlas360: '3840×5400 Master Atlas or 360° Equirectangular',
      hintAtlas360: 'Load a pre-stitched 3840×5400 canvas image/video, or load a 2:1 360° equirectangular photo/video projected from the Sweet Spot onto all 5 walls (video ≤3GB / ≤15min).',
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
      camDoor: 'Entrance',
      camCorner: 'Side Audience',
      camUnfold: 'Unfold 3840×5400',
      radarTitle: 'TOP PLAN (Click to Stand)',
      guideModalTitle: 'TouchDesigner Non-Commercial Quick Setup Guide',
      guideModalIntro: 'This toolkit includes a single-file script <code>td/immersive_lab_toolkit.py</code> compatible with both <code>lab-2d.toe</code> and <code>lab-3d.toe</code>, requiring zero third-party packages:',
      guideStep1: '<strong>Place in Project Folder:</strong> Copy <code>immersive_lab_toolkit.py</code> (optionally alongside this web preview folder) next to your <code>.toe</code> file or any local path.',
      guideStep2: '<strong>Run in TouchDesigner with One Command:</strong> Open <code>lab-2d.toe</code> or <code>lab-3d.toe</code>, press <code>Alt + T</code> (<code>Opt + T</code> on macOS) to open Textport, paste the command below and press Enter (replace with your actual path if needed):',
      guideStep3: '<strong>It Automatically Sets Up Three Things:</strong><br>① <strong>Fixes Free-License Cropping Bug (Dual-License Adaptive):</strong> Aligns all 5 surfaces cleanly in <code>out1</code> with zero warnings on free TD; when you open the <strong>exact same <code>.toe</code> file</strong> on the AVA121 lab PC (Educational/Commercial license), it automatically restores full native <code>3840 × 5400</code> projection output with zero edits!<br>② <strong>5-Surface High-Res Stream to Web 3D Preview:</strong> Bypasses <code>out1</code> downscaling and streams each surface at full <code>1280</code> width live via the built-in <code>Web Server DAT</code> (port <code>9980</code>).<br>③ <strong>lab-3d 16-Tile Native 3840×5400 Super-Res Engine:</strong> Builds 16 off-axis asymmetric frustum cameras in <code>lab-3d.toe</code> (each tile <code>≤ 1280×1080</code>, 100% compliant with Non-Commercial limits). Click "Capture True 4K 3840×5400 Snapshot" in the browser to render a pixel-accurate 20.7 MP true 4K room frame inside free TD!',
      pickFile: 'Choose',
      demoPattern: 'Calibration Pattern',
      tipUnmuteAudio: 'Unmute audio',
      tipMuteAudio: 'Mute audio',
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
      errAtlas360VideoSize: '✕ Video too large ({size}GB): Full Atlas / 360° mode max is {max}GB per video. Please lower bitrate first.',
      errImageSize: '✕ Image too large ({size}MB): max {max}MB per image.',
      errTotalVideoSize: '✕ Combined 5-wall videos would reach {size}MB (max {max}MB). Lower bitrate to avoid GPU memory drops.',
      errVideoDuration: '✕ Video duration ({dur}s) exceeds {max}s (15 min) limit. Please trim the clip first.',
      errMediaDecode: '✕ Could not decode "{name}". Convert to standard H.264 MP4 / WebM or PNG / JPG.'
    }
  };

  global.ImmersiveLab = global.ImmersiveLab || {};
  global.ImmersiveLab.SPECS = LAB_SPECS;
  global.ImmersiveLab.I18N = I18N;
})(window);
