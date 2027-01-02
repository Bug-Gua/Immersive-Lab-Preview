/* ==========================================================================
   HKBU AVA121 · Bilingual Workflow Handbook Interactive Controller
   Languages: English (default) & 繁體中文（香港）
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_CHECK_KEY = 'ava121_tutorial_checklist_v1';
  const STORAGE_THEME_KEY = 'ava121_tutorial_theme_v1';
  const STORAGE_LANG_KEY  = 'ava121_tutorial_lang_v1';

  const ZONES = {
    floor: {
      phys: '10.5 × 6.0 m',
      px: '3840 × 2160',
      author: '3840 × 2160',
      coord: '(0, 0)',
      en: {
        title: 'Floor (Ground Surface)',
        badge: 'Active · 40% Canvas Height',
        tip: 'Nearly square pixels (16:9). Visitors stand directly on the floor and cast natural shadows across it — avoid placing tiny must-read text right at the centre where people stand.'
      },
      zhHk: {
        title: 'Floor（地面投影）',
        badge: '有效區域 · 佔總高 40%',
        tip: '近似方像素（16:9）。觀眾直接站立於地面並會投下自然陰影——避免將細小關鍵文字放在正中央人流站立位置。'
      }
    },
    front: {
      phys: '10.5 × 3.5 m',
      px: '3840 × 1080',
      author: '3840 × 1280 (3:1)',
      coord: '(0, 2160)',
      en: {
        title: 'Front Wall (Audio Anchor)',
        badge: 'Active · 3:1 Physical Ratio',
        tip: 'Physical ratio is 3:1, but projector pixels are 3840×1080 (3.56:1). Author flat 2D artwork at 3840×1280 (or 1920×640) so circles stay round, or use Fit (Ratio) mode. Default 2.1 audio is anchored here.'
      },
      zhHk: {
        title: 'Front（前牆 · 預設音訊基準面）',
        badge: '有效區域 · 3:1 物理比例',
        tip: '實體比例為 3:1，但投影像素為 3840×1080（3.56:1）。平面素材建議按 3840×1280（或 1920×640）製作以避免縱向拉長 18.5%，或保持網頁端「等比適應 Fit」。預設 2.1 聲道亦以此牆為正前方。'
      }
    },
    back: {
      phys: '10.5 × 3.5 m',
      px: '3840 × 1080',
      author: '3840 × 1280 (3:1)',
      coord: '(0, 3240)',
      en: {
        title: 'Back Wall',
        badge: 'Active · 3:1 Physical Ratio',
        tip: 'Same non-square pixel geometry as the Front wall. Prepare flat artwork at 3840×1280 (3:1) to prevent 18.5% vertical stretching; 3D scenes in lab-3d.toe are corrected automatically by the off-axis cameras.'
      },
      zhHk: {
        title: 'Back（後牆）',
        badge: '有效區域 · 3:1 物理比例',
        tip: '與前牆同樣具有非方像素特性。平面素材請以 3840×1280（3:1）製作以防止縱向拉長 18.5%；lab-3d.toe 的 3D 場景則由離軸相機自動校正，無需手動壓扁。'
      }
    },
    left: {
      phys: '6.0 × 3.5 m',
      px: '1920 × 1080',
      author: '1920 × 1080',
      coord: '(0, 4320)',
      en: {
        title: 'Left Wall (Includes Entrance Door)',
        badge: 'Active · Door 0.9×2.1 m',
        tip: 'The physical entry door sits inside the Left Wall projection zone. Always close the door during playback and toggle "Left-Wall Door" in the 3D Studio to ensure faces or typography do not cross the door seam.'
      },
      zhHk: {
        title: 'Left（左牆 · 含入口門洞）',
        badge: '有效區域 · 門洞 0.9×2.1 m',
        tip: '實驗室實體入口門位於左牆投影範圍內。正式播放時請關上大門，並於 3D 預覽器開啟「左牆門洞」輔助線，確保重要主體或字幕避開門縫。'
      }
    },
    right: {
      phys: '6.0 × 3.5 m',
      px: '1920 × 1080',
      author: '1920 × 1080',
      coord: '(1920, 4320)',
      en: {
        title: 'Right Wall (First Sightline from Door)',
        badge: 'Active · Nearly Square Pixels',
        tip: 'This is the first wall visitors see straight ahead as they walk through the Left-Wall door! Click "Entrance" in the 3D Studio camera bar to test your piece from this exact first-impression vantage point.'
      },
      zhHk: {
        title: 'Right（右牆 · 進門第一視線焦點）',
        badge: '有效區域 · 近似方像素',
        tip: '這是觀眾推開左牆入口門時正對着的第一面牆！在 3D 預覽器點擊「入口處」預設視角，即可精準檢視觀眾踏入房間的第一眼觀感。'
      }
    },
    unused: {
      phys: 'No physical ceiling',
      px: '3840 × 1080',
      author: 'Leave black / empty',
      coord: '(0, 5400)',
      en: {
        title: 'Unused Windows Display Strip (Y: 5400–6480)',
        badge: 'Unprojected · Windows Only',
        tip: 'AVA121 Windows mosaic displays as 3840×6480 (3× 4K height), while the 5 active surfaces occupy the top 3840×5400. Anything drawn below Y=5400 is not projected in the room — never stretch 3840×5400 media to 6480!'
      },
      zhHk: {
        title: 'Windows 系統底部未投射區（Y: 5400–6480）',
        badge: '不作投影 · 僅存在於系統桌面',
        tip: 'AVA121 實驗室電腦的 Windows 多屏拼接顯示為 3840×6480，但實際有效投影為上方 3840×5400（因房間無天花板投影）。切勿將 3840×5400 影片拉伸至 6480，並避免讓彈窗掉入底部盲區。'
      }
    }
  };

  const I18N = {
    en: {
      brandTitle: 'AVA121 Lab Handbook',
      navAnatomy: 'Room & Canvas',
      navWorkflows: 'Choose Workflow',
      navStudio: '3D Studio Guide',
      navChecklist: 'Lab Day Checklist',
      navFaq: 'FAQ',
      btnOpenStudio: 'Open 3D Studio →',
      btnLangLabel: '繁體中文',

      heroEyebrow: 'HKBU AVA121 · Student & Instructor Workflow Guide',
      heroTitle: 'Preview & Prepare 5-Surface Immersive Works Without a Paid TouchDesigner License',
      heroLede: 'Whether you are a student preparing your very first immersive room piece or an instructor running a class in AVA121 for the first time, this handbook walks you through the entire pipeline — from understanding the 3840×5400 room canvas, previewing 4K media or live free-edition TouchDesigner in 3D, to bringing your final files into the lab smoothly.',
      ctaStudent: "I'm a Student — Start Here",
      ctaInstructor: "I'm an Instructor — Class Setup",
      ctaDownloadPy: 'Download TD Script (.py)',

      factRoom: 'Physical room size (L × W × H)',
      factSurfaces: '4 walls + floor (open ceiling)',
      factCanvas: 'Active projection canvas (20.7 MP)',
      factSweet: 'Sweet Spot eye position',
      factFree: 'Bypasses 1280×1280 Non-Commercial cap',

      sec1Num: '01 · Spatial Fundamentals',
      sec1Title: 'How the Room Works: One Tall Picture Across 5 Surfaces',
      sec1Desc: 'In AVA121 you never control individual projectors. The lab computer outputs one unified tall image — 3840 × 5400 active pixels — and the projection system splits and blends it onto the four walls and floor. Click any surface below to inspect its exact dimensions and authoring tips.',
      diagAtlasTitle: 'Unfolded Canvas Map (Click any zone)',
      diagPlanTitle: 'Top-Down Room Plan & Sightlines',
      lblPhysSize: 'Physical Size:',
      lblProjPx: 'Projector Pixels:',
      lblAuthorPx: 'Recommended 2D Size:',
      lblCoords: 'Atlas Offset:',
      calloutRatioTitle: 'Why Front & Back Walls Need Special Attention (3:1 Ratio)',
      calloutRatioBody: 'Front and Back walls are 10.5 × 3.5 m physically (exact 3:1 aspect ratio), yet their projector pixel strip is 3840 × 1080 (3.56:1). That means each projected pixel is ~18.5% taller than it is wide. If you stretch a 3840×1080 flat graphic onto the wall, circles turn into tall ovals! Fix: either author flat Front/Back art at 3840 × 1280 (3:1), OR keep our Web Studio on its default "Fit (Ratio)" mode which preserves true physical proportions automatically.',

      sec2Num: '02 · Step-by-Step Workflows',
      sec2Title: 'Choose Your Workflow Based on What You Are Making',
      sec2Desc: 'Pick the tab that matches your role and tools. You do not need to install or learn TouchDesigner if you are working with pre-rendered videos, still images, or 360° exports.',
      pathATag: 'Student · Path A',
      pathATitle: 'Video, Image & 360° (No TD Needed)',
      pathADesc: 'Made in Premiere, After Effects, Blender, C4D, Photoshop, or AI video tools.',
      pathBTag: 'Student · Path B',
      pathBTitle: 'Free TouchDesigner Live Bridge',
      pathBDesc: 'Real-time generative 2D/3D scenes in free TD Non-Commercial (lab-2d & lab-3d).',
      pathCTag: 'Instructor · Path C',
      pathCTitle: 'First-Time Class Preparation',
      pathCDesc: 'Pre-bake the script into course templates in 5 minutes so students have zero setup.',

      pa1Title: 'Prepare Your Media Files',
      pa1Body: 'Export standard H.264 <code>.mp4</code> / <code>.webm</code> videos or <code>.png</code> / <code>.jpg</code> images. To save time, include <code>floor</code>, <code>front</code>, <code>back</code>, <code>left</code>, or <code>right</code> in your filenames (for example <code>scene_front.mp4</code>) so the Studio assigns every wall automatically. Working with a single <code>3840×5400</code> stitched file or a <code>2:1</code> 360° render works too!',
      pa2Title: 'Open the 3D Preview Studio in Chrome or Edge',
      pa2Body: 'Click <strong>Open 3D Studio</strong> at the top right (zero installation, runs 100% locally inside your browser — your files are never uploaded to any server). Drop all 5 files onto the batch dropzone in <strong>Tab 1 · 5-Surface Control</strong>, or drop a stitched <code>3840×5400</code> / <code>360°</code> file into <strong>Tab 3 · Full Atlas / 360°</strong>.',
      pa3Title: 'Check Scale, Door Overlap & Audio Inside 3D',
      pa3Body: 'Use the top camera bar to inspect your piece from <strong>Sweet Spot</strong> (center of the room) and <strong>Entrance</strong> (standing at the door looking straight at the Right Wall). Turn on <strong>Left-Wall Door</strong> and <strong>1.7m Visitor</strong> overlays to make sure important text or faces are not cut off by the door or hidden below knee height. Click the speaker icon on any surface to preview its audio track.',
      pa4Title: 'Verify Proportions & Export a True 3840×5400 Reference',
      pa4Body: 'Keep <strong>Fit (Ratio)</strong> enabled if your video is standard 16:9 or portrait — it maximizes wall coverage without stretching. Click <strong>Unfold 3840×5400</strong> to inspect all 5 walls laid flat, and click <strong>Export 3840×5400 PNG</strong> whenever you need a lossless, aspect-corrected master still for lab calibration or critique slides.',

      pb1Title: 'Place the Single-File Script Next to Your .toe Project',
      pb1Body: 'Download <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a> and put it inside the same folder as your <code>lab-2d.toe</code> or <code>lab-3d.toe</code> file. Zero extra Python packages or paid licenses are required — it works on TouchDesigner 2022, 2023, and 2025 (Windows &amp; macOS).',
      pb2Title: 'Run One Command in TouchDesigner Textport',
      pb2Body: 'Open your <code>.toe</code> file in TouchDesigner, press <kbd>Alt</kbd> + <kbd>T</kbd> (on macOS: <kbd>Opt</kbd> + <kbd>T</kbd>) to open the Textport window, paste the line below, and press <kbd>Enter</kbd>:',
      pb2Note: 'This automatically fixes the Non-Commercial 1280 cropping bug in <code>lab-2d.toe</code>, removes all yellow/red warnings, creates the orange <code>ImmersiveLabBridge</code> node, and leaves <code>CaveConfigParser</code> 100% untouched in <code>lab-3d.toe</code>.',
      pb3Title: 'Launch Live 3D Sync in Chrome or Edge',
      pb3Body: 'Click the orange <code>/project1/ImmersiveLabBridge</code> node and press <strong>Open 3D Web Preview</strong> in its parameter panel (or open our Web Studio → <strong>Tab 2 · TouchDesigner Live</strong> → click <strong>Connect TD</strong> on <code>127.0.0.1 : 9980</code>). Your TD scene now streams live onto all 5 walls of the 3D room at up to 45 fps using zero-stall Async DMA!',
      pb4Title: 'Inspect Fine Details with True 4K Snapshot & Save for Lab Day',
      pb4Body: 'Whenever you want to check pixel-sharp typography or 3D edges, click <strong>Capture True 4K 3840×5400 Snapshot</strong> — in <code>lab-3d</code>, free TD renders 16 legal sub-frustum tiles (each <code>≤ 1280×1080</code>) and stitches a full 20.7 MP frame in your browser. When you press <kbd>Ctrl</kbd> + <kbd>S</kbd> and later open that <strong>exact same .toe</strong> on the AVA121 Lab PC (Educational/Pro license), it automatically expands back to native <code>3840 × 5400</code> with zero manual changes!',

      pc1Title: 'Pre-Install the Bridge into Course Templates Once (Zero Config for Students)',
      pc1Body: 'Download the course starter files (<code>lab-2d.toe</code> and <code>lab-3d.toe</code>) plus <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a>. Open each <code>.toe</code> once on your laptop, run the one-liner in Textport (<kbd>Alt</kbd>+<kbd>T</kbd> / <kbd>Opt</kbd>+<kbd>T</kbd>), and press <kbd>Ctrl</kbd>+<kbd>S</kbd> to save:',
      pc2Title: 'Distribute the Updated Templates + Tutorial Link to Your Class',
      pc2Body: 'Share the saved <code>.toe</code> templates on Moodle / Google Drive alongside this tutorial link (<code>.../tutorial</code>) and the Preview Studio link. Because <code>ImmersiveLabBridge</code> is already embedded inside the saved <code>.toe</code>, students do not even need to run Python — they just open the file and click <strong>Open 3D Web Preview</strong>!',
      pc3Title: 'Run Classroom Critiques Without Leaving the Lecture Room',
      pc3Body: 'Before students book their 30-minute AVA121 slots, you can review everyone\'s works on a normal classroom projector using the Web Studio: switch to <strong>Entrance</strong> to evaluate the first impression as visitors walk through the door, toggle <strong>Left-Wall Door</strong> to catch misplaced captions, and click <strong>Unfold 3840×5400</strong> to verify seam continuity across corners.',
      pc4Title: 'Safe & Zero-Overhead During Real Lab Showings',
      pc4Body: 'When students bring their saved <code>.toe</code> files into AVA121, <strong>nothing needs to be deleted or rewired</strong>: TouchDesigner\'s native <code>licenses.isNonCommercial</code> automatically unlocks full <code>3840 × 5400</code> on the lab\'s licensed workstation, and when no browser is connected to port <code>9980</code>, <code>ImmersiveLabBridge</code> consumes <strong>0.000 ms</strong> per frame during <kbd>F1</kbd> performance playback.',

      btnCopy: 'Copy',
      btnCopied: 'Copied!',

      sec3Num: '03 · Mastering the 3D Studio',
      sec3Title: 'Key Controls, Live Quality Tiers & Media Limits',
      sec3Desc: 'A quick reference for getting smooth frame rates during live TouchDesigner preview and keeping multi-video playback responsive on everyday student laptops.',
      fc1Title: 'Navigation & Viewpoints',
      fc1Body: 'In <strong>3D Orbit</strong>, drag to rotate and scroll to dolly in/out. In <strong>Sweet Spot</strong>, <strong>Entrance</strong>, or <strong>Side Audience</strong>, drag to look around, scroll to adjust lens FOV, use <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk, or click anywhere inside the bottom-right <strong>TOP PLAN</strong> radar to teleport instantly at 1.5 m eye height.',
      fc2Title: 'Fit vs. Cover vs. Stretch',
      fc2Body: '<strong>Fit (Ratio)</strong> (default) keeps any landscape or portrait video un-distorted inside each wall\'s true physical proportions. <strong>Cover (Crop)</strong> fills 100% of the wall without distortion by cropping excess edges. <strong>Stretch</strong> fills pixels 1:1 (only use for pre-compensated <code>3:1</code> Front/Back renders).',
      fc3Title: 'Synchronized Video & Audio',
      fc3Body: 'When uploading multiple videos in Tab 1, the timeline bar automatically adapts to the <strong>longest video</strong> while shorter clips loop cleanly in sync. Every wall slot (and Tab 3) has its own <strong>Sound / Mute</strong> icon button — videos start muted by default so browsers never block playback.',
      fc4Title: 'Why Live Stream ≠ 4K (and Where True 4K Lives)',
      fc4Body: 'Live streaming packs all 5 surfaces into one <code>≤ 1280</code> GPU texture so free-edition TD runs at <strong>24–45 fps</strong> with zero warnings. Whenever you need pixel-accurate <code>3840 × 5400</code> inspection, click <strong>Capture True 4K Snapshot</strong> (or drop native 4K videos directly into Tab 1 / Tab 3).',

      tblStreamTitle: 'TouchDesigner Live Stream Quality Tiers (16×16 Seam-Aligned)',
      thTier: 'Preset',
      thRes: 'Packed Atlas',
      thPerWall: 'Per-Surface Pixels',
      thWhen: 'Best For',
      tierFastDesc: 'Heavy 3D particles / shaders chasing 35–45 fps real-time motion',
      tierBalDesc: 'Exact match to 3840:5400 ratio (<0.4% error); best clarity & speed balance',
      tierHdDesc: 'Maximum free-TD 1280 height for crisp typography and thin geometry',
      tier4kDesc: 'On-demand still inspection & lossless 20.7 MP PNG export',

      tblLimitsTitle: 'Local Media Upload Safety Limits (Browser Memory Protection)',
      thMode: 'Studio Mode',
      thMaxFile: 'Max Size per File',
      thMaxDur: 'Max Duration',
      thFormat: 'Recommended Format',
      limTab1: 'Tab 1 · 5-Surface Control (Video)',
      limTab3: 'Tab 3 · Full Atlas / 360° (Video)',
      limImg: 'Still Images (All Tabs)',

      sec4Num: '04 · Before Your 30-Minute Lab Booking',
      sec4Title: 'Interactive Lab Day Checklist',
      sec4Desc: 'Tick off each item before heading to AVA121. Your progress is automatically saved in this browser so you will not waste precious lab time fixing avoidable issues.',
      btnResetCheck: 'Reset Checklist',
      progressFmt: '{done} / {total} completed',
      progressDoneFmt: '✓ All {total} items ready for AVA121!',
      chk1Title: 'Checked Front & Back 3:1 proportions (no 18.5% vertical stretching)',
      chk1Desc: 'Verify circles and faces look round in the 3D Studio, especially on the Front and Back walls.',
      chk2Title: 'Checked Left-Wall Door overlap & Entrance sightline',
      chk2Desc: 'Toggle "Left-Wall Door" and view from "Entrance" to confirm key visuals are not blocked by the door or shadows.',
      chk3Title: 'Packed .toe + media/ + model/ together in one clean USB folder',
      chk3Desc: 'Never leave media paths pointing to your personal Desktop or Downloads folder; use relative paths inside your project folder.',
      chk4Title: 'Confirmed audio anchor (default 2.1 sound is anchored to Front Wall)',
      chk4Desc: 'Unless you specifically design for 7.1 surround, place your main focal subject on the Front wall so sound and picture align.',
      chk5Title: 'Left CaveConfigParser untouched (for lab-3d.toe) & saved .toe cleanly',
      chk5Desc: 'Never click Reload inside CaveConfigParser. Your saved .toe with ImmersiveLabBridge auto-expands to full 3840×5400 on the lab PC.',
      chk6Title: 'Remember lab PC tricks: Win + Arrow & Top-Align on 3840×6480',
      chk6Desc: "The room is Windows' Main Display (3840×6480, with the bottom 1080 px unprojected). If a window opens inside the room, press Win + Left/Right Arrow to pull it back to the workstation monitor!",
      calloutLabTitle: "Important Note About the Lab PC's 3840 × 6480 Screen",
      calloutLabBody: "In AVA121's Windows Display Settings, the multi-projector mosaic appears as 3840 × 6480, while the actual projected room is the top 3840 × 5400 (the bottom 3840 × 1080 strip is unprojected because AVA121 has no ceiling). If you play a 3840 × 5400 video outside our TouchDesigner templates, always top-align it at (0, 0) — never stretch it to fill 3840 × 6480!",

      sec5Num: '05 · Troubleshooting & FAQ',
      sec5Title: 'Common Questions from First-Time Users',
      sec5Desc: 'Quick fixes for the most common issues encountered on student laptops and lab workstations.',
      faq1Q: "Why can't Safari connect to TouchDesigner Live on GitHub Pages?",
      faq1A: 'Safari blocks <code>https://</code> websites from connecting to local <code>ws://127.0.0.1:9980</code> servers for security. Simply open the Preview Studio in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>, or open <code>http://127.0.0.1:9980</code> directly while TouchDesigner is running.',
      faq2Q: 'My 3D scene runs smoothly in TouchDesigner, but the Web preview FPS feels low — how do I speed it up?',
      faq2A: 'First, make sure you are using the latest <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a> — when connected, the telemetry panel should show <code>Async DMA</code>. Then switch the resolution preset from <code>Balanced</code> to <strong><code>Fast 640×880</code></strong> and slide <code>Stream FPS</code> up to <code>30–45 fps</code>. When you want to check fine details, click <strong>Capture True 4K Snapshot</strong> at any time.',
      faq3Q: 'Do I need to delete ImmersiveLabBridge before bringing my .toe file to the AVA121 Lab?',
      faq3A: 'No! When no browser is connected to port <code>9980</code>, <code>ImmersiveLabBridge</code> uses <strong>0.000 ms</strong> of CPU/GPU per frame. Even better, in <code>lab-2d.toe</code> the toolkit checks <code>licenses.isNonCommercial</code> automatically, so opening your exact same file on the lab\'s licensed PC immediately switches all 5 surfaces and <code>out1</code> back to full native <code>3840 × 5400</code>!',
      faq4Q: "Will the 3D Web Preview Studio work without internet (e.g., on the lab's vCave Wi-Fi)?",
      faq4A: 'Yes! Three.js is bundled locally inside <code>js/vendor/three.min.js</code> with zero external CDN dependencies. You can download the repository ZIP and double-click <code>index.html</code> offline, or place the web files beside your <code>.toe</code> file so TouchDesigner\'s built-in <code>Web Server DAT</code> serves it over local HTTP.',
      faq5Q: 'Can I export a 3840 × 5400 video directly from the browser without TouchDesigner?',
      faq5A: 'The browser Studio exports lossless <strong>3840 × 5400 PNG stills</strong> in one click (great for calibration tests, lighting checks, and presentations). For full-length <code>3840 × 5400</code> H.264/HAP video delivery, either drop your 5 videos into the lab\'s <code>lab-2d.toe</code> on the AVA121 workstation, or composite them into a <code>3840 × 5400</code> timeline in Premiere / After Effects / DaVinci Resolve using our exact surface coordinates above.',
      faq6Q: 'My vertical/portrait video looks cropped or small on a wide wall — what should I do?',
      faq6A: 'By default, Tab 1 uses <strong>Fit (Ratio)</strong> so your video is never distorted; unused wall area stays black (just like a projector). If you want the image to cover the entire wall edge-to-edge without stretching, switch to <strong>Cover (Crop)</strong>. Avoid <strong>Stretch</strong> unless your file was specifically designed for that wall\'s physical ratio.',

      footerCredit: 'HKBU AVA121 Immersive Lab 4K Preview Studio & TouchDesigner Non-Commercial Toolkit',
      linkStudioMain: '3D Studio (EN / 简中)',
      linkStudioHk: '3D Studio (EN / 繁體香港)'
    },

    zhHk: {
      brandTitle: 'AVA121 實驗室完全指南',
      navAnatomy: '房間與畫布',
      navWorkflows: '選擇工作流程',
      navStudio: '3D 預覽操作',
      navChecklist: '上機前清單',
      navFaq: '常見問題',
      btnOpenStudio: '開啟 3D 預覽工作室 →',
      btnLangLabel: 'English',

      heroEyebrow: 'HKBU AVA121 · 學生與首次授課教師完整工作流程指南',
      heroTitle: '無需付費版 TouchDesigner，輕鬆預覽與籌備五面沉浸式空間作品',
      heroLede: '無論你是第一次接觸五面投影室的學生，還是首次在 AVA121 開設課程的授課老師，本指南都以淺白步驟帶你走完完整製作鏈——從認識 3840×5400 空間畫布、在免費版電腦上進行 4K 本地或 TouchDesigner 實時 3D 預演，到零失誤帶入實驗室正式展演。',
      ctaStudent: '我是學生 — 立即開始',
      ctaInstructor: '我是老師 — 課堂備課指南',
      ctaDownloadPy: '下載 TD 單檔腳本 (.py)',

      factRoom: '實體房間尺寸（長 × 闊 × 高）',
      factSurfaces: '四面牆 + 地面（無天花板投影）',
      factCanvas: '有效投影總畫布（2,073 萬像素）',
      factSweet: '最佳觀賞甜點位視點',
      factFree: '突破免費版 1280×1280 限制',

      sec1Num: '01 · 空間與畫布基礎',
      sec1Title: '認識 AVA121 房間：一張直幅大圖分佈至五個投影面',
      sec1Desc: '在 AVA121 你無需逐部控制投影機。實驗室工作站會輸出一張統一的直幅大圖（有效面積 3840 × 5400 像素），再由投影融合系統自動切分投射到四面牆與地面。點擊下方任意區域，即可查看真實尺寸與製作貼士。',
      diagAtlasTitle: '展開畫布對應圖（點擊任意區塊）',
      diagPlanTitle: '房間俯視平面圖與視線方向',
      lblPhysSize: '實體牆面尺寸：',
      lblProjPx: '投影視口像素：',
      lblAuthorPx: '建議平面製作尺寸：',
      lblCoords: '畫布起始座標：',
      calloutRatioTitle: '為何前牆與後牆特別容易變形？（3:1 物理比例關鍵）',
      calloutRatioBody: '前牆與後牆的實體比例是 10.5 × 3.5 米（標準 3:1），但投影機分配到的像素卻是 3840 × 1080（3.56:1），即每個像素實際上比闊度高出約 18.5%。如果直接將 3840×1080 的平面圖拉伸鋪滿牆面，圓形會變成直立橢圓、人臉會被拉長！解決方法：製作平面前/後牆素材時設為 3840 × 1280（3:1），或者在我們的網頁 3D 預覽器保持預設的「等比適應 Fit」模式。',

      sec2Num: '02 · 分角色實操步驟',
      sec2Title: '按你的身份與創作工具，選擇最適合的工作流程',
      sec2Desc: '點擊下方對應分頁查看專屬步驟。如果你的作品是剪輯影片、靜態圖像或 360° 全景輸出，完全無需安裝或學習 TouchDesigner。',
      pathATag: '學生 · 路徑 A',
      pathATitle: '純影片 / 圖片 / 360° 預演（免開 TD）',
      pathADesc: '使用 Premiere、After Effects、Blender、C4D、Photoshop 或 AI 影片工具創作。',
      pathBTag: '學生 · 路徑 B',
      pathBTitle: '免費版 TouchDesigner 實時聯動',
      pathBDesc: '使用免費版 TD Non-Commercial 製作互動生成 2D / 3D 場景（lab-2d 及 lab-3d）。',
      pathCTag: '教師 · 路徑 C',
      pathCTitle: '首次授課 5 分鐘備課方案',
      pathCDesc: '預先將腳本打包進課程範本，全班同學開檔即用、零設定門檻。',

      pa1Title: '準備你的五面素材（或整圖 / 360° 檔案）',
      pa1Body: '匯出標準 H.264 <code>.mp4</code> / <code>.webm</code> 影片或 <code>.png</code> / <code>.jpg</code> 圖片。建議在檔名中加入 <code>floor</code>、<code>front</code>、<code>back</code>、<code>left</code> 或 <code>right</code>（例如 <code>scene_front.mp4</code>），拖入時系統會自動歸位到對應牆面！若你已有合成好的 <code>3840×5400</code> 總圖或 <code>2:1</code> 360° 全景檔，同樣直接支援。',
      pa2Title: '使用 Chrome 或 Edge 開啟 3D 預覽工作室',
      pa2Body: '點擊右上角<strong>「開啟 3D 預覽工作室」</strong>（免安裝，完全於本機瀏覽器運算，檔案絕不會上傳到任何伺服器）。在<strong>「1 · 5面獨立控制」</strong>將五個檔案一次拖入批量上傳區；或切換到<strong>「3 · 整圖 / 360° 全景」</strong>拖入總畫布或 360° 影片。',
      pa3Title: '進入 3D 空間檢查比例、門洞遮擋與聲音',
      pa3Body: '點擊頂部視角列，切換至<strong>「甜點位 (中心)」</strong>與<strong>「入口處」</strong>（站在左牆門邊正望右牆）檢視真實空間感。開啟<strong>「左牆門洞」</strong>與<strong>「1.7m 觀眾比例」</strong>輔助線，確認字幕或主體沒有被大門切斷或低於膝蓋；點擊每面牆的喇叭圖示即可獨立試聽該面音軌。',
      pa4Title: '確認構圖並一鍵匯出無損 3840×5400 參考圖',
      pa4Body: '若你的影片是常見的 16:9 橫片或直片，保持預設的<strong>「等比適應 Fit」</strong>即可最大化顯示而不被拉伸變形。點擊<strong>「展開 3840×5400」</strong>檢查五面跨角接縫，亦可隨時點擊<strong>「匯出 3840×5400 合成圖」</strong>下載已自動校正比例的無損 PNG，用於課堂評圖或上機校準。',

      pb1Title: '將單檔腳本放入你的 .toe 專案資料夾',
      pb1Body: '下載 <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a> 並放到 <code>lab-2d.toe</code> 或 <code>lab-3d.toe</code> 同一資料夾內。完全不需要安裝第三方套件或購買授權，兼容 TouchDesigner 2022 / 2023 / 2025（Windows 及 macOS）。',
      pb2Title: '在 TouchDesigner Textport 貼上執行一行指令',
      pb2Body: '用 TouchDesigner 開啟你的 <code>.toe</code> 檔案，按 <kbd>Alt</kbd> + <kbd>T</kbd>（macOS 按 <kbd>Opt</kbd> + <kbd>T</kbd>）開啟 Textport 視窗，貼上下方指令並按 <kbd>Enter</kbd>：',
      pb2Note: '腳本會自動修復免費版 <code>lab-2d.toe</code> 1280 裁切與牆面消失問題、清除所有紅叉/黃嘆號，並建立橙色 <code>ImmersiveLabBridge</code> 節點；同時 100% 不觸碰 <code>lab-3d.toe</code> 的 <code>CaveConfigParser</code>。',
      pb3Title: '在 Chrome 或 Edge 啟動高幀率 3D 實時串流',
      pb3Body: '點選橙色節點 <code>/project1/ImmersiveLabBridge</code>，在右側參數面板按一下<strong>「Open 3D Web Preview」</strong>（或手動開啟預覽工作室 → 切換至<strong>「2 · TouchDesigner 實時連接」</strong> → 按<strong>「連接 TD」</strong>，預設 <code>127.0.0.1 : 9980</code>）。你的 TD 畫面隨即透過零阻塞 Async DMA 以高達 45 fps 同步投射到網頁 3D 房間！',
      pb4Title: '一鍵擷取真 4K 超分幀檢視細節，並直接儲存帶去實驗室',
      pb4Body: '需要仔細檢查細字或 3D 邊緣鋸齒時，點擊<strong>「擷取 3840×5400 4K 超分幀」</strong>——免費版 TD 會在 <code>lab-3d</code> 喚醒 16 部合規子視錐相機（每塊 <code>≤ 1280×1080</code>），無縫拼出完整 2,073 萬像素真 4K 畫面。按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 儲存後，將<strong>同一份 .toe</strong> 帶到 AVA121 實驗室電腦（正版授權）開啟時，五面槽位與 <code>out1</code> 會自動無痛展開回原生 <code>3840 × 5400</code>！',

      pc1Title: '教師預先執行一次並儲存範本（全班同學零設定）',
      pc1Body: '下載課程起始範本（<code>lab-2d.toe</code> 與 <code>lab-3d.toe</code>）以及 <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a>。在你的電腦上分別開啟兩個 <code>.toe</code>，於 Textport（<kbd>Alt</kbd>+<kbd>T</kbd> / <kbd>Opt</kbd>+<kbd>T</kbd>）各執行一次下方指令後按 <kbd>Ctrl</kbd>+<kbd>S</kbd> 儲存：',
      pc2Title: '將更新後的範本連同本教學網址派發給學生',
      pc2Body: '將已儲存的 <code>.toe</code> 範本上載至 Moodle / Google Drive，並附上本雙語指南連結（<code>.../tutorial</code>）與 3D 預覽器網址。因為 <code>ImmersiveLabBridge</code> 已經內嵌在範本之中，學生開檔後無需寫任何程式碼，直接按<strong>「Open 3D Web Preview」</strong>即可聯動預覽！',
      pc3Title: '在普通課室即可進行沉浸式空間評圖與走位檢查',
      pc3Body: '在學生預約 AVA121 每節 30 分鐘的實地測試之前，老師可直接用課室投影機開啟網頁 3D 預覽器逐份審視作品：切換<strong>「入口處」</strong>評估進門第一眼視覺衝擊、開啟<strong>「左牆門洞」</strong>及早發現構圖遮擋、點擊<strong>「展開 3840×5400」</strong>檢視跨牆轉角是否對齊。',
      pc4Title: '實地展演零損耗、無需刪改任何節點',
      pc4Body: '學生帶同這份 <code>.toe</code> 進入 AVA121 實驗室工作站時，<strong>完全不需要刪除或改接任何節點</strong>：系統會透過 TD 原生 <code>licenses.isNonCommercial</code> 自動解鎖完整 <code>3840 × 5400</code> 投影輸出；而在無瀏覽器連接端口 <code>9980</code> 時，<code>ImmersiveLabBridge</code> 每幀耗時為 <strong>0.000 ms</strong>，絕不影響 <kbd>F1</kbd> 正式演出流暢度。',

      btnCopy: '複製',
      btnCopied: '已複製！',

      sec3Num: '03 · 掌握 3D 預覽工作室',
      sec3Title: '常用操作、實時畫質檔位與安全上限速查',
      sec3Desc: '快速掌握 3D 視角導覽、TD 實時串流流暢度調節，以及多影片本地預演的電腦防卡頓保護上限。',
      fc1Title: '視角導覽與第一人稱漫遊',
      fc1Body: '在<strong>「3D 外部鳥瞰」</strong>可滑鼠拖曳旋轉、滾輪拉近拉遠。切換至<strong>「甜點位」</strong>、<strong>「入口處」</strong>或<strong>「側邊觀眾位」</strong>後，可拖曳環視、滾輪微調鏡頭視角（FOV）、按 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 走動，或直接點擊右下角 <strong>TOP PLAN</strong> 平面雷達瞬間站到房內任何位置（1.5 m 視高）。',
      fc2Title: '等比適應 Fit / 裁切 Cover / 拉伸 Stretch',
      fc2Body: '預設<strong>「等比適應 Fit」</strong>會完整保留橫片或直片的原始比例（多餘牆面留黑，與真實投影一致）。<strong>「等比裁切 Cover」</strong>可無變形鋪滿整面牆並裁走超出邊緣。<strong>「拉伸鋪滿 Stretch」</strong>只建議用於已按 <code>3:1</code> 比例製作的前/後牆專屬素材。',
      fc3Title: '多影片同步時間軸與獨立聲音開關',
      fc3Body: '在分頁 1 同時載入多段影片時，下方播放進度條會自動適配<strong>最長影片的時長</strong>，較短片段則自動循環同步。每面牆（及分頁 3）均設獨立<strong>「聲音 / 靜音」</strong>圖示按鈕；影片預設靜音啟動以避免被瀏覽器攔截自動播放。',
      fc4Title: '為何實時串流不是 4K？（以及真 4K 的使用時機）',
      fc4Body: '實時聯調時會將五面畫面打包成單張 <code>≤ 1280</code> 紋理，確保免費版 TD 在 <strong>24–45 fps</strong> 順暢運行且零警告。需要檢視像素級 <code>3840 × 5400</code> 細節時，隨時按一下<strong>「擷取真 4K 超分幀」</strong>（或在分頁 1 / 分頁 3 直接載入原生 4K 影片）。',

      tblStreamTitle: 'TouchDesigner 實時串流三檔畫質（16×16 宏塊無縫對齊）',
      thTier: '畫質檔位',
      thRes: '打包總畫布',
      thPerWall: '各牆面實得像素',
      thWhen: '適用場景',
      tierFastDesc: '重度 3D 粒子 / 光影場景，追求 35–45 fps 極致跟手流暢度',
      tierBalDesc: '最貼近 3840:5400 比例（誤差 <0.4%），清晰度與幀率最佳平衡',
      tierHdDesc: '頂滿免費版 1280 高度上限，文字與細線條最銳利',
      tier4kDesc: '按需定格細節終檢及無損 2,073 萬像素 PNG 匯出',

      tblLimitsTitle: '本地素材上載安全上限（瀏覽器記憶體保護）',
      thMode: '預覽模式',
      thMaxFile: '單檔大小上限',
      thMaxDur: '單片最長時長',
      thFormat: '建議格式',
      limTab1: '分頁 1 · 5面獨立控制（影片）',
      limTab3: '分頁 3 · 整圖 / 360° 全景（影片）',
      limImg: '靜態圖片（所有模式）',

      sec4Num: '04 · 進入 AVA121 實地測試前（每節 30 分鐘）',
      sec4Title: '上機前互動檢查清單',
      sec4Desc: '出發到 AVA121 前逐項勾選確認。勾選進度會自動保存在本機瀏覽器中，避免在寶貴的 30 分鐘預約時段內臨時排錯。',
      btnResetCheck: '重設清單',
      progressFmt: '已完成 {done} / {total} 項',
      progressDoneFmt: '✓ 全部 {total} 項已就緒，可以出發到 AVA121！',
      chk1Title: '已檢查前牆與後牆 3:1 比例（無 18.5% 縱向拉伸變形）',
      chk1Desc: '在 3D 預覽器中確認前牆與後牆上的圓形與人像沒有被拉高變形。',
      chk2Title: '已檢查左牆入口門洞遮擋與進門第一眼視線',
      chk2Desc: '開啟「左牆門洞」並切換「入口處」視角，確保關鍵畫面與字幕避開門縫及陰影區。',
      chk3Title: '已將 .toe 連同 media/ 與 model/ 整理在同一個 USB 資料夾',
      chk3Desc: '切勿將素材路徑指向個人電腦的桌面或下載資料夾，務必使用專案資料夾內的相對路徑。',
      chk4Title: '已確認聲音方位（預設 2.1 聲道以前牆為正前方）',
      chk4Desc: '如未特別設計 7.1 環迴聲道，建議將視覺焦點置於前牆，讓聲音與畫面方位一致。',
      chk5Title: '未曾改動 lab-3d.toe 的 CaveConfigParser，且已妥善儲存 .toe',
      chk5Desc: '切勿點擊 CaveConfigParser 內的 Reload 按鈕。含 ImmersiveLabBridge 的 .toe 在實驗室電腦會自動展開為 3840×5400。',
      chk6Title: '緊記實驗室電腦小技巧：Win + 方向鍵 與 3840×6480 頂部對齊',
      chk6Desc: '實驗室將投影房設為 Windows 主螢幕（3840×6480，底部 1080 px 不投影）。如視窗彈入房內，請按 Win + 左/右方向鍵拉回工作站螢幕！',
      calloutLabTitle: '關於實驗室電腦 Windows 顯示為 3840 × 6480 的特別提示',
      calloutLabBody: '在 AVA121 工作站的 Windows 顯示設定中，多路投影拼出的系統桌面為 3840 × 6480，其中有效投影房間位於上方 3840 × 5400，最底下 3840 × 1080 因房間沒有天花板投影而不顯示。如你在 TouchDesigner 範本以外的播放器播放 3840 × 5400 影片，請務必保持頂部對齊 (0, 0)，切勿拉伸鋪滿 3840 × 6480！',

      sec5Num: '05 · 疑難排解與常見問題',
      sec5Title: '新手最常遇到的 6 個問題',
      sec5Desc: '整理自學生與老師日常上機及預覽時的真實問題與一鍵解決方案。',
      faq1Q: '為甚麼用 Safari 開啟 GitHub Pages 網頁無法連接本機 TouchDesigner？',
      faq1A: '基於安全政策，Safari 會攔截 <code>https://</code> 網站連線到本機的 <code>ws://127.0.0.1:9980</code>。請改用 <strong>Google Chrome</strong> 或 <strong>Microsoft Edge</strong> 開啟，或在執行 TouchDesigner 後直接打開 <code>http://127.0.0.1:9980</code>。',
      faq2Q: '我的 3D 場景在 TouchDesigner 裡跑得很順，但網頁實時同步幀率偏低怎麼辦？',
      faq2A: '首先請確認你已下載並重跑最新版 <a href="../td/immersive_lab_toolkit.py" download><code>immersive_lab_toolkit.py</code></a>（連接後面板應顯示 <code>Async DMA</code>）。接著將實時畫質從 <code>Balanced</code> 切換為 <strong><code>Fast 640×880</code></strong>，並將 <code>Stream FPS</code> 推高至 <code>30–45 fps</code>；需要看精細畫質時隨時按「擷取真 4K 超分幀」即可。',
      faq3Q: '帶 .toe 檔案去 AVA121 實驗室之前，需要刪除 ImmersiveLabBridge 節點嗎？',
      faq3A: '不需要！沒有瀏覽器連接 <code>9980</code> 端口時，<code>ImmersiveLabBridge</code> 每幀耗時為 <strong>0.000 ms</strong>。而且 <code>lab-2d.toe</code> 會透過 TD 原生 <code>licenses.isNonCommercial</code> 自動偵測授權，帶到實驗室正版電腦開啟時會立即自動恢復完整 <code>3840 × 5400</code> 輸出！',
      faq4Q: '在實驗室沒有外網（例如連接 vCave 局域網）也能打開 3D 預覽工作室嗎？',
      faq4A: '完全可以！Three.js 已打包在本機 <code>js/vendor/three.min.js</code>，不依賴任何外部 CDN。你可下載本專案 ZIP 後直接雙擊 <code>index.html</code> 離線使用，或把網頁檔案放在 <code>.toe</code> 同目錄，由 TD 內置 <code>Web Server DAT</code> 本機託管。',
      faq5Q: '可以不透過 TouchDesigner，直接由瀏覽器匯出 3840 × 5400 影片嗎？',
      faq5A: '瀏覽器工作室可一鍵匯出無損 <strong>3840 × 5400 PNG 靜態總圖</strong>（非常適合校準測試與課堂簡報）。如需要輸出完整長度的 <code>3840 × 5400</code> H.264 / HAP 影片，可將五段素材直接帶到實驗室電腦放入 <code>lab-2d.toe</code>，或在 Premiere / After Effects / DaVinci Resolve 依照本頁第 1 節的精準座標拼合匯出。',
      faq6Q: '我的直向影片放上橫向牆面後看起來變小或被裁切，應該怎樣調整？',
      faq6A: '分頁 1 預設採用<strong>「等比適應 Fit」</strong>以保證畫面絕不拉伸變形，多餘牆面自然留黑（與現場投影效果一致）。如希望無變形鋪滿整面牆，請切換至<strong>「等比裁切 Cover」</strong>；除非素材已專為該牆實體比例製作，否則不建議使用「拉伸鋪滿 Stretch」。',

      footerCredit: 'HKBU AVA121 沉浸式實驗室 4K 預覽工作室及 TouchDesigner 免費版工具集',
      linkStudioMain: '3D 預覽工作室（EN / 简中）',
      linkStudioHk: '3D 預覽工作室（EN / 繁體香港）'
    }
  };

  let currentLang = 'en';
  let currentZone = 'floor';
  let currentPath = 'path-a';

  function dict() {
    return I18N[currentLang] || I18N.en;
  }

  function renderInspector(zoneKey) {
    currentZone = zoneKey in ZONES ? zoneKey : 'floor';
    const z = ZONES[currentZone];
    const copy = currentLang === 'zhHk' ? z.zhHk : z.en;

    document.getElementById('insp-title').textContent = copy.title;
    document.getElementById('insp-badge').textContent = copy.badge;
    document.getElementById('insp-phys').textContent = z.phys;
    document.getElementById('insp-px').textContent = z.px;
    document.getElementById('insp-author').textContent = z.author;
    document.getElementById('insp-coord').textContent = z.coord;
    document.getElementById('insp-tip').textContent = copy.tip;

    document.querySelectorAll('.surface-zone').forEach(el => {
      el.classList.toggle('is-active', el.dataset.zone === currentZone);
    });
    document.querySelectorAll('.plan-wall').forEach(el => {
      el.classList.toggle('is-active', el.dataset.zone === currentZone);
    });
  }

  function selectWorkflowPath(pathId) {
    currentPath = pathId;
    document.querySelectorAll('.path-tab').forEach(tab => {
      tab.setAttribute('aria-selected', String(tab.dataset.path === pathId));
    });
    document.querySelectorAll('.path-panel').forEach(panel => {
      panel.hidden = (panel.id !== 'panel-' + pathId);
    });
  }

  function updateChecklistUI() {
    const boxes = Array.from(document.querySelectorAll('#check-items input[type="checkbox"]'));
    let done = 0;
    const saved = {};
    boxes.forEach(cb => {
      const checked = cb.checked;
      if (checked) done++;
      saved[cb.dataset.check] = checked;
      cb.closest('.check-row').classList.toggle('is-done', checked);
    });

    const total = boxes.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById('check-progress-fill').style.width = pct + '%';

    const d = dict();
    const tpl = (done === total && total > 0) ? d.progressDoneFmt : d.progressFmt;
    document.getElementById('check-progress-text').textContent = tpl
      .replace('{done}', String(done))
      .replace('{total}', String(total));

    try {
      localStorage.setItem(STORAGE_CHECK_KEY, JSON.stringify(saved));
    } catch (_) {}
  }

  function loadChecklistState() {
    try {
      const raw = localStorage.getItem(STORAGE_CHECK_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      document.querySelectorAll('#check-items input[type="checkbox"]').forEach(cb => {
        if (saved && typeof saved[cb.dataset.check] === 'boolean') {
          cb.checked = saved[cb.dataset.check];
        }
      });
    } catch (_) {}
  }

  function applyLanguage(lang) {
    currentLang = (lang === 'zhHk') ? 'zhHk' : 'en';
    document.documentElement.lang = (currentLang === 'zhHk') ? 'zh-HK' : 'en';

    const d = dict();
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (d[key] !== undefined) el.textContent = d[key];
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      const key = el.getAttribute('data-i18n-html');
      if (d[key] !== undefined) el.innerHTML = d[key];
    });

    document.getElementById('btn-lang').textContent = d.btnLangLabel;
    // Smart Studio link: point Traditional Chinese readers directly to the HK Traditional Studio!
    const launchBtn = document.getElementById('btn-launch-studio');
    if (launchBtn) {
      launchBtn.setAttribute('href', currentLang === 'zhHk' ? '../zh-hk/' : '../');
    }

    renderInspector(currentZone);
    updateChecklistUI();

    try {
      localStorage.setItem(STORAGE_LANG_KEY, currentLang);
    } catch (_) {}
  }

  function applyTheme(theme) {
    const t = (theme === 'dark') ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('btn-theme').textContent = (t === 'dark') ? '☀' : '☾';
    try {
      localStorage.setItem(STORAGE_THEME_KEY, t);
    } catch (_) {}
  }

  function init() {
    // 1. Determine initial language (?lang=zh-hk / ?lang=zh / saved / default English)
    const params = new URLSearchParams(window.location.search);
    const qLang = (params.get('lang') || '').toLowerCase();
    let initialLang = 'en';
    if (qLang === 'zh-hk' || qLang === 'zh' || qLang === 'hk') {
      initialLang = 'zhHk';
    } else if (qLang === 'en') {
      initialLang = 'en';
    } else {
      try {
        const savedLang = localStorage.getItem(STORAGE_LANG_KEY);
        if (savedLang === 'zhHk' || savedLang === 'en') initialLang = savedLang;
      } catch (_) {}
    }

    // 2. Determine initial theme (default warm studio paper light for reading)
    let initialTheme = 'light';
    try {
      const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);
      if (savedTheme === 'dark' || savedTheme === 'light') initialTheme = savedTheme;
    } catch (_) {}
    applyTheme(initialTheme);

    // 3. Load saved checklist state
    loadChecklistState();
    applyLanguage(initialLang);

    // 4. Bind header controls
    document.getElementById('btn-lang').addEventListener('click', () => {
      applyLanguage(currentLang === 'en' ? 'zhHk' : 'en');
    });
    document.getElementById('btn-theme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    // 5. Hero role CTAs jump straight to the matching workflow tab
    document.getElementById('cta-student').addEventListener('click', () => {
      selectWorkflowPath('path-a');
    });
    document.getElementById('cta-instructor').addEventListener('click', () => {
      selectWorkflowPath('path-c');
    });

    // 6. Interactive Canvas & Floor Plan Inspector
    document.querySelectorAll('.surface-zone, .plan-wall').forEach(el => {
      const activate = () => renderInspector(el.dataset.zone);
      el.addEventListener('click', activate);
      el.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activate();
        }
      });
    });

    // 7. Workflow path tabs
    document.querySelectorAll('.path-tab').forEach(tab => {
      tab.addEventListener('click', () => selectWorkflowPath(tab.dataset.path));
    });

    // 8. Copyable Textport command buttons
    document.querySelectorAll('.btn-copy').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-copy') || '';
        const markCopied = () => {
          btn.classList.add('copied');
          btn.textContent = dict().btnCopied;
          setTimeout(() => {
            btn.classList.remove('copied');
            btn.textContent = dict().btnCopy;
          }, 1800);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(markCopied).catch(() => {});
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); markCopied(); } catch (_) {}
          ta.remove();
        }
      });
    });

    // 9. Checklist interactions
    document.querySelectorAll('#check-items input[type="checkbox"]').forEach(cb => {
      cb.addEventListener('change', updateChecklistUI);
    });
    document.getElementById('btn-reset-checklist').addEventListener('click', () => {
      document.querySelectorAll('#check-items input[type="checkbox"]').forEach(cb => {
        cb.checked = false;
      });
      updateChecklistUI();
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
