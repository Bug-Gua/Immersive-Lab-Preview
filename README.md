# Immersive Lab 4K Preview Studio · HKBU AVA121 TouchDesigner Toolkit

> 专为 **香港浸会大学视觉艺术院沉浸式实验室（HKBU AVA Kai Tak Campus · AVA121）** 打造的零安装 Web 3D 空间预览器与 **TouchDesigner Non-Commercial（免费版 `1280 × 1280` 限制）完整工作流工具集**。
>
> **Room Specs:** `10.5 × 6.0 × 3.5 m` · **5 Projection Surfaces** (4 Walls + Floor, No Ceiling) · **Active Canvas:** `3840 × 5400` (20.7 MP) · **Sweet Spot:** `(0, 1.5, 0) m`

---

## 在线入口与交互式教程 (Live Pages)

| 入口 | 在线地址 | 适用对象与语言 |
| :--- | :--- | :--- |
| **交互式完整工作流教程 (Tutorial)** | **https://bug-gua.github.io/Immersive-Lab-Preview/tutorial** | 面向普通学生与首次授课教师（**English / 繁體中文（香港）双语**） |
| **3D 预览工作室（主站）** | **https://bug-gua.github.io/Immersive-Lab-Preview/** | English（默认）/ 简体中文切换 |
| **3D 预览工作室（香港繁体版）** | **https://bug-gua.github.io/Immersive-Lab-Preview/zh-hk/** | English（默认）/ 繁體中文（香港）切换 |
| **TD 单文件脚本下载** | [`td/immersive_lab_toolkit.py`](td/immersive_lab_toolkit.py) | 零第三方依赖，兼容 TD 2022 / 2023 / 2025（Win & macOS） |

> 浏览器打开即可使用，亦支持下载后**双击本地 `index.html`（`file://` 离线运行）**，或在实验室无外网 `vCave` 局域网中由 TouchDesigner 内置 `Web Server DAT` 直接托管。

---

## 为什么需要这套工具？（解决免费版 TD 的核心痛点）

大多数学生在个人电脑上使用的是 **TouchDesigner Non-Commercial（免费版）**，其核心限制是对**每一个 TOP 节点按原比例独立封顶至 `1280 × 1280`**。这会导致实验室原有模板在学生电脑上直接失效：

| 节点 | 实验室原生分辨率 | 免费版被强制封顶后 | 实际缩放比 | 直接后果 |
| :--- | :--- | :--- | :--- | :--- |
| `canvas` | `3840 × 5400` | **`910 × 1280`** | `23.7%` | 总画布宽度仅剩 `910 px` |
| `Floor` | `3840 × 2160` | **`1280 × 720`** | `33.3%` | 比 `canvas` 更宽，左右两侧被直接裁切 |
| `Front` / `Back` | `3840 × 1080` | **`1280 × 360`** | `33.3%` | 原像素偏移 `-2160` / `-3240` 远超画布，**整面墙移出画面消失** |
| `Left` / `Right` | `1920 × 1080` | **`1280 × 720`** | `66.7%` | 原像素偏移 `-4320` 远超画布，**整面墙移出画面消失** |

除此之外，即使强行缩小预览，学生也难以在 2D 平面上判断**真实三维空间透视**、**前/后墙 `18.5%` 像素纵向拉伸变形**以及**左墙门洞（`0.9 × 2.1 m`）遮挡**。

---

## 核心功能架构

### 1. 零安装 Web 3D 4K 实验室预览器（`index.html`）
基于原生 HTML5 / WebGL（内置本地 Three.js，无 CDN 离线可用），完全不受 TD `1280` 分辨率限制，提供三种工作流模式：

* **模式 1 · `5-Surface Control`（5 面独立控制 — 无需打开 TD）**
  * 直接拖入 5 个原生 4K 视频或图片（文件名包含 `floor`、`front`、`back`、`left`、`right` 时自动匹配归位）。
  * **等比自适应防变形**：提供 **`Fit (Ratio)`（默认，保持原比例居中适应物理墙面）**、`Cover (Crop)` 与 `Stretch` 三种适配模式；无论横屏或竖屏素材，均实时显示实际物理覆盖米数，并在拉伸模式下自动警告前/后墙 `3:1` 畸变风险。
  * **多视频同播与独立音频**：进度条自动适配**已上传的最长视频时长**，每面墙均提供独立**声音/静音开关**。
  * **防卡顿安全上限**：单视频 `≤ 600 MB`、五面总计 `≤ 3.0 GB`、单视频时长 `≤ 15 分钟 (900s)`、单张图片 `≤ 50 MB`。
* **模式 2 · `TouchDesigner Live`（TD 实时低延迟联调）**
  * 通过本机 `ws://127.0.0.1:9980`（自动支持 `HTTP` 二进制回退协议）与 TouchDesigner 实时联动。
  * **零阻塞异步 GPU DMA + 后台多线程 OpenCV 编码**：使用 `numpyArray(delayed=True)` 异步显存回读与后台独立线程 C++ `cv2.imencode`，在 TD 主线程几乎零阻塞，支持 **最高 `45 fps`** 流畅同步。
  * **三档 MCU 宏块无接缝画质切换**：`Fast 640×880` / `Balanced 800×1120`（默认）/ `HD 960×1280`，全部分墙边界严格对齐 `16×16` JPEG 宏块，杜绝墙角串色。
  * **按需抓取真 4K `3840 × 5400` 超分定格帧**：一键冻结并拼出 pixel-for-pixel 的 `2073 万像素` 房间画面，放大检查文字与边缘细节。
* **模式 3 · `Full Atlas / 360°`（整张总画布 / 360° 全景预演）**
  * 导入已拼好的 `3840 × 5400` 竖幅总图/视频，或直接导入 `2:1` 等距柱状 `360°` 全景图/视频，从甜点位 `(0, 1.5, 0)` 实时球面投射至五面墙（支持 `360° Yaw` 水平旋转与声音/静音切换；单视频上限放宽至 **`≤ 3 GB`** / `≤ 15 分钟`）。
* **空间诊断与一键无损导出**
  * **5 组预设视角**：`3D Orbit`（外部鸟瞰）、`Sweet Spot`（甜点位 `(0, 1.5, 0)`）、`Entrance`（左墙入口 `(-4.55, 1.5, 0)` 正对右墙中心）、`Side Audience`（侧边观众）与 **`Unfold 3840×5400`**（平滑展开动画）。
  * **第一人称漫游与雷达瞬移**：支持 `WASD` 走动、鼠标拖拽环视及右下角平面雷达点击瞬移。
  * **实验室辅助线**：左墙门洞（`0.9 × 2.1 m`）、`1.7 m` 观众比例柱、5 台甜点位相机视锥、跨墙角对齐网格与 `3.5 m` 无天花边界。
  * **一键导出 `3840 × 5400` PNG**：免费版学生可直接将网页合成画面（自动完成非方像素预校正）或 TD 16 分块超分帧导出为实验室标准 `3840 × 5400` 无损 PNG。

### 2. 双授权自适应 TD 工具包（`td/immersive_lab_toolkit.py`）
* **同一份 `.toe` 通吃免费版与实验室电脑**：在 `/project1` 内利用 TD 原生 **`licenses.isNonCommercial`** 与 **`licenses.type`** 驱动所有槽位及归一化 `GLSL Multi TOP` (`combine_glsl`)：
  * **学生免费版电脑打开**：自动切换为无警告、等比对齐的 `910 × 1280` 预览，零红叉、零黄叹号。
  * **带回 AVA121 实验室工作站（Educational / Commercial / Pro 授权）打开同一份 `.toe`**：**无需任何手动修改**，5 个槽位与 `out1` 自动展开为完整 **`3840 × 5400`** 原生投影输出！
* **`lab-3d` 16 分块离轴视锥真 4K 超分引擎**：
  * **100% 不修改 `CaveConfigParser`**，确保实验室硬件畸变与融合完全兼容。
  * 内置 `fast_rig`（1:1 匹配串流分辨率的 1x AA 轻量化实时相机组）与 `superres_rig`（平时 `allowCooking = False` 零占用的 16 台 `tdu.Matrix.projectionFrustum` 非对称子视锥相机，每块 `≤ 1280×1080`，完全合规）。
* **零工程污染与零展演开销**：运行态线程/队列隔离在纯内存模块变量中（`Ctrl + S` 保存 `.toe` 零 `pickle` 警告）；当无浏览器连接时，`ImmersiveLabBridge` 每帧耗时为 **`0.000 ms`**，正式展演（`F1`）无需删除。

---

## 分角色快速上手指南

> 更详尽的图文步骤与互动检查清单请访问在线双语教程：**https://bug-gua.github.io/Immersive-Lab-Preview/tutorial**

### 路径 A：授课教师首次备课（一次打包，全班零配置）
1. 从课程资料下载官方 `lab-2d.toe` 与 `lab-3d.toe`，并将本仓库的 [`td/immersive_lab_toolkit.py`](td/immersive_lab_toolkit.py) 复制到同一目录。
2. 用 TouchDesigner 打开 `lab-2d.toe`，按 `Alt + T`（macOS 为 `Opt + T`）打开 Textport，运行：
   ```python
   exec(open(project.folder + '/immersive_lab_toolkit.py', encoding='utf-8').read())
   ```
3. 按 `Ctrl + S` 保存 `.toe`（对 `lab-3d.toe` 重复一次）。
4. 将保存后的 `.toe` 分发给学生——学生打开后只需选中 `/project1/ImmersiveLabBridge`，在参数面板点击 **`Open 3D Web Preview`** 即可直接进入 3D 联调。

### 路径 B：学生纯视频 / 图片 / 360° 空间预演（无需安装 TD）
1. 用 **Chrome 或 Edge** 打开 [在线 3D 预览工作室](https://bug-gua.github.io/Immersive-Lab-Preview/)（或 [香港繁体版](https://bug-gua.github.io/Immersive-Lab-Preview/zh-hk/)）。
2. 在 **`1 · 5-Surface Control`** 批量拖入 5 面素材（或在 **`3 · Full Atlas / 360°`** 导入整图/360°全景）。
3. 切换 **`Entrance`**（入口处）与 **`Sweet Spot`**（甜点位）视角，开启 **`Left-Wall Door`** 与 **`1.7m Visitor`** 检查构图与门洞遮挡。
4. 点击右上角 **`Export 3840×5400 PNG`** 验证或导出合成底图。

### 路径 C：学生在现有 TouchDesigner 工程中实时联调
1. 打开你的 `lab-2d.toe` 或 `lab-3d.toe`，按 `Alt + T`（macOS 为 `Opt + T`）执行：
   ```python
   exec(open(r'你的路径/immersive_lab_toolkit.py', encoding='utf-8').read())
   ```
2. 点击 `/project1/ImmersiveLabBridge` 参数页的 **`Open 3D Web Preview`**（或在网页切换到 **`2 · TouchDesigner Live`** 点击 **`Connect TD`**，默认 `127.0.0.1 : 9980`）。
3. 根据场景复杂度切换 `Fast 640×880` / `Balanced 800×1120` / `HD 960×1280` 与 `Stream FPS`；需要检查精细像素时点击 **`Capture True 4K 3840×5400 Snapshot`**。

---

## AVA121 房间几何与画布规格速查表

| 投影面 (Surface) | 真实物理尺寸 | 投影视口像素 (`3840×5400` 坐标) | 平面素材推荐尺寸 | 注意事项 |
| :--- | :--- | :--- | :--- | :--- |
| **Floor** (地面) | `10.5 × 6.0 m` | `3840 × 2160` `(0, 0)` | `3840 × 2160`（半尺寸 `1920 × 1080`） | 近似方像素（观众站立会在地面投下阴影） |
| **Front** (前墙) | `10.5 × 3.5 m` | `3840 × 1080` `(0, 2160)` | **`3840 × 1280`**（半尺寸 **`1920 × 640`**） | 物理比例 **3:1**；若以 `3840×1080` 拉伸铺满会被拉高 **18.5%** |
| **Back** (后墙) | `10.5 × 3.5 m` | `3840 × 1080` `(0, 3240)` | **`3840 × 1280`**（半尺寸 **`1920 × 640`**） | 同前墙，平面素材须按 **3:1** 制作或使用 `Fit` |
| **Left** (左墙·含门) | `6.0 × 3.5 m` | `1920 × 1080` `(0, 4320)` | `1920 × 1080`（半尺寸 `960 × 540`） | 入口门（`0.9 × 2.1 m`）位于投影区内，展演时请关门 |
| **Right** (右墙) | `6.0 × 3.5 m` | `1920 × 1080` `(1920, 4320)` | `1920 × 1080`（半尺寸 `960 × 540`） | 进门正对的第一视觉焦点 |

> **实验室上机重要提示（`3840 × 5400` vs Windows `3840 × 6480`）：**
> AVA121 实验室工作站的 Windows 显示设置中，多路投影拼出的系统屏幕为 `3840 × 6480`（设为 Windows 主显示器），其中有效投影面积为顶部的 **`3840 × 5400`**，底部的 `3840 × 1080` 在物理房间内无对应投影面（无天花板）。
> * 若使用非模板播放器投放 `3840 × 5400` 内容，请务必**顶部对齐 `(0, 0)`**，切勿拉伸铺满 `3840 × 6480`。
> * 若软件弹窗掉进房间投影屏，请勿走进房间点击，直接按 **`Win + 方向键`** 将窗口移回操作台显示器。

---

## 常见问题排查 (FAQ)

* **Safari 打开在线 GitHub Pages 无法连接本地 TD (`127.0.0.1:9980`)？**
  Safari 禁止 `https://` 页面访问本地 `ws://127.0.0.1`。请改用 **Chrome / Edge**，或直接打开 `http://127.0.0.1:9980`（由 TD 内置服务器本地托管网页）。
* **重度 3D 场景下网页同步不够流畅？**
  确认下方状态栏已显示 `Async DMA`（如未显示，请重新下载并在 TD 中执行新版 [`immersive_lab_toolkit.py`](td/immersive_lab_toolkit.py)），并将串流分辨率切换至 **`Fast 640×880`**。
* **为什么实时串流是 `800×1120` 而不是实时 4K？**
  实时流为了兼顾学生免费版 TD 的 `1280` 硬上限与高帧率（`30~45 fps`）采用单通道 GPU 打包；需要检验像素级 4K 细节时，点击 **`Capture True 4K 3840×5400 Snapshot`** 即可按需抓取原生 2073 万像素画面。
* **无 TouchDesigner 环境下的本地协议测试：**
  仓库内置了模拟 `ILAB` 二进制 WebSocket/HTTP 协议的 Python 服务（仅需 Pillow）：
  ```bash
  python3 tools/mock_td_server.py --port 9980
  ```
  随后在浏览器打开 `http://127.0.0.1:9980/?autoconnect=1` 即可完整测试实时推流与 16 分块 4K 超分拼接。

---

## 仓库目录与多分支部署结构

```text
Immersive-Lab-Preview/
├── index.html                      # 3D Web 预览工作室主入口
├── css/studio.css                  # 深/浅双主题工作室样式系统
├── js/
│   ├── vendor/three.min.js         # 本地打包 Three.js（支持 file:// 离线打开）
│   ├── lab-config.js               # AVA121 几何规格、媒体上限与双语词典
│   ├── room-engine.js              # Three.js 3D 房间、等比 Fit / 360° Shader 与 4K PNG 导出引擎
│   ├── td-bridge-client.js         # WebSocket / HTTP 双传输 ILAB 二进制客户端
│   └── app.js                      # 交互逻辑、音视频同步与状态管理
├── tutorial/                       # 独立交互式双语教程页（/tutorial）
│   ├── index.html                  # English / 繁體中文（香港）完整工作流指南
│   ├── tutorial.css                # 教程页响应式排版与图解样式
│   └── tutorial.js                 # 双语切换、交互式房型画布图解、路径切换与行前清单
├── td/immersive_lab_toolkit.py     # TouchDesigner 单文件双授权修复 + 异步推流 + 16分块超分脚本
├── tools/mock_td_server.py         # 本地模拟 TD 推流测试服务器
└── .github/workflows/deploy-pages.yml  # 自动同步构建 main (/, /tutorial) 与 zh-hk (/zh-hk/)
```
