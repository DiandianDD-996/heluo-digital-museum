# 河洛数字博物馆：全量视听跃升（P0 + P1 + P2）可执行契约型执行计划

> **文档状态**：规划定稿（只读调研编制，待用户拍板 Gate S 主观决策点与基线封存后进入编码）  
> **编制日期**：2026-12-19  
> **目标范围**：全量覆盖 P0（核心光影与点云质变）+ P1（离线语音导览、石板独立法线、全交互声学与空间声像、CC0 真采样 Foley / 实时 IR / 空气底噪、3 档策展打光预设）+ P2（音频驱动呼吸、合法手势首次开馆锚点、海报动态微循环与首页丁达尔微视差、放大镜光学统一与极微落尘、长文 Scrollytelling、R5 立体声展宽再母带）  
> **关联需求**：`F-01`、`F-03`、`F-05`、`F-12`、`F-14`、`A-01`、`A-02`、`N-03`、`N-06`（不扩展第一版业务边界，不改后端 API/表结构）  
> **事实来源**：[AGENTS.md](../../AGENTS.md)、[PROJECT_STATUS.md](../../PROJECT_STATUS.md)、[需求追踪表](../01-requirements-traceability.md)、[Heluo Editorial 3.0 规范](../../design.md)、[ADR-011](../decisions/ADR-011-music-r4-eastern-accents-and-aac-delivery.md)、[青铜鼎发现体验方案](./2026-12-13-bronze-ding-discovery-experience.md)、[v5.6 母版来源](../../assets/models/bronze-ding/source/heluo-bronze-ding-v5.6-SOURCE.md)

---

## 1. 基线核实与前置门禁（Track 0 实锤事实）

本节所有数据均于 `2026-12-19` 在当前工作区直接只读实测核验，**不得依赖历史聊天记忆**。

### 1.1 Git 工作区风险与强制基线封存门禁

- **当前分支**：`codex/feat-frontend-style-upgrade-v4`（当前 `HEAD`：`f72198a Merge pull request #9 from DiandianDD-996/codex/fix-ci-failures`）。
- **未提交改动实测**：`git status --porcelain` 共 **`110` 项**（`91` 项已修改/删除文件 + `19` 项未跟踪文件/目录），涵盖前端样式升级 Track 0–6、青铜鼎 `v5.6` Blender 母版与发现体验增量、`docs/promo/` 等。
- **强制前置门禁（Track 0.1）**：
  1. **严禁**在当前 110 项未提交脏工作区上直接并行派发多条视听升级泳道，否则会导致 diff 混杂、无法回滚且破坏既有 Track 0–6 / `v5.6` 交付成果。
  2. 编码启动前，必须由用户审阅当前 `git diff` 并显式批准**二选一**基线封存策略：
     - **策略 1（推荐）**：经用户确认后，按模块在 `codex/feat-frontend-style-upgrade-v4` 执行常规 `git commit` 留档（或先拆分为「前端样式 Track 0–6」与「青铜鼎 v5.6 发现体验」两笔提交），再从干净 `HEAD` 创建封存标签/备份分支 `codex/backup-2026-12-19-pre-av-upgrade` 及本次开发主分支 `codex/feat-audiovisual-upgrade`。
     - **策略 2（暂缓提交）**：若用户暂不希望向原分支提交，先创建隔离快照分支保存当前 110 项改动并基于其新建 `codex/feat-audiovisual-upgrade`，原分支保持不动。
  3. 基线封存完成后，使用 **`git worktree`** 为三条可并行泳道物理隔离工作树：
     - `../museum-wt-lane-a` → 分支 `codex/feat-av-lane-a-assets`
     - `../museum-wt-lane-b` → 分支 `codex/feat-av-lane-b-audio`
     - `../museum-wt-lane-c` → 分支 `codex/feat-av-lane-c-render`
  4. 泳道 A/B/C 各自独立通过单测/构建验证后，按序 fast-forward/no-ff 合入 `codex/feat-audiovisual-upgrade`，再在主工作区启动 **泳道 D（单线集成与全站验收）**，最后由 **终局复审（`Neon XHigh` 只读）** 签核。

### 1.2 依赖版本、既定资源预算与本机离线工具链核查

| 维度 | 实测事实 | 对本计划的硬约束 |
| --- | --- | --- |
| Three.js / 前端依赖 | `three: ^0.185.1`（实测 `REVISION: '185'`，原生内置 `AgXToneMapping=6`、`ACESFilmicToneMapping=4`、`NeutralToneMapping=7`）；`gsap: ^3.15.0`、`vue: ^3.5.40`、`vitest: ^4.1.10`、`@playwright/test: ^1.63.0` | **零新增大型第三方依赖**；直接启用 `THREE.AgXToneMapping` |
| 首屏 JS gzip 门禁 | `resource-budget.json` 基线 `77,751 B × 1.05 = 81,638 B`；当前实测 **`78,872 B`**（**仅余 `2,766 B`！**） | **铁律**：`audioSystem.ts` 被 `App.vue` 同步导入，所有新增音频子模块（Foley、IR、空气底噪、语音导览、频谱能量总线、开馆锚点）必须像 `soundSynthesis.ts` 一样通过**动态 `import()` 懒加载**；首屏 JS 净增硬限 `<= +800 B` |
| 首屏 CSS & WOFF2 门禁 | 首屏 CSS 实测 `16,163 B`（基线容限 `51,259 B`，硬顶 `80,000 B`）；WOFF2 子集 `114,304 / 120,000 B` | `StyleTokenIntegrity.spec.ts` 强制全站零未定义 CSS 变量、全站字号 `>= 12px`、4 份路由 CSS 包裹 `@layer views` |
| R4 配乐门禁 | `music-assets-budget.mjs` 强锁 `dist/media/audio/music-r4/` 下 4 首 `.m4a`（`5,001,307 / 6,000,000 B`）及精确 SHA-256 | **绝不挪用 R4 `6 MB` 配额**，也不破坏 `music-r4/`；新增媒体全部入独立目录并建立独立按需资源预算门禁 |
| R4 立体声相关性实测 | `manifest.json` 实测：`home=0.9862`、`reading=0.9938`、`bronze=0.9857`、`jade=0.9814`；根因为 `score-r4.json` 所有事件 `pan ∈ [-0.18, +0.18]` 且 `render.py` L181 采样转单声道 + L360 `width ∈ [0.46, 0.66]` | R5 展宽可精准从 `score-r5-stereo.json` 分声部摆位 + 去相关早期反射 + `width` 放宽入手，不改旋律与 `1.8s` 无缝循环 |
| 已有静态图版与石板底图 | `bronze-ding-{front,side,back,top}.webp` 仅 `6.8/4.7/4.3/3.9 KB`；`v5.6` Blender 预览 PNG 为 `640×760 RGBA`（~535 KB）；`explore-river-map-stone-user-v2.webp` 为 `900×347 RGBA`（`56,316 B`） | 青铜鼎图版直接用 Blender `v5.6` 高清重渲并保持原路径；石板法线/AO 图必须严格匹配 `900×347` 像素对齐 |
| 本机已装离线工具 | **Blender `5.2.0 LTS`**（`C:\Program Files\Blender Foundation\Blender 5.2\blender.exe`）、**FFmpeg `9.1-full_build` / `ffprobe`**、**Python `3.13.14`**（`PIL`、`numpy`、`scipy`、`av`/PyAV、`cv2`、`imageio`、`matplotlib`、`onnxruntime`）、Node `v24.15.0` / pnpm `11.21.0` | 3D 渲染、视频编码、石板法线计算、DSP 音频切片与 AAC 封装本机全部离线可用 |
| 本机缺失缓存/工具（阻断提示） | ① `artifacts/music-audition-2026-09-27/` CC0 WAV 母库当前不在本机（但 `scripts/music-audition/` 脚本与 `manifest.json` 中 51 条 `sourceUrl`+`sha256` 完整留存）；② 本地神经 TTS（`piper`/`sherpa-onnx`/`kokoro`/`torch`）未安装，仅装有机械音色 Windows SAPI5（`Huihui`/`Zira`/`David`）及走微软在线接口的 `edge_tts` | ① Foley / R5 制作需先执行确定性 SHA-256 脚本从固定 GitHub commit 拉取已审计 CC0 样本（断网时触发下方回退预案）；② **语音导览母带来源需用户在 Gate S 拍板**（见 §6 与最终汇报） |

### 1.3 源码短板逐行核实表（以当前代码为准）

| 模块与文件 | 实核行号与当前状态 | 本次升级动作 |
| --- | --- | --- |
| [ThreeExhibitViewer.vue](../../frontend/src/components/ThreeExhibitViewer.vue) | L420 `THREE.NoToneMapping`、`toneMappingExposure = 1`；L431 `RoomEnvironment()`；L613–630 纯色底座无贴图无 AO；L669 深色 `key.intensity = 186`（浅色 `156`）；L848–861 `makeDust` 未接音频能量；L898–900 点云仅读 `rawMaterial.color`，L941 顶点着色器声明了 `attribute vec3 aColor` 但正文完全未使用；L1354–1390 6 秒发现路径未向外发关键帧事件 | P0-1~4、P1-8、P1-10、P2-11 |
| [pointCloudGeometry.ts](../../frontend/src/lib/pointCloudGeometry.ts) | L24–38 `createWorldSamplingSurfaces` 仅提取 `position`，**丢弃了 `uv` 与平滑法线/曲率信息** | P0-4：保留 `uv` 与逐三角形法线曲率权重 |
| [RakingLightViewer.vue](../../frontend/src/components/RakingLightViewer.vue) | L256–299 `sampleStoneOptics` 仅靠照片亮度做多尺度 Sobel + 5px DoG 估算 `normal`/`valley`，色斑易误判为刻痕；全文 0 处音频/波纹回调 | P1-7（独立法线+高度/AO 贴图 + 无损回退）、P1-8（光学反馈事件）、P1-10（预设联动） |
| [audioSystem.ts](../../frontend/src/lib/audioSystem.ts) | L220–269 已有 `sfxBus`/`musicBus`/`ambienceBus`/`duckGain`/`themeFilter`/`spaceFilter` 与 `setFocusDuck`（被 `useLuoshengChat.ts` 调用）、`acquireMusicAnalyser()`（2048 点 FFT）；但无独立 `voiceBus`、无实时共享 `ConvolverNode` 空间总线、无方位声像/距离滤波 API、无语音导览状态机 | P1-6、P1-8、P1-9、P1-10、P2-11 |
| [soundSynthesis.ts](../../frontend/src/lib/soundSynthesis.ts) | L33–99 `ConvolverNode` 仅在 `OfflineAudioContext` 烘焙单一合成混响；L444–491 全部为正弦波/噪声程序合成音 | P1-9：降级兜底保留，主路径优先消费 CC0 真采样干声 + 实时共享分厅 IR |
| [audioScenes.ts](../../frontend/src/lib/audioScenes.ts) | L46–74 全站 14 路由 + 5 内容覆盖均设为 `ambience: null` | P1-9：新增 `roomTone`（无调性空气底噪）与 `reverbRoom`（3 档实时 IR 映射） |
| [HomeView.vue](../../frontend/src/views/HomeView.vue) | L180/202/211 在自动播放未解锁前调用 `playInteraction`/`playTransition`，首访必然静默；L361 `.home-cover__armillary` 未接音频微呼吸；无 LCP 后丁达尔天窗光束 | P2-11、P2-12、P2-13 |
| [ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue) & [useExhibitTourAndAudio.ts](../../frontend/src/composables/useExhibitTourAndAudio.ts) | L438–440 6 秒发现路径完成/关键帧无声学落点与波纹；海报区仅静态 `<img>` 无桌面微循环；无策展语音字幕条与 3 档打光切换入口 | P0-5、P1-6、P1-8、P1-10、P2-12、P2-13 |
| [LightPresetSwitcher.vue](../../frontend/src/components/LightPresetSwitcher.vue) & [lightPreset.ts](../../frontend/src/stores/lightPreset.ts) | `App.vue` L129–133 限制仅 `?debugLights=1` 可见，且 4 档（`celestial`/`luoshui`/`spotlight`/`kintsugi`）未与 3D 灯光/音频联动 | P1-10：收敛升级为前台正式开放的 3 档策展打光预设 |
| [ArtifactLoupeStage.vue](../../frontend/src/components/ArtifactLoupeStage.vue) | L288–333 `.loupe-lens` 仅单层细框与十字线，缺少黄铜倒角环、游标刻度与凸镜光学质感 | P2-14 |
| [artifactAwaken.ts](../../frontend/src/directives/artifactAwaken.ts) & [particleSystem.ts](../../frontend/src/lib/particleSystem.ts) | L66–68 `particleBudget()` 硬编码返回 `0`，`particleSystem.ts` 处于完全休眠态 | P2-14：仅桌面 `full` 档位审慎恢复 4–6 颗温润落尘 |
| [ContentDetailView.vue](../../frontend/src/views/ContentDetailView.vue) | L522–583 `detail-aside` 仅有目录与静态说明，长文滚动时缺少器物局部推镜联动 | P2-15：原生 `IntersectionObserver` + CSS 焦框 Scrollytelling |

---

## 2. 总体架构与执行拓扑

```mermaid
flowchart TD
  T0["Track 0: 基线封存(需用户确认) + Worktree 隔离 + 环境核对"] --> GateS["Gate S: 主观审美小样闸门 (用户亲眼/亲耳签核)"]

  GateS -->|"小样通过"| Fork{"并行分发 (严格零文件重叠)"}
  GateS -.->|"小样退回"| T0Fix["微调参数/替换声源后重审小样"]
  T0Fix --> GateS

  Fork --> LaneA["泳道 A · 离线资产制作 (Helium High)<br/>高清图版/石板法线AO/Foley/IR/底噪/语音/海报循环/R5母带/独立预算门禁"]
  Fork --> LaneB["泳道 B · 音频引擎核心 (Helium XHigh)<br/>voiceBus/实时IR/Foley池/空气底噪/语音字幕机/空间声像/低频包络/开馆锚点"]
  Fork --> LaneC["泳道 C · 独立渲染组件 (Helium XHigh)<br/>AgX光影/程序化穹顶PMREM/底座微纹理AO/真实纹饰点云/石板贴图Shader/统一放大镜"]

  LaneA --> Merge["合入集成分支 codex/feat-audiovisual-upgrade"]
  LaneB --> Merge
  LaneC --> Merge

  Merge --> LaneD["泳道 D · 单线集成与全站验收 (Helium XHigh -> 文档 High)<br/>视图接线/3档策展光预设/字幕条/开馆锚点/Scrollytelling/全量单测与隔离MySQL E2E/同步文档"]
  LaneD --> Review["终局复审 (Neon XHigh · 严格只读)<br/>无源码视听走查 + git diff 审查 + 未验证项核对"]
  Review -->|"0 P0 / 0 P1"| Ready["停在提交前 · 交付用户确认 git commit"]
```

### 串并行纪律
1. **严格串行前置**：`Track 0`（基线封存 + 环境核对）→ `Gate S`（最小审美小样签核）。**未通过 Gate S 前，严禁批量生产全部语音导览、全套 Foley 或 R5 全量重渲。**
2. **严格并行中段**：`泳道 A`（离线资产）、`泳道 B`（音频引擎）、`泳道 C`（独立渲染组件）在 3 个独立 `git worktree` 中并行开发，**文件交集为 `∅`**，且三条泳道各自均可独立通过 `corepack pnpm typecheck` 与各自模块的 `vitest` 单测。
3. **严格单线收口**：`泳道 D` 等待 A/B/C 全部合并后单线接线，统一处理 `App.vue`、`ExhibitDetailView.vue`、`HomeView.vue`、`ContentDetailView.vue`、`useExhibitTourAndAudio.ts`、`AcousticRuler.vue`、`AudioControl.vue`、`LightPresetSwitcher.vue`、样式、i18n、`package.json` 及文档更新。

---

## 3. 明确不做与不可回退的硬边界

| 类别 | 硬边界（违反即视为 P0 阻塞） |
| --- | --- |
| 后端与数据库 | **不修改**任何 `backend/**` Java 代码、公开/后台 API 契约、数据库表结构或 Flyway 迁移（`V35` 之后不新增迁移）。青铜鼎运行中 GLB 仍沿用已签核的 `v5.5` 双档模型（`5.21 MB` / `837 KB`）；如未来确需换 GLB，须另立 ADR 豁免 |
| 外部云服务红线 | 前端运行时**零外部 API、零云端 TTS、零未批准 CDN、零新增遥测上传**。所有语音、Foley、IR、空气底噪、贴图、循环短片均为自托管静态资产 |
| 历史与考古事实边界 | 语音导览文稿与字幕严格遵守 `2026-12-13` 计划红线：青铜鼎仅解说当前数字模型可见的器形与视角遮挡，**不臆造原器断裂、铸造工艺或年代结论，不宣称色泽代表原器**；图纹石板明确标注原创概念数字展项；配乐/Foley 明确声明 CC0 现代采样编排，**不宣称古代礼乐复原** |
| 听觉与动效礼仪 | ① **默认首次访问绝对静音**，未获得合法用户手势前不创建 `AudioContext`、不发任何音频/语音网络请求；② `prefers-reduced-motion: reduce` 下禁掉音频驱动呼吸、海报微循环、粒子落尘、相机插值（直接切机位）、Scrollytelling 缩放；③ `forced-colors` 下高对比焦点环与控件边界完整可见；④ 无 WebGL、加载失败或断网时全部优雅降级至高清静态图版与纯文字字幕，零白屏、零未捕获异常；⑤ 移动端竖屏滑动（`pan-y`）与双指缩放优先级不可回退，交互热区 `>= 44×44px` |
| 既有预算门禁锁定 | ① 不可调高 `frontend/scripts/resource-budget.json` 的 `initialJsGzipBytes` (`77,751`) 或 `maxGrowthRatio` (`1.05`)；② 不可调高 `bundle-budget.mjs` 的 WOFF2 上限 `120,000 B` 或 CSS 上限 `80,000 B`；③ 不可修改或挤占 `frontend/public/media/audio/music-r4/` 与 `music-assets-budget.mjs` 的 `6,000,000 B` 配乐配额；④ 不可在 `src/**/*.{css,vue}` 中引入 `<12px` 字号或未定义 CSS 变量 |
| Git 安全禁令 | 任何执行会话未经用户明确确认，**严禁**执行 `git commit`、`git push`、`git reset --hard`、覆盖历史提交或删除 `v5.5` / CMA CC0 原始参考文件 / `music-r4` 生产文件 |

---

## 4. 新增独立按需资源预算表与门禁脚本设计

所有新增媒体均为**按需懒加载**（零首屏阻塞），由泳道 A 新建的独立配置文件 `frontend/scripts/audiovisual-budget.json` 与校验脚本 `frontend/scripts/audiovisual-assets-budget.mjs` 强制门禁，并在泳道 D 中挂载到 `frontend/package.json` 的 `"budget:audiovisual"` 及构建检查链路中。

| 资源类别 | 目标存放路径 | 交付格式与编码参数 | 单项预算上限 | 懒加载触发时机 | 降级策略 | 版权/SHA-256 记录 |
| --- | --- | --- | ---: | --- | --- | --- |
| 1. 博物馆穹顶 PMREM | 默认纯代码 `museumDomeEnvironment.ts`（备选 `public/media/exhibits/env/museum-dome.hdr`） | 默认 0 B 程序化光棚（备选 16-bit half-float `512×256` HDR） | **0 B**（备选 `<= 280,000 B`） | 启动 3D 展柜初始化时 | 备选 `.hdr` 失败回退程序化光棚 | 若用 `.hdr`，记入 `heluo-bronze-ding-v5.6-SOURCE.md` |
| 2. 青铜鼎高清对照图版 | `frontend/public/media/exhibits/views/bronze-ding-{front,side,back,top}.webp` 及 `-thumb.webp` | WebP quality 84–88；大图 `960×720`（或 `800×950` 统一纵横比），缩略图 `240×180` | **8 张合计 `<= 420,000 B`**（大图单张 `<= 85 KB`，缩略图 `<= 20 KB`） | 进入青铜鼎详情或图版进入视口（`loading="lazy"`） | 浏览器原图加载失败保留 alt 文案 | `heluo-bronze-ding-v5.6-SOURCE.md`（沿用 CMA 1962.281 CC0 派生声明） |
| 3. 图纹石板法线与高度/AO 图 | `frontend/public/media/exhibits/stone/` | `river-map-stone-normal.webp`（无损/近无损 `900×347` RGB）、`river-map-stone-relief-ao.webp`（无损/近无损 `900×347` RGBA：R=Height, G=AO, B=Valley, A=Mask） | **2 张合计 `<= 650,000 B`** | 进入 EXHIBIT 02 斜射光展柜且 WebGL 初始化成功时 | 缺失/加载失败自动回退既有单图 Sobel 算法 | `assets/exhibits/river-map-stone/SOURCE.md` + `public/media/exhibits/stone/SOURCES.md` |
| 4. CC0 真采样 Foley 干声库 | `frontend/public/media/audio/foley/` | 12–14 条干声单声道 AAC-LC `.m4a`（64 kbps, 44.1 kHz mono, `+faststart`, 每条 `0.10–1.20s`, 峰值 `<= -3 dBTP`, 零削波） | **全套合计 `<= 220,000 B`** | 用户首次开启声音且 `sfxEnabled=true` 后按组懒加载 | 任意片段失败/断网回退 `soundSynthesis.ts` | `foley/manifest.json` + `CREDITS.md` + 双 CC0 许可副本 |
| 5. 实时分厅 IR 脉冲响应 | `frontend/public/media/audio/ir/` | 3 档立体声短 IR `.m4a`（`corridor` 1.35s / `bronze-darkroom` 1.85s / `catalog-nearfield` 0.65s；96 kbps stereo, 44.1 kHz，归一化防增益跳变） | **3 档合计 `<= 180,000 B`** | 用户开启声音并首次进入对应展厅分类时按需解码缓存 | 弱端/失败时直通干声总线，零报错 | `ir/manifest.json` + `CREDITS.md`（程序化合成/CC0 声学参数） |
| 6. 无调性展厅空气底噪 | `frontend/public/media/audio/ambience/` | 3 段 `16–20s` 无缝余弦折叠循环 AAC-LC `.m4a`（48 kbps stereo, 44.1 kHz，严格无调性粉红/褐噪整形，响度 `-40 ± 2 LUFS`） | **3 段合计 `<= 360,000 B`** | 用户开启声音且「展厅底噪」开关为开时按当前路由懒加载 | 加载失败静默跳过，不影响配乐 | `ambience/manifest.json` + `CREDITS.md` |
| 7. 离线策展人语音导览 | `frontend/public/media/audio/narration/` | 单声道 AAC-LC `.m4a`（48 kbps, 24 kHz 或 44.1 kHz mono, `+faststart`, 响度 `-16.5 ± 1.5 LUFS`, 峰值 `<= -2 dBTP`）+ `manifest.json` 同步字幕 cues（中英各 8 段） | **全量合计 `<= 3,200,000 B`**（单段 `<= 260 KB`） | **仅在用户显式点击「语音导览」播放按钮时**按单段懒加载 | 无预录或断网自动切换「无声同步字幕卡」模式 | `narration/manifest.json` + `CREDITS.md`（注明录制/生成方式与审校签核人） |
| 8. 桌面海报动态光影微循环 | `frontend/public/media/exhibits/loops/` | `bronze-ding-poster-loop.mp4`（H.264 High/Main `yuv420p`, `960×540` 或 `1024×576`, `24 fps`, `6.0s` 无音轨 `-an`, `+faststart`, 首尾无缝循环） | **单片 `<= 1,200,000 B`** | 仅桌面 `>= 1024px`、`performanceTier='full'`、非 `saveData`、非 `reduced-motion`，且在静态海报图完成首屏渲染后延迟懒加载 | 移动/弱网/省流/减弱动效/解码失败均显示静态 `coverImageUrl` | `loops/manifest.json` + `loops/SOURCES.md` + `heluo-bronze-ding-v5.6-SOURCE.md` |
| 9. R5 展宽配乐（独立门禁，Gate S-R5 签核后启用） | `frontend/public/media/audio/music-r5/`（签核前不替换 `music-r4/`） | 4 首 AAC-LC `.m4a`（96 kbps, 44.1 kHz stereo, `1.8s` 无缝循环，`monoCorrelation ∈ [0.62, 0.84]`，单声道折叠损耗 `<= 1.2 dB`） | **沿用 `<= 6,000,000 B`**（替换态而非叠加） | 同 ADR-011：用户手势开启声景后流式加载 | 一键切回 `/media/audio/music-r4/` | `music-r5/manifest.json` + `CREDITS.md` + `ADR-015` |

### 独立校验脚本 `frontend/scripts/audiovisual-assets-budget.mjs` 必须校验项
1. 逐目录检查 `dist/media/...` 存在性与允许扩展名白名单（禁止混入未压缩 `.wav`/`.png` 大原件，除经批准的特殊无损贴图外一律 `.webp`/`.m4a`/`.mp4`）。
2. 逐文件验证字节数、分类总预算上限与 `manifest.json` 中记录的 **SHA-256 哈希精确一致**。
3. 校验每类目录必须配套存在 `CREDITS.md` 或 `SOURCES.md`（CC0 目录须含许可全文）。
4. 校验 `narration/manifest.json` 中每段字幕 `cues` 时间轴单调递增、`endMs > startMs`、`endMs <= durationMs + 150`、文本非空，且禁用词扫描（不包含未审校考古臆断词）。
5. 校验 `stone/` 两张贴图宽高于 `manifest.json` 声明一致（`900×347`）。

---

## 5. 跨模块接口与数据结构契约（TypeScript / JSON Schema 级别）

> **跨泳道铁律**：以下类型签名、事件名与 JSON Schema 为 **泳道 A / B / C / D 之间的硬接口契约**。任何泳道未经同步修订本节不得擅自更名字段或改变语义。

### 5.1 离线语音导览 `manifest.json` 契约（泳道 A 产出，泳道 B 消费）

文件路径：`frontend/public/media/audio/narration/manifest.json`

```ts
export type NarrationLocale = 'zh-CN' | 'en-US'

export type NarrationClipId =
  | 'ding-discovery'
  | 'ding-ear'
  | 'ding-motif'
  | 'ding-feet'
  | 'stone-raking'
  | 'artifact-bronze-ding'
  | 'artifact-jade-bi'
  | 'artifact-water-bird'

export interface NarrationSubtitleCue {
  /** 毫秒起止时间，必须满足 0 <= startMs < endMs <= durationMs + 150 */
  startMs: number
  endMs: number
  /** 单屏可读短句，建议中文 <= 28 字 / 英文 <= 88 字符 */
  text: string
  /** 可选：与 3D 视图或章节高亮联动的语义锚点 */
  anchor?: 'side' | 'reveal' | 'back' | 'ear' | 'motif' | 'feet' | 'raking' | 'rubbing'
}

export interface NarrationTrackEntry {
  id: NarrationClipId
  locale: NarrationLocale
  /** 所属路由目标标识，如 'exhibit:heluo-bronze-ding-3d' 或 'artifact:river-map-jade-bi' */
  targetKey: string
  title: string
  /** 相对站点根目录的音频路径；允许为空字符串以显式声明“仅字幕降级条目” */
  url: string
  mimeType: 'audio/mp4'
  bytes: number
  sha256: string
  durationMs: number
  integratedLufs: number
  truePeakDbtp: number
  /** 事实边界签核摘要，确保未臆造考古结论 */
  editorialBoundaryNote: string
  cues: NarrationSubtitleCue[]
}

export interface NarrationManifest {
  schemaVersion: 1
  revision: string
  voiceSourceDeclaration: string
  totalAudioBytes: number
  audioByteBudget: number
  tracks: NarrationTrackEntry[]
}
```

#### 语音导览状态机与闪避优先级契约（泳道 B 实现：`narrationPlayer.ts`）

```ts
export type NarrationPlayState =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'caption-only' // 离线/无音频文件/解码失败时的优雅降级：定时器推进字幕
  | 'ended'
  | 'error'

export interface NarrationSnapshot {
  state: NarrationPlayState
  clipId: NarrationClipId | null
  locale: NarrationLocale
  currentTimeMs: number
  durationMs: number
  activeCue: NarrationSubtitleCue | null
  activeCueIndex: number
  audioAvailable: boolean
  errorMessage: string | null
}
```

- **闪避优先级栈（`audioSystem.ts` `duckGain` 与 `ambienceDuckGain` 统一仲裁，取最小值）**：
  1. **优先级 1（最高）· 策展人语音（`narration`）**：激活时 `music` 闪避至 **`0.24`**（Attack `0.22s`，Release `1.4s`），`roomTone` 空气底噪闪避至 **`0.55`**；若同时触发 `playNarrative()` 钟磬提示，提示音以 `0.65×` 轻柔叠入不打断人声。
  2. **优先级 2 · 洛笙抽屉聚焦（`focusDuck`）**：维持既有 `0.72`（由 `useLuoshengChat.ts` 调用 `setFocusDuck('luosheng', ...)`）。
  3. **优先级 3 · 提示钟磬（`narrativeChime`）**：维持既有 `DUCK_DEPTH = 0.42`（Attack `0.18s`，Release `1.6s`，900ms 后自动释放）。
  4. **优先级 4 · 背景配乐（`musicBus`）**：基线 `1.0`。
- **MediaSession 联动契约**：当语音导览处于 `playing` / `paused` 时，`mediaSession.ts` 的 `syncMediaSession()` 优先展示当前语音导览章节标题，并通过 `navigator.mediaSession.setPositionState?.({ duration, playbackRate: 1, position })` 同步进度条与系统锁屏 `play`/`pause`/`seekto` 回调；语音结束后自动恢复为当前展厅背景配乐元数据。

### 5.2 `audioSystem.ts` 及配套核心模块新增 API 契约（泳道 B 实现）

保持既有全部导出与方法签名 **100% 向后兼容**（不破坏现有 91 个测试中的任何调用），在此基础上扩展以下强类型接口：

```ts
export type ReverbRoomId = 'corridor' | 'bronze-darkroom' | 'catalog-nearfield'
export type RoomToneId = 'hall-air' | 'darkroom-air' | 'reading-air'
export type CuratorialLightPreset = 'daylight' | 'spotlight' | 'raking'

// InteractionSound 扩展新触觉微声（全部支持 CC0 真采样 + 合成兜底）
export type InteractionSound =
  | 'click' | 'hover' | 'toggle' | 'error' | 'success'
  | 'awaken-bronze' | 'awaken-jade' | 'awaken-ink'
  | 'raking-tick' | 'loupe-latch' | 'rubbing-brush' | 'observation-chime'

export interface SpatialListenerParams {
  /** 相机方位角（弧度，0 为正面，-PI/2 为左侧，+PI/2 为右侧） */
  azimuthRad: number
  /** 归一化距离：0 = 最近特写，1 = 最远全景 */
  distanceNorm: number
  /** 可选旋转角速度（rad/s），用于轻度触发空气移动质感 */
  angularSpeed?: number
}

export interface AudioEnergySample {
  /** 强平滑后的 60–240 Hz 低频呼吸包络，严格钳制在 [0, 1] */
  lowBand: number
  /** 是否处于有效出声态（静音/暂停/reduced-motion 强制为 false 且 lowBand=0） */
  active: boolean
}

// MuseumAudioSystem 新增方法签名
interface MuseumAudioSystemExtensions {
  /** 独立获取/构建人声总线（直通 masterGain，绕过 musicBus 闪避与空间混响） */
  ensureVoiceBus(): GainNode | null
  /** 切换实时共享 ConvolverNode 分厅 IR（双卷积器 0.9s 交叉淡化，弱端/失败直通干声） */
  setReverbRoom(room: ReverbRoomId): void
  getReverbRoom(): ReverbRoomId
  /** 3D 视听空间参数更新：方位角映射 pan ∈ [-0.35, 0.35]，距离映射轻量低通 16kHz ↔ 5.5kHz */
  setSpatialListener(params: SpatialListenerParams | null): void
  /** 策展打光预设联动 themeFilter 亮度微调 */
  setLightPresetAcoustic(preset: CuratorialLightPreset): void
  /** 独立无调性空气底噪（Room Tone）开关与场景切换 */
  setRoomToneEnabled(value: boolean): void
  isRoomToneToggleOn(): boolean
  switchRoomTone(tone: RoomToneId | null): Promise<void>
  /** 按需订阅平滑低频呼吸包络；最后一个订阅者注销时自动停止采样（0 RAF 开销） */
  subscribeLowBandEnergy(listener: (sample: AudioEnergySample) => void): () => void
  /** 播放空间化交互音（自动叠加当前 spatialPan 与实时 IR 发送量） */
  playSpatialCue(
    soundName: InteractionSound,
    options?: { volume?: number; panOffset?: number; rate?: number; wetSend?: number },
  ): Promise<void>
}
```

#### `audioScenes.ts` 路由声景映射升级契约
```ts
export interface RouteSoundscape {
  /** 保留既有字段以兼容旧单测，R4/R5 下恒为 null */
  ambience: AmbienceScene | null
  music: MusicScene
  /** 新增：实时共享 IR 厅室档位 */
  reverbRoom: ReverbRoomId
  /** 新增：无调性空气底噪（静音路由如 login/admin/404 为 null） */
  roomTone: RoomToneId | null
}
```
- `home` / `explore` / `shop` / `appointment` → `reverbRoom: 'corridor'`, `roomTone: 'hall-air'`
- `exhibits` / `exhibit-detail:heluo-bronze-ding-3d` / `exhibit-detail:river-map-stone-raking` → `reverbRoom: 'bronze-darkroom'`, `roomTone: 'darkroom-air'`
- `artifact-detail` / `article-detail` / `profile` → `reverbRoom: 'catalog-nearfield'`, `roomTone: 'reading-air'`
- `login` / `reset-password` / `admin` / `admin-operations` / `not-found` → `reverbRoom: 'catalog-nearfield'`, `roomTone: null`

#### `stores/audio.ts` 扩展返回契约
在现有返回对象上增量暴露（零破坏）：
- `roomToneEnabled` / `isRoomToneOn` / `setRoomToneEnabled(value: boolean)`
- `narration`（响应式 `NarrationSnapshot` 只读视图）及 `playNarration(clipId, locale)`、`pauseNarration()`、`resumeNarration()`、`stopNarration()`、`seekNarration(ms)`
- `triggerOpeningCeremony(source: 'ruler' | 'control' | 'darkroom-invite' | 'enter-3d')`（委托 `openingCeremony.ts`，单会话仅首次合法手势生效）

### 5.3 `ThreeExhibitViewer.vue` / `RakingLightViewer.vue` / `ArtifactLoupeStage.vue` 组件契约（泳道 C 实现）

> **解耦原则**：泳道 C 的三个组件**严禁直接 import `audioSystem` 或 `stores/lightPreset`**，所有外部状态经 `props` 传入、所有声学/波纹反馈经 `emit` 上抛，由泳道 D 在 `ExhibitDetailView.vue` / `ContentDetailView.vue` 单线连接。

#### `ThreeExhibitViewer.vue` 增量 Props / Emits / Expose
```ts
// 新增可选 Props（均有安全默认值，不破坏现有单测挂载）
interface ThreeViewerExtendedProps {
  lightPreset?: 'daylight' | 'spotlight' | 'raking' // 默认 'spotlight'
  /** 音频平滑低频包络 [0, 1]，仅在 full 档位且非 reduced-motion 时以 <= 10% 幅度驱动落尘光池呼吸 */
  audioEnergy?: number // 默认 0
  /** 桌面端外部环境贴图 URL（可选；为空或加载失败时使用内置程序化 MuseumDomeEnvironment） */
  environmentHdrUrl?: string
}

// 新增 Emits
interface ThreeViewerExtendedEmits {
  /** 6 秒发现演示跨过关键帧时触发，供上层播放铜鸣与 AcousticRuler 波纹 */
  (event: 'observation-keyframe', payload: { id: 'side' | 'reveal' | 'back'; index: 0 | 1 | 2 }): void
  /** 节流 <= 15Hz 上报相机方位与归一化距离，静止时不发送，供上层驱动空间声像与距离滤波 */
  (event: 'spatial-telemetry', payload: { azimuthRad: number; distanceNorm: number; angularSpeed: number }): void
}

// defineExpose 在原有 10 个方法基础上增量补充
interface ThreeViewerExtendedExpose {
  setLightPreset: (preset: 'daylight' | 'spotlight' | 'raking') => void
}
```

#### `RakingLightViewer.vue` 增量 Props / Emits / Expose
```ts
interface RakingViewerExtendedProps {
  /** 离线预烘焙的切线空间法线贴图（900x347），缺失或加载失败无缝回退单图 Sobel */
  normalMapUrl?: string
  /** 离线预烘焙通道图（R=高度, G=AO, B=阴刻凹谷掩膜, A=石板边缘蒙版） */
  reliefAoMapUrl?: string
  lightPreset?: 'daylight' | 'spotlight' | 'raking' // 默认 'raking'
}

export type OpticalFeedbackEvent =
  | { kind: 'regime-cross'; regime: 'grazing' | 'overhead'; azimuthDeg: number; elevationDeg: number }
  | { kind: 'compass-detent'; azimuthDeg: number; elevationDeg: number }
  | { kind: 'loupe-toggle'; open: boolean }
  | { kind: 'rubbing-toggle'; rubbing: boolean }

interface RakingViewerExtendedEmits {
  (event: 'optical-feedback', payload: OpticalFeedbackEvent): void
}

// defineExpose 增量补充
interface RakingViewerExtendedExpose {
  setLightPreset: (preset: 'daylight' | 'spotlight' | 'raking') => void
}
```

#### `ArtifactLoupeStage.vue` 增量 Emits
```ts
interface ArtifactLoupeExtendedEmits {
  (event: 'loupe-feedback', payload: { kind: 'toggle' | 'zoom' | 'lightbox-open' | 'lightbox-close'; zoom?: number }): void
}
```

### 5.4 `AcousticRuler` 与光池 / 浑天仪共用的音频能量读取协议

- **单一数据源**：`audioEnergyBus.ts` 持有唯一低频包络采样器，内部调用 `audioSystem.acquireMusicAnalyser()` 读取现有 `2048` 点 FFT 的低频区间（`60 Hz – 240 Hz`，对应 `sampleRate = 44100` 下的 bin `3..11`）。
- **滤波与限幅公式**：
  - 帧原始能量 `raw = sqrt(mean((bin[k]/255)^2))`；
  - 强一阶指数平滑：`smoothed += (raw - smoothed) * (1 - exp(-dt / 0.45))`（时间常数 `450 ms`，彻底杜绝高频抖动与视觉频闪）；
  - 钳制映射：`lowBand = clamp((smoothed - 0.04) / 0.42, 0, 1)`。
- **视觉调制硬上限（防眩晕/防低廉闪烁）**：
  - `ThreeExhibitViewer.vue` 落尘光池：`uAudioEnergy` 对粒子亮度/微浮动的调制系数严格限制在 **`1.0 + 0.08 * uAudioEnergy`**（最大 `8%` 呼吸幅度）；
  - `HomeView.vue` 首页浑天仪：CSS 变量 `--armillary-breath` 仅调制细环透明度 `+0.06 * lowBand` 与极微缩放 `scale(calc(1 + 0.012 * var(--armillary-breath)))`（最大 `1.2%`）；
  - **零开销守卫**：静音、音频暂停、标签页不可见（`document.hidden`）、`performanceTier !== 'full'` 或 `prefers-reduced-motion: reduce` 时，订阅器强制推送 `{ lowBand: 0, active: false }` 并取消 RAF 轮询。

---

## 6. 主观审美小样闸门（Gate S）与回退预案

批量制作前，必须先产出 **4 组最小审美样板**，呈交用户亲眼/亲耳确认后才全面铺开：

| 闸门编号 | 最小样板内容 | 呈现与比对方式 | 通过标准（用户签核口径） | 未通过时的回退/修正预案 |
| --- | --- | --- | --- | --- |
| **Gate S-1（3D 光影与穹顶）** | 青铜鼎同一机位（正面 + 侧背）在浅/深双主题下对比：**现状 `NoToneMapping` vs `AgXToneMapping` + 程序化穹顶 PMREM vs（可选）Blender `.hdr` + Contact AO** | 并列 4 格实机截图（桌面 `1440×900` + 移动 `390×844`） | 强光区无死白、饕餮纹凹槽不发黑死坨、粉绿锈与香槟金色彩自然、三足接地稳固 | 若认为 `AgX` 偏柔和，可切换 `ACESFilmicToneMapping` 或微调 `exposure`（±0.08）与主光/轮廓光比；若程序化穹顶金属反光不足，启用备选 `512×256` Blender `.hdr` |
| **Gate S-2（策展人语音导览）** | **1 段 25–30s 双语小样**（建议选青铜鼎 `ding-discovery` 中文版 + 英文版），带音乐自动闪避（`-12 dB`）与同步字幕条 | 本地试听页或实时预览试听 | 音色沉静克制具美术馆策展人质感、无机械感/电音感、语速舒缓（中文约 180–210 字/分）、不盖过器物呼吸 | **方案切换**：① 优先采纳用户指定真人配音员录音；② 或本机部署开源离线神经 TTS（如 `sherpa-onnx` + 中文/英文高自然度模型）；③ 若用户书面批准，才在离线素材制作环节用已安装的 `edge_tts` 预合成后完全脱网交付；若全未获批，先以「无声同步字幕卡」上线，语音轨道后续热替换 |
| **Gate S-3（CC0 Foley + 实时 IR + 空气底噪）** | **1 组核心音效对照**（`click`/`toggle`/`awaken-bronze`/`loupe-latch` 旧合成 vs 新 CC0 干声 + `bronze-darkroom` IR），叠放 `-40 LUFS` 无调性底噪于《观器·温金》之下 | 本地试听对照 | 触控声具温润金石/木玉物理质感、无电子蜂鸣感；空气底噪在耳机下若有若无且不与 R4 乐章产生音高打架 | 调低实时 IR 湿声发送比（`0.18 → 0.10`）；若某条 CC0 采样偏尖锐，低通截频降至 `3.8 kHz` 或单独保留优化后的程序合成版本；底噪默认响度再降 3 dB 至 `-43 LUFS` |
| **Gate S-4（石板独立法线 + 墨拓）** | `explore-river-map-stone-user-v2.webp` 在低掠角 `12°` 与「乌金墨拓」模式下：**原单图 Sobel vs 离线独立法线/AO 图** | 同角度并列截图（含 2.4× 放大镜局部特写） | 石面色斑/污渍不再被误判为凹槽，阴刻双河线与同心圆阵线条连贯锐利，墨拓黑白反差高雅 | 调整 `generate_stone_relief_maps.py` 中 Lab 色度抑制与双边滤波阈值，必要时结合手动刻痕掩膜精修；极端情况下保留旧 Sobel 路径开关 |
| **Gate S-R5（P2 选装 · R5 立体声展宽）** | 《温润·玉石》与《观器·温金》R4 vs R5 对比（含耳机立体声 + 手机单声道折叠听感） | 本地试听台 `listening.html` 盲测 | 声场开阔自然、乐器前后左右分层清晰、无耳机拉扯眩晕、单声道不空心、`1.8s` 循环零接缝 | 未获用户签核则生产继续锁定 `music-r4/`（零影响 ADR-011） |

---

## 7. 严格单编辑者泳道与文件所有权表（零重叠自查）

> **并行铁律**：泳道 A、B、C 在各自 `git worktree` 并行开发；三者可写文件集合 **两两交集为空（`A ∩ B = ∅`, `A ∩ C = ∅`, `B ∩ C = ∅`）**。凡涉及多模块交叉引用的共享入口、样式、国际化字典、`package.json` 及文档，全部严格划归合入后的 **泳道 D 单线编辑**。

| 泳道 | 执行角色 / 建议模型 | 前置依赖 | 独占可改/新建文件列表（白名单） | 严禁触碰文件（黑名单） |
| --- | --- | --- | --- | --- |
| **Track 0** | 协调者（需用户确认 Git 基线） | 无 | 仅做基线审阅、经用户确认封存分支、建 worktree、Gate S 小样汇总 | 不直接做全量功能开发 |
| **泳道 A** | 离线资产与媒体管线工程师（`Helium High`） | Track 0 + Gate S 签核 | `assets/models/bronze-ding/source/render_bronze_ding_plates_v5_6.py`、`render_bronze_ding_loop_v5_6.py`、`heluo-bronze-ding-v5.6-SOURCE.md`、`assets/models/bronze-ding/preview/*`；`assets/exhibits/river-map-stone/*`；`scripts/audio-assets/*`；`scripts/music-audition/{render-r5.py,export-web-r5.py,score-r5-stereo.json}`；`frontend/public/media/exhibits/views/bronze-ding-*.webp`；`frontend/public/media/exhibits/{stone,loops}/*`；`frontend/public/media/audio/{foley,ir,ambience,narration}/*`（及签核后的 `music-r5/*`）；`frontend/scripts/audiovisual-assets-budget.mjs`、`frontend/scripts/audiovisual-budget.json` | 严禁修改 `frontend/src/**`、`frontend/package.json`、`frontend/scripts/{bundle-budget.mjs,resource-budget.json,music-assets-budget.mjs}`、`frontend/public/media/audio/music-r4/**`、`assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.*`、`scripts/music-audition/{render.py,render-r4.py,score-r4.json}`、`backend/**` |
| **泳道 B** | 音频引擎架构师（`Helium XHigh`） | Track 0 + Gate S-2/S-3 契约确认 | `frontend/src/lib/audioSystem.ts`、`audioScenes.ts`、`soundSynthesis.ts`、`musicDirector.ts`、`musicPlayback.ts`、`mediaSession.ts`、`musicCatalog.ts`；新建 `frontend/src/lib/{foleyBank,acousticSpaceBus,roomTonePlayer,narrationPlayer,audioEnergyBus,openingCeremony}.ts`；`frontend/src/stores/audio.ts`；对应单测 `frontend/src/lib/{audioSystem,audioBus,audioScenes,musicDirector,musicPlayback,mediaSession,foleyBank,acousticSpaceBus,roomTonePlayer,narrationPlayer,audioEnergyBus,openingCeremony}.spec.ts` | 严禁修改任何 `.vue` 组件/视图、`.css`、`frontend/src/stores/{locale,lightPreset,theme}.ts`、`frontend/public/media/**`、`frontend/package.json`、3D/点云/粒子文件、`backend/**` |
| **泳道 C** | WebGL 与图形渲染工程师（`Helium XHigh`） | Track 0 + Gate S-1/S-4 参数确认 | `frontend/src/components/ThreeExhibitViewer.vue`、`RakingLightViewer.vue`、`ArtifactLoupeStage.vue`；`frontend/src/lib/pointCloudGeometry.ts`、`pointCloudQuality.ts`、`particleSystem.ts`；新建 `frontend/src/lib/{museumDomeEnvironment,plinthMaterialTextures}.ts`；对应单测 `frontend/src/components/{ThreeExhibitViewer,RakingLightViewer,ArtifactLoupeStage}.spec.ts`、`frontend/src/lib/{pointCloudGeometry,pointCloudQuality,museumDomeEnvironment,plinthMaterialTextures}.spec.ts` | 严禁修改 `audioSystem.ts` 等音频核心、`views/*.vue`、`composables/*`、`directives/*`、`stores/*`、`styles/**`、`public/media/**`、`package.json`、`backend/**` |
| **泳道 D** | 全站单线集成与验收工程师（`Helium XHigh` → 文档 `Helium High`） | 泳道 A + B + C 全部合入集成分支 | `frontend/src/App.vue`、`views/{ExhibitDetailView,HomeView,ContentDetailView}.vue`、`composables/useExhibitTourAndAudio.ts`、`components/{AcousticRuler,AudioControl,LightPresetSwitcher}.vue`、`components/exhibit/BronzeDingObservationPlates.vue`；新建 `components/exhibit/NarrationCaptionBar.vue`、`lib/scrollytellingFocalMap.ts`；`directives/artifactAwaken.ts`、`stores/{lightPreset,locale}.ts`、`styles/{01-tokens,04-components,06-motion}.css`、`styles/routes/{home,exhibit-detail}.css`、`frontend/package.json`；集成单测与 E2E（`ExhibitDetailView.spec.ts`、`HomeView.spec.ts`、`ContentDetailView.spec.ts`、`AcousticRuler.spec.ts`、`AudioControl.spec.ts`、`StyleTokenIntegrity.spec.ts`、`e2e/bronze-ding-discovery.e2e.ts`、新建 `e2e/audiovisual-upgrade.e2e.ts`）；收尾更新 `PROJECT_STATUS.md`、`docs/01-requirements-traceability.md`、`design.md`、本计划验收记录及必要 ADR | 严禁修改 `backend/**`、`deploy/**`、`resource-budget.json` 阈值、`music-r4/**`（除非 R5 已签核并立 ADR-015）；严禁未经确认 `git commit`/`push` |
| **终局复审** | 首席视听与质量复审官（`Neon XHigh`，**严格只读**） | 泳道 D 全量验收报告就绪 | **零文件写入**（仅只读检查源码、`git diff`、截图与实机浏览器复核） | 严禁修改任何文件或执行 Git 写操作 |

### 零重叠交叉自查结论
- `泳道 A` 仅写 `assets/`、`scripts/`、`frontend/public/media/`、`frontend/scripts/audiovisual-*`；
- `泳道 B` 仅写 `frontend/src/lib/*audio*|*music*|*foley*|*narration*|*roomTone*|*openingCeremony*` 与 `frontend/src/stores/audio.ts`；
- `泳道 C` 仅写 3 个渲染 `.vue` 组件与 `pointCloud*`/`museumDome*`/`plinth*`/`particleSystem`；
- 三者无任何共享文件、无共享路由、无共享 Store、无共享配置；`CuratorialLightPreset` 联合字面量 `'daylight' | 'spotlight' | 'raking'` 在 B 与 C 中保持一致的结构类型，合入后由 D 统一接线。

---

## 8. 分泳道详细实施步骤与验收命令矩阵

### 8.1 泳道 A：离线资产制作与独立门禁（P0-5, P1-6/7/9, P2-13/16）

1. **高清青铜鼎对照图版（P0-5）**：
   - 编写 `assets/models/bronze-ding/source/render_bronze_ding_plates_v5_6.py`，以只读方式打开 `heluo-bronze-ding-v5.6.blend`（**严禁覆盖 `.blend`**），以统一 `37°` 透视相机从 `front`/`side`/`back`/`top`（与浏览器归一化坐标严格对齐）渲染高清图版，导出至 `frontend/public/media/exhibits/views/bronze-ding-{front,side,back,top}.webp`（`<= 85 KB/张`）及 `-thumb.webp`（`<= 20 KB/张`）。
   - 将所有新增文件字节数、分辨率与 SHA-256 追加记入 `heluo-bronze-ding-v5.6-SOURCE.md`。
2. **图纹石板独立法线 + 高度/AO 图（P1-7）**：
   - 编写 `assets/exhibits/river-map-stone/generate_stone_relief_maps.py`（依赖本机已验证的 `PIL`、`numpy`、`scipy`、`cv2`）：读取 `frontend/public/media/editorial/explore-river-map-stone-user-v2.webp`（`900×347 RGBA`），在 CIE Lab 空间分离石面色斑（抑制 `a*/b*` 色偏突变对高度场的干扰），结合双边保边滤波 + 多尺度黑帽提取纯净阴刻线条深度场 `H`，计算切线空间法线（R=`Nx*0.5+0.5`, G=`Ny*0.5+0.5`, B=`Nz*0.5+0.5`）与多半径地平线环境光遮蔽 `AO`、纯净凹谷掩膜 `Valley`，以无损/近无损 WebP 输出至 `frontend/public/media/exhibits/stone/`（总计 `<= 650 KB`），写清 `SOURCE.md` 与 `SOURCES.md`。
3. **CC0 音频样本拉取、真采样 Foley、实时分厅 IR 与无调性空气底噪（P1-9）**：
   - 编写 `scripts/audio-assets/fetch-cc0-source-samples.py`，按 `frontend/public/media/audio/music-r4/manifest.json` 中 51 条已签核固定 commit + SHA-256 清单下载至本地忽略目录 `artifacts/music-audition-2026-09-27/` 并全量校验哈希（若本机离线，立即报错提示需要联网同步 CC0 源或提供离线缓存包，禁止绕过哈希校验）。
   - 编写 `scripts/audio-assets/build-foley-and-ir.py`：从已校验的 `Hand Chimes`、`Dan Tranh`、`Vibraphone Soft Mallets`、`Gong 1`、`Harp`、`Upright Piano` 切片去混响干声，整形为 12–14 个短 Foley（含 `raking-tick`、`loupe-latch`、`rubbing-brush`、`observation-chime`），通过 PyAV/FFmpeg 编码单声道 64 kbps AAC-LC `.m4a` 输出至 `frontend/public/media/audio/foley/`（`<= 220 KB`）；同步生成 3 档立体声分厅 IR（`corridor` / `bronze-darkroom` / `catalog-nearfield`）至 `frontend/public/media/audio/ir/`（`<= 180 KB`）。
   - 编写 `scripts/audio-assets/build-room-tone.py`：利用 `scipy.signal` 滤波与立体声去相关生成 3 段 `18s` 严格无调性空气底噪（`hall-air` / `darkroom-air` / `reading-air`，`-40 ± 2 LUFS`，`1.8s` 余弦折叠无缝循环），编码为 48 kbps AAC-LC `.m4a` 输出至 `frontend/public/media/audio/ambience/`（`<= 360 KB`）。
4. **离线策展人语音导览资产包（P1-6）**：
   - 编写 `scripts/audio-assets/narration-scripts.json`（覆盖 `ding-discovery`、`ding-ear`、`ding-motif`、`ding-feet`、`stone-raking`、`artifact-bronze-ding`、`artifact-jade-bi`、`artifact-water-bird` 共 8 段中英双语文稿，逐条通过事实边界审查）。
   - 按用户在 Gate S-2 批准的声源路径采集母带 WAV，经 `scripts/audio-assets/build-narration-pack.py` 用 FFmpeg 执行 `loudnorm`（`-16.5 LUFS`, `-2 dBTP`）并编码为单声道 48 kbps AAC-LC `.m4a`（全量 `<= 3.2 MB`），生成带毫秒级 `cues` 与 SHA-256 的 `frontend/public/media/audio/narration/manifest.json` 及 `CREDITS.md`。
5. **桌面海报动态光影微循环短片（P2-13）**：
   - 编写 `assets/models/bronze-ding/source/render_bronze_ding_loop_v5_6.py`：在 `v5.6.blend` 隔离副本中让暗房聚光灯沿轻微弧线往返 `6.0s`（`24 fps`, `144` 帧，器物静止不动），渲染后经 FFmpeg 编码为无音轨 `bronze-ding-poster-loop.mp4`（`H.264`, `yuv420p`, `-an`, `-movflags +faststart`, `<= 1.2 MB`）写入 `frontend/public/media/exhibits/loops/`。
6. **R5 配乐立体声展宽再母带（P2-16，受 Gate S-R5 控制）**：
   - 新增 `scripts/music-audition/score-r5-stereo.json`、`render-r5.py`、`export-web-r5.py`（不修改 R4 任何脚本），在 `artifacts/music-audition-r5/` 产出 4 首展宽版母带与本地试听页报告（实测 `monoCorrelation ∈ [0.62, 0.84]`、单声道折叠损耗 `<= 1.2 dB`、`1.8s` 无缝接缝与 R4 同标准）；**仅在用户试听签核后**导出至 `frontend/public/media/audio/music-r5/`。
7. **独立资源预算门禁脚本**：
   - 编写 `frontend/scripts/audiovisual-budget.json` 与 `frontend/scripts/audiovisual-assets-budget.mjs`，支持 `--source public`（在尚未执行 `vite build` 时直检 `frontend/public/media/`）与默认检 `dist/media/`。

### 8.2 泳道 B：音频引擎核心（P1-6/8/9/10, P2-11/12）

1. **`foleyBank.ts`（懒加载 CC0 真采样池）**：
   - 动态 `fetch('/media/audio/foley/manifest.json')` 并按需解码单条 `.m4a` 为 `AudioBuffer` 缓存在内存；任意请求超时（`4s`）、离线或解码失败自动平滑回退 `soundSynthesis.ts`，调用方零感知。
2. **`acousticSpaceBus.ts`（实时共享分厅 IR + 空间声像 + 距离滤波）**：
   - 管理双 `ConvolverNode`（A/B 交叉淡化槽）实现 `corridor` / `bronze-darkroom` / `catalog-nearfield` 切换零爆音；
   - 提供干/湿混音总线，并暴露 `spatialFilter`（距离映射低通 `5.5 kHz – 16 kHz`）与 `spatialPanOffset`（方位角 `sin(azimuthRad) * 0.35`）；
   - 当浏览器缺失 `createConvolver`（如 jsdom 单测）或 IR 加载失败时自动退化为直通干声。
3. **`roomTonePlayer.ts`（无调性空气底噪引擎）**：
   - 接入 `audioSystem` 的 `ambienceBus`，按路由懒加载并解码 `ambience/manifest.json` 对应段，`source.loop = true` 平滑淡入淡出（1.4s），响应独立开关 `museum-audio-room-tone`（默认随声音开启，受总开关与页面隐藏暂停联动，人声播放时自动闪避至 `0.55`）。
4. **`narrationPlayer.ts`（离线语音导览 + 字幕状态机）**：
   - 懒加载 `narration/manifest.json`，仅在用户调用 `play(clipId, locale)` 时创建单个复用 `HTMLAudioElement` 接入 `voiceBus`（避免抢占 `musicBus` 与 `ConvolverNode`）；
   - 通过 `timeupdate` + 轻量 `250ms` 轮询定位当前 `activeCue`，触发 `audioSystem` 的最高优先级人声闪避（音乐 `0.24`、空气底噪 `0.55`）；
   - 当对应 `url` 为空或音频加载失败时，自动切换至 `caption-only` 降级模式，按 `cues` 时间轴稳步推进字幕供访客阅读。
5. **`audioSystem.ts` / `audioScenes.ts` / `musicDirector.ts` / `mediaSession.ts` / `stores/audio.ts` 升级**：
   - `audioSystem.ts` 保持所有核心子引擎经**动态 `import()` 懒加载**（严格守护首屏 JS 余量），补齐 §5.2 全部扩展 API、4 级闪避仲裁器与 `setLightPresetAcoustic()`；
   - `audioScenes.ts` 补齐全部路由的 `reverbRoom` 与 `roomTone`；`musicDirector.ts` 切路由时同步驱动 `setReverbRoom` 与 `switchRoomTone`，页面切后台时同步暂停底噪与语音导览；
   - `mediaSession.ts` 支持语音导览元数据接管与 `setPositionState` 进度联动；
   - `audioEnergyBus.ts` 实现 §5.4 强平滑低频包络订阅（无消费者/静音/reduced-motion 零 RAF）；
   - `openingCeremony.ts` 实现每会话一次的合法手势「首次开馆视听锚点」仲裁（触发 `opening` 真采样 + 通知首页/标尺回调）。
6. **测试覆盖**：保持既有 `audioSystem.spec.ts`、`audioBus.spec.ts`、`audioScenes.spec.ts`、`musicDirector.spec.ts`、`musicPlayback.spec.ts`、`mediaSession.spec.ts` 全绿，并新增 6 份对应新模块的确定性单测（含闪避优先级栈竞争、IR 切换零异常、离线字幕降级、静音零开销校验）。

### 8.3 泳道 C：独立渲染与视觉基础组件（P0-1~4, P1-7/8/10, P2-11/14）

1. **`museumDomeEnvironment.ts`（博物馆暗房穹顶 PMREM）**：
   - 纯代码构造虚拟博物馆暗房场景：低反照率吸光圆顶、环形顶灯柔光箱、侧向暖色展柜条形灯、极克制底面漫反射板；
   - 支持 3 档策展打光预设参数表（`daylight` / `spotlight` / `raking`），通过 `PMREMGenerator.fromScene(dome, 0.035)` 烘焙环境贴图并在清理时彻底 `dispose()`；若传入合法 `environmentHdrUrl` 则异步尝试 `RGBELoader` 并在失败时无感回退程序化穹顶。
2. **`plinthMaterialTextures.ts`（玄武岩底座微纹理 + Contact AO 接地阴影）**：
   - 用离屏 Canvas `256×256` 确定性伪随机噪声生成微细矿物颗粒 `bumpMap` + `roughnessMap`（玄武岩/暗石灰质微质感，不抢青铜器主角）；
   - 生成 `256×256` 柔和径向 + 三足投影复合 Contact AO 透明贴图，用于底座上方 `y = 0.536` 的单面片（`+1 Draw Call`，`depthWrite: false`, `polygonOffset: true`），确保移动端关闭实时阴影时仍具真实接地感；全部纹理登记入 `createDisposalScope()`。
3. **`pointCloudGeometry.ts` & `ThreeExhibitViewer.vue`（P0-1~4 + P1-8/10 + P2-11）**：
   - **色调映射与三点光重标定**：将 `ThreeExhibitViewer.vue` L420 切换为 `THREE.AgXToneMapping`，按浅/深主题与 3 档策展光预设重标定 `toneMappingExposure`（`1.02–1.14`）及 `key`/`hemi`/`fill`/`rim`/`front` 强度与灯位（如 `raking` 预设压低主光仰角、强化侧向轮廓光）；点云 `cloudMaterial` 与落尘 `dustMaterial` 显式设 `toneMapped: false`。
   - **真实纹饰点云 + 22K 错金曲率亮线**：扩展 `pointCloudGeometry.ts` 保留 `uv` 与平滑法线/面法线夹角代理的 `curvature`（O(N) 切片计算，零 O(N²) 退化）；`createCloud` 通过 `512×512` 降采样离屏 Canvas 采样 GLB `baseColor` 贴图写入 `aColor`，曲率写入 `aCurvature`；顶点着色器（L941）将 `aColor` 真实反照率与青铜粉绿锈基底调和，并在高曲率纹饰棱脊叠加 22K 错金亮线。
   - **音频呼吸与遥测事件**：`dustMaterial` 新增 `uAudioEnergy` uniform（受 `props.audioEnergy` 驱动，幅度锁定 `<= 8%`，`reducedMotion` 恒为 `0`）；`observationTransition` 跨越 `side`/`reveal`/`back` 时发出 `observation-keyframe`；`animate` 内以 `<= 15Hz` 节流发出 `spatial-telemetry`（静止不发）。
   - **严守既有契约**：保留 `defineExpose` 原 10 方法、`data-three-ready`、`data-point-cloud-state`、`pan-y` 触控策略、上下文丢失降级与全量 `disposeScene`。
4. **`RakingLightViewer.vue`（离线法线/AO 贴图 + 光学反馈事件 + 3 档预设）**：
   - 接入 `normalMapUrl`、`reliefAoMapUrl`、`lightPreset` props；WebGL 初始化时异步加载两张无损贴图（纹理单元 `TEXTURE1`、`TEXTURE2`），加载成功置 `uUseBakedMaps = 1.0`，片元着色器直接用真实法线做漫反射与微高光、用纯净高度场做 8-tap 掠射自阴影、用 `AO` 压暗刻槽、用 `Valley` 精准显影乌金墨拓；加载失败或未传入时保持 `uUseBakedMaps = 0.0` 无缝走原 Sobel 路径。
   - 在 `toggleLoupe()`、`setMode()`、仰角穿越 `26°` 临界点与罗盘每 `30°` 步进刻度处（带 120ms 节流）发出 `optical-feedback` 事件。
   - `releaseWebglStage()` 同步释放新增的两个 `WebGLTexture` 句柄，零显存泄漏。
5. **`ArtifactLoupeStage.vue`（光学放大镜统一质感） & `particleSystem.ts`（落尘配色收敛）**：
   - 为 `.loupe-lens` 升级抛光黄铜倒角环（双层渐变金属边）、24 等分 SVG 游标刻度、凸镜玻璃高光与柔和边暗角，并在开关/缩放/灯箱开闭时发出 `loupe-feedback` 事件；
   - 微调 `particleSystem.ts` 的 `MATERIAL_PARTICLE_PRESETS` 降低饱和度并控制最大活跃粒子数上限（硬顶 `10` 颗），契合静谧展馆氛围。

### 8.4 泳道 D：单线集成、全站接线与文档收尾（串行，等待 A+B+C 合入）

1. **合并与类型对齐**：合并泳道 A、B、C 分支到 `codex/feat-audiovisual-upgrade`，确认无冲突，先跑一轮 `corepack pnpm typecheck`。
2. **展厅深度视听联动（`ExhibitDetailView.vue`、`useExhibitTourAndAudio.ts`、`NarrationCaptionBar.vue`）**：
   - 接入 `ThreeExhibitViewer` 的 `lightPreset`、`audioEnergy`（订阅 `audioEnergyBus`）、`observation-keyframe`（触发 `observation-chime` + `AcousticRuler` 位置 `0.28/0.50/0.72` 波纹）与 `spatial-telemetry`（驱动 `audioSystem.setSpatialListener`，卸载时清零 `null`）；
   - 接入 `RakingLightViewer` 的 `normalMapUrl="/media/exhibits/stone/river-map-stone-normal.webp"`、`reliefAoMapUrl="/media/exhibits/stone/river-map-stone-relief-ao.webp"`、`lightPreset` 与 `optical-feedback`（驱动 `raking-tick` / `loupe-latch` / `rubbing-brush` 与 `AcousticRuler` 波纹）；
   - 新增简洁的 `NarrationCaptionBar.vue`（双语字幕区 + 播放/暂停/关闭按钮，热区 `>= 44px`，`aria-live="polite"` 仅在切换句时更新，支持青铜鼎 6 秒发现 + 3 站微导览 + 图纹石板），并在 `ContentDetailView.vue` 为有预录语音的重点文物（青铜鼎、河图玉璧、水鸟青铜器）挂接紧凑语音导览入口；
   - 在青铜鼎未激活海报态接入桌面按需无声微循环短片（`bronze-ding-poster-loop.mp4`，满足 `>= 1024px` + `performanceTier='full'` + `!saveData` + `!reducedMotion` 且首帧静态图解码后再挂载 `<video preload="none" muted playsinline loop>`，错误即隐藏视频保留高清图）。
3. **3 档策展打光预设正式开放（`stores/lightPreset.ts`、`LightPresetSwitcher.vue`、`App.vue`、`06-motion.css`）**：
   - 将 `LightPresetId` 收敛为 `'daylight' | 'spotlight' | 'raking'`（对旧 `localStorage` 值做无痛映射：`luoshui→daylight`、`celestial/spotlight→spotlight`、`kintsugi→raking`）；
   - 取消 `App.vue` 中仅限 `?debugLights=1` 的隐藏限制，将紧凑 3 档切换入口整合进 `ExhibitDetailView.vue` 工具条与 `LightPresetSwitcher.vue`，同步更新 `document.documentElement.dataset.lightPreset` 与 `audioSystem.setLightPresetAcoustic(preset)`。
4. **首页开馆锚点、音频呼吸与天窗丁达尔微视差（`HomeView.vue`、`AcousticRuler.vue`、`AudioControl.vue`、`home.css`）**：
   - 清理 `HomeView.vue` L180/202/211 在自动播放未解锁前执行的无效音频调用；
   - 将「首次开馆视听锚点」绑定到 `AcousticRuler`、`AudioControl`、`darkroom-invite` 的首次开启声景点击及 `ExhibitDetailView` 的「进入互动 3D」按钮；首页触发时叠加 `HeluoPattern` 1.1s 舒展微光 + 铜磬起音 + 标尺居中涟漪；
   - `HomeView.vue` 订阅 `audioEnergyBus` 更新 `.home-cover__armillary` 的 `--armillary-breath`（`<= 1.2%` 幅度），并在首屏封面图加载后懒挂载一层纯 CSS 硬件合成的天窗丁达尔微光束（移动端/受限设备/减弱动效彻底跳过，确保 CLS = 0）；
   - `AudioControl.vue` 新增「展厅底噪」复选框（接 `roomToneEnabled`），同步更新 `stores/locale.ts` 双语文案。
5. **落尘粒子微恢复与长文 Scrollytelling（`artifactAwaken.ts`、`ContentDetailView.vue`）**：
   - `artifactAwaken.ts` 的 `particleBudget()` 改为仅在桌面 `full` + 细指针 + 非减弱动效时返回 `5`（移动限流 `480ms`，其余一律 `0`）；
   - `ContentDetailView.vue` 新增 `scrollytellingFocalMap.ts` 驱动桌面宽屏（`>= 1100px`）侧栏器物细节焦框联动（原生 `IntersectionObserver` + CSS `transform`，零静态 GSAP），并接通 `ArtifactLoupeStage` 的 `loupe-feedback` 轻音效。
6. **门禁挂载与全量文档收尾**：
   - 在 `frontend/package.json` 增加 `"budget:audiovisual": "node scripts/audiovisual-assets-budget.mjs"` 并串联至构建校验；
   - 编写并跑通新增 `frontend/e2e/audiovisual-upgrade.e2e.ts` 及全量回归套件；
   - 仅在所有门禁实测通过后，同步更新 `PROJECT_STATUS.md`、`docs/01-requirements-traceability.md`、`design.md`、本计划验收记录节，若 R5 获批或需固化空间音频/语音导览架构决策则新增 `docs/decisions/ADR-015-audiovisual-spatial-narration-and-r5.md`。

---

### 8.5 各泳道可执行验收命令矩阵（全部核对自当前 `package.json` 与仓库脚本）

> 所有命令均基于 Windows PowerShell 5.1 语法（用 `;` 而非 `&&`，在对应 worktree 根目录执行）。

| 泳道 | 必跑验收命令 | 通过硬标准 |
| --- | --- | --- |
| **泳道 A** | `node frontend/scripts/audiovisual-assets-budget.mjs --source public`；`python scripts/audio-assets/build-foley-and-ir.py --verify-only`（或脚本内建自检）；若含 R5：`python scripts/music-audition/render-r5.py --self-check` | 所有新增资产字节数 `<=` §4 预算上限；100% SHA-256 与 manifest 匹配；`CREDITS.md` / `SOURCES.md` 与 CC0 许可齐全；`music-r4/` 与 `v5.5` 哈希零变动 |
| **泳道 B** | `Set-Location frontend; corepack pnpm typecheck; corepack pnpm vitest run src/lib/audioSystem.spec.ts src/lib/audioBus.spec.ts src/lib/audioScenes.spec.ts src/lib/musicDirector.spec.ts src/lib/musicPlayback.spec.ts src/lib/mediaSession.spec.ts src/lib/foleyBank.spec.ts src/lib/acousticSpaceBus.spec.ts src/lib/roomTonePlayer.spec.ts src/lib/narrationPlayer.spec.ts src/lib/audioEnergyBus.spec.ts src/lib/openingCeremony.spec.ts` | `vue-tsc` 0 错；全部音频单测 100% 通过；`corepack pnpm build` 首屏 JS 增幅 `<= +500 B`（验证全部懒加载） |
| **泳道 C** | `Set-Location frontend; corepack pnpm typecheck; corepack pnpm vitest run src/components/ThreeExhibitViewer.spec.ts src/components/RakingLightViewer.spec.ts src/components/ArtifactLoupeStage.spec.ts src/lib/pointCloudGeometry.spec.ts src/lib/pointCloudQuality.spec.ts src/lib/museumDomeEnvironment.spec.ts src/lib/plinthMaterialTextures.spec.ts` | `vue-tsc` 0 错；渲染组件及点云/光棚/底座单测 100% 通过；点云采样切片耗时与显存释放无回归 |
| **泳道 D** | `Set-Location frontend; corepack pnpm typecheck; corepack pnpm test; corepack pnpm test:e2e:types; corepack pnpm build; node scripts/audiovisual-assets-budget.mjs`；隔离 MySQL 实机回归：`corepack pnpm qa:mysql:start` → `corepack pnpm test:e2e -- e2e/bronze-ding-discovery.e2e.ts e2e/audiovisual-upgrade.e2e.ts e2e/mobile-remediation.e2e.ts e2e/touch-cancel-recovery.e2e.ts`（或全量 `corepack pnpm test:e2e`）→ `corepack pnpm qa:mysql:stop`；本地性能抽检：`corepack pnpm qa:lighthouse` | `vue-tsc` 0 错；全量 `vitest`（含 `StyleTokenIntegrity.spec.ts` 与 `BundleBudgetContract.spec.ts`）100% 通过；`bundle-budget.mjs` 首屏 JS `<= 81,638 B`、WOFF2 `<= 120,000 B`、`music-assets-budget.mjs` 通过、`audiovisual-assets-budget.mjs` 通过；隔离 E2E 关键路径（1440 & 390、浅/深双主题、无 WebGL 回退、reduced-motion、首次静音→开启声景锚点→语音字幕→3 档打光→石板法线/墨拓→长文 Scrollytelling）0 控制台报错、0 横向溢出；桌面/移动首页 CLS = 0 |
| **终局复审** | `git status -sb; git diff --check; git diff --stat` + 无源码真实浏览器视听走查 | 0 P0 / 0 P1；无未授权文件修改；未验证项（如真机、读屏、公网、Docker 重建）全部如实列单 |

---

## 9. 风险矩阵与逐项回退策略

| 风险项 | 严重度 | 触发征兆 | 缓解措施 | 确定性回退策略 |
| --- | :---: | --- | --- | --- |
| 首屏 JS 突破 `81,638 B` 门禁（当前仅余 `2,766 B`） | P0 | `bundle-budget.mjs` 报错 | 强制所有新音频子引擎、Scrollytelling 映射、光棚与视频逻辑走动态 `import()`；禁止把 JSON 字幕或大配置静态打入 `main.ts`/`App.vue` | 用 `vite build` 产物分析定位泄漏模块并拆回动态 `import()` |
| `AgXToneMapping` 导致浅色展厅青铜发灰或深色点云变暗 | P0 | Gate S-1 截图对比偏灰或高光失衡 | 同步重标定 `exposure` 与 5 盏灯能量，点云/落尘 `ShaderMaterial` 设 `toneMapped: false` | 回退至 `ACESFilmicToneMapping` 或在极端不满意时恢复 `NoToneMapping` 原参数 |
| 点云真实贴图采样拖慢中低端机首帧或卡死主线程 | P0 | `pointSampling` 切片 > 16ms 或移动端帧率掉入 `fallback` | 贴图先降采样至 `512×512` 离屏读取，法线曲率仅用 O(N) 三角形夹角代理，全程跑在 `runInTimeSlices` | `mobile` 档位关闭贴图逐点采样，仅保留曲率错金与既有色板 |
| CC0 WAV 母库不在本地且网络受限无法拉取 | P1 | `fetch-cc0-source-samples.py` 访问 GitHub 超时 | 提供环境变量支持指向本地离线压缩包镜像；完整校验 SHA-256 | 泳道 B 的 `foleyBank.ts` 天生支持零感回退 `soundSynthesis.ts`，不阻断 B/C/D 开发与上线 |
| 策展人语音导览音色未达美术馆审美标准或触碰云服务红线 | P1 | Gate S-2 试听出现机械音或未经批准调用在线 TTS | 严守 Gate S-2 拍板流程，优先真人录制或本地开源离线神经 TTS | `narrationPlayer.ts` 内建 `caption-only` 同步字幕降级模式，可先交付双语同步字幕与交互框架，母带音频随时热替换 |
| 石板离线法线算法在边缘产生亮边或放大色斑噪点 | P1 | Gate S-4 放大镜下出现噪点/假凹槽 | CIE Lab 色度分离 + 双边保边滤波 + Alpha 边缘腐蚀羽化 + 无损 WebP | `RakingLightViewer.vue` 去掉 `normalMapUrl`/`reliefAoMapUrl` prop 即毫秒回退原单图 Sobel 算法 |
| 实时 `ConvolverNode` 在 Safari/移动低端机切换 IR 时爆音或高 CPU | P1 | 切换展厅产生咔哒声或音频欠载 | 双 Convolver 0.9s 交叉淡化 + 短 IR（`<= 1.85s`）+ 弱端检测自动跳过卷积直通干声 | 将 `acousticSpaceBus` 的全局湿声开关设为 `0`，退回干声直通 |
| 桌面海报微循环视频拖慢 LCP 或引起移动端流量消耗 | P1 | Lighthouse LCP 退化或移动 Network 出现 `.mp4` | 严格限制 `>= 1024px` + `performanceTier='full'` + `!saveData` + `!reducedMotion` + 首屏海报解码完成后才注入 `<video>` | 移除 `<video>` 挂载分支，100% 退回既有静态高清 `coverImageUrl` |
| 现有 110 项未提交改动与新任务 diff 缠绕 | P0 | 无法干净审阅本 Goal 改动或误伤 Track 0–6 | Track 0 强制先经用户确认封存基线，再以 `git worktree` 隔离 A/B/C | 不在脏树上继续写码，立即中止并回到封存分支重新派生 |

---

## 10. 可直接复制分发的泳道启动简报（4+1 份）

> 使用方法：完成 **Track 0（基线封存 + Gate S 签核）** 后，将下面对应泳道的完整块直接复制粘贴给各个执行会话即可启动。泳道 A、B、C 可同时并行；三者全部合入后再启动泳道 D；泳道 D 完成后启动终局复审。

### 简报 A：泳道 A — 离线资产制作与独立门禁（建议模型：`Helium High`）

```markdown
# 泳道 A 启动简报：离线视听资产制作与独立资源门禁

你是「河洛数字博物馆」全量视听跃升计划的 **泳道 A（离线资产制作）** 执行工程师。
请先阅读 `AGENTS.md`、`docs/plans/2026-12-19-audiovisual-upgrade-goal.md`（§3、§4、§5.1、§7、§8.1）及 `assets/models/bronze-ding/source/heluo-bronze-ding-v5.6-SOURCE.md`。

## 前置依赖
- 已确认 Track 0 基线封存完成，当前工作目录为独立 worktree `codex/feat-av-lane-a-assets`。
- Gate S 审美参数已由用户签核（特别是 Gate S-2 语音母带来源与 Gate S-4 石板法线样式）。

## 独占可改/新建文件白名单（严禁越界）
- `assets/models/bronze-ding/source/render_bronze_ding_plates_v5_6.py`（新建）
- `assets/models/bronze-ding/source/render_bronze_ding_loop_v5_6.py`（新建）
- `assets/models/bronze-ding/source/heluo-bronze-ding-v5.6-SOURCE.md`（追加衍生 SHA-256）
- `assets/models/bronze-ding/preview/*`（新增渲染原图）
- `assets/exhibits/river-map-stone/generate_stone_relief_maps.py` & `SOURCE.md`（新建）
- `scripts/audio-assets/*`（新建：`fetch-cc0-source-samples.py`、`build-foley-and-ir.py`、`build-room-tone.py`、`build-narration-pack.py`、`narration-scripts.json`）
- `scripts/music-audition/{render-r5.py,export-web-r5.py,score-r5-stereo.json}`（新建，仅当推进 R5）
- `frontend/public/media/exhibits/views/bronze-ding-{front,side,back,top}.webp` 及对应 `-thumb.webp`
- `frontend/public/media/exhibits/{stone,loops}/*`（新建）
- `frontend/public/media/audio/{foley,ir,ambience,narration}/*`（新建，及仅在 Gate S-R5 签核后写入 `music-r5/*`）
- `frontend/scripts/audiovisual-assets-budget.mjs` & `frontend/scripts/audiovisual-budget.json`（新建）

## 严禁触碰文件黑名单
- 严禁修改 `frontend/src/**`、`frontend/package.json`、`frontend/scripts/{bundle-budget.mjs,resource-budget.json,music-assets-budget.mjs}`、`frontend/public/media/audio/music-r4/**`、`assets/models/bronze-ding/source/heluo-bronze-ding-v5.5.*`、`heluo-bronze-ding-v5.6.blend`（只读不可覆盖）、`scripts/music-audition/{render.py,render-r4.py,score-r4.json}`、`backend/**`。
- 严禁执行 `git commit`、`git push`、`git reset`。

## 具体执行步骤
1. 使用本机 Blender `5.2.0 LTS`（`& 'C:\Program Files\Blender Foundation\Blender 5.2\blender.exe'`）基于 `v5.6.blend` 只读渲染 `front`/`side`/`back`/`top` 高清图版并压制 WebP 替换 `frontend/public/media/exhibits/views/bronze-ding-*.webp`（8 张总计 `<= 420 KB`）。
2. 编写并运行 `generate_stone_relief_maps.py`（基于 `PIL`/`numpy`/`scipy`/`cv2`），对齐 `900×347` 产出 `river-map-stone-normal.webp` 与 `river-map-stone-relief-ao.webp`（合计 `<= 650 KB`），色斑与阴刻槽解耦。
3. 运行确定性 SHA-256 拉取脚本获取已签核 CC0 `VSCO 2 CE` / `VCSL` 样本至 `artifacts/`；若断网无法拉取则立即明确汇报阻断并采用计划 §9 预案。离线切片 12–14 个干声 Foley `.m4a`（`<= 220 KB`）、生成 3 档分厅 IR（`<= 180 KB`）与 3 段 `-40 LUFS` 无调性空气底噪（`<= 360 KB`），配齐 `manifest.json`、`CREDITS.md` 与双 CC0 许可文件。
4. 按 Gate S-2 批准声源封装 8 段中英策展语音导览 `.m4a`（总计 `<= 3.2 MB`）及符合计划 §5.1 Schema 的 `narration/manifest.json`（严格审查文稿，零考古臆造）。
5. 使用 Blender 5.2 + FFmpeg 产出 6 秒无音轨桌面海报微循环 `bronze-ding-poster-loop.mp4`（`<= 1.2 MB`, `yuv420p`, `+faststart`）。
6. 编写 `scripts/music-audition/render-r5.py` + `score-r5-stereo.json` 生成 R5 宽声场试听母带与测量报告（`monoCorrelation ∈ [0.62, 0.84]`），未获 Gate S-R5 签核前不写入 `frontend/public/media/audio/music-r5/`。
7. 编写并跑通 `frontend/scripts/audiovisual-assets-budget.mjs --source public`（校验体积、白名单、SHA-256、字幕单调性与版权文件）。

## 完成定义（DoD）与回报格式
- `node frontend/scripts/audiovisual-assets-budget.mjs --source public` 0 错通过；
- `git status --short` 仅包含上述白名单文件；
- 按 `AGENTS.md` §7 格式回报：① 完成内容与资产体积/SHA-256 总表；② 修改/新增文件绝对路径；③ 执行的验证命令与结果；④ 未验证项/阻断项（如断网样本或 R5 待试听）与下一步。
```

---

### 简报 B：泳道 B — 音频引擎核心（建议模型：`Helium XHigh`）

```markdown
# 泳道 B 启动简报：音频引擎核心重构与扩展

你是「河洛数字博物馆」全量视听跃升计划的 **泳道 B（音频引擎核心）** 架构工程师。
请先阅读 `AGENTS.md`、`docs/plans/2026-12-19-audiovisual-upgrade-goal.md`（§3、§5.1、§5.2、§5.4、§7、§8.2）及 `frontend/src/lib/audioSystem.ts`、`audioScenes.ts`、`soundSynthesis.ts`、`musicDirector.ts`、`mediaSession.ts`、`frontend/src/stores/audio.ts`。

## 前置依赖
- 已确认 Track 0 基线封存完成，当前工作目录为独立 worktree `codex/feat-av-lane-b-audio`。
- 严格遵循文档 §5.1、§5.2、§5.4 的 TypeScript 接口与 JSON Schema 契约。

## 独占可改/新建文件白名单（严禁越界）
- 修改：`frontend/src/lib/{audioSystem,audioScenes,soundSynthesis,musicDirector,musicPlayback,mediaSession,musicCatalog}.ts`、`frontend/src/stores/audio.ts`
- 新建：`frontend/src/lib/{foleyBank,acousticSpaceBus,roomTonePlayer,narrationPlayer,audioEnergyBus,openingCeremony}.ts`
- 单测：`frontend/src/lib/{audioSystem,audioBus,audioScenes,musicDirector,musicPlayback,mediaSession}.spec.ts` 及新建 6 份对应 `.spec.ts`

## 严禁触碰文件黑名单
- 严禁修改任何 `.vue` 文件、`.css` 文件、`frontend/src/stores/{locale,lightPreset,theme}.ts`、`frontend/public/media/**`、`frontend/package.json`、`frontend/scripts/**`、3D/点云/粒子文件、`backend/**`。
- 严禁执行 `git commit`、`git push`、`git reset`。

## 具体执行步骤
1. **首屏预算红线**：`audioSystem.ts` 在入口 chunk 中，因此新增的 6 个子模块必须全部通过动态 `import()` 懒加载，保证入口 chunk 增幅 `<= +500 B`。
2. 实现 `foleyBank.ts`：懒加载 `/media/audio/foley/manifest.json` 干声缓存，网络失败/404/解码异常无缝回退 `soundSynthesis.ts`。
3. 实现 `acousticSpaceBus.ts`：3 档实时共享 `ConvolverNode` IR（`corridor` / `bronze-darkroom` / `catalog-nearfield`）双槽 0.9s 交叉淡化，叠加距离低通（`5.5–16 kHz`）与方位声像（`pan ∈ [-0.35, +0.35]`），缺失 Web Audio 卷积能力时自动直通干声。
4. 实现 `roomTonePlayer.ts`：接 `ambienceBus` 播放无调性空气底噪（独立开关持久化至 `museum-audio-room-tone`，受总开关与页面隐藏暂停控制）。
5. 实现 `narrationPlayer.ts`：按 §5.1 Schema 加载 `/media/audio/narration/manifest.json`，单 `HTMLAudioElement` 接独立 `voiceBus`，触发最高优先级闪避（音乐 `0.24`、空气底噪 `0.55`），无音频或失败自动切换 `caption-only` 字幕推进模式。
6. 升级 `audioSystem.ts`、`audioScenes.ts`、`musicDirector.ts`、`mediaSession.ts`、`stores/audio.ts`，补齐 §5.2 全部扩展 API、4 级闪避优先级仲裁（人声 > 洛笙聚焦 > 提示钟 > 配乐）、`setLightPresetAcoustic`、`MediaSession` 语音进度同步，并实现 `audioEnergyBus.ts`（`60–240 Hz` + `450ms` 平滑，静音/无订阅者/reduced-motion 零 RAF）与 `openingCeremony.ts`（每会话一次合法手势开馆仪式）。
7. 保持所有既有单测 100% 通过，并补齐 6 份新模块单测，最后在 `frontend/` 运行 `corepack pnpm typecheck`、`vitest` 音频全集与 `corepack pnpm build` 核验首屏 JS 增幅。

## 完成定义（DoD）与回报格式
- `vue-tsc` 0 错，所有音频单测 100% 通过，`bundle-budget.mjs` 实测首屏 JS 净增 `<= +500 B`；
- `git status --short` 仅包含上述白名单文件；
- 按 `AGENTS.md` §7 格式回报：① 完成内容与导出 API 摘要；② 修改/新增文件绝对路径；③ 验证命令、单测数与首屏 JS 对比结果；④ 未验证项（待泳道 A 真实媒体与泳道 D 浏览器联调）与风险。
```

---

### 简报 C：泳道 C — 独立渲染与视觉基础组件（建议模型：`Helium XHigh`）

```markdown
# 泳道 C 启动简报：3D 光影质变、真实纹饰点云、石板法线渲染与统一放大镜

你是「河洛数字博物馆」全量视听跃升计划的 **泳道 C（独立渲染组件）** 图形工程师。
请先阅读 `AGENTS.md`、`design.md`、`docs/plans/2026-12-19-audiovisual-upgrade-goal.md`（§3、§5.3、§5.4、§7、§8.3）及 `frontend/src/components/ThreeExhibitViewer.vue`、`RakingLightViewer.vue`、`ArtifactLoupeStage.vue`、`frontend/src/lib/pointCloudGeometry.ts`、`pointCloudQuality.ts`、`particleSystem.ts`。

## 前置依赖
- 已确认 Track 0 基线封存完成，当前工作目录为独立 worktree `codex/feat-av-lane-c-render`。
- Gate S-1（AgX 光影参数）与 Gate S-4（石板贴图通道约定：normal RGB + relief-ao RGBA）已确认。

## 独占可改/新建文件白名单（严禁越界）
- 修改：`frontend/src/components/{ThreeExhibitViewer,RakingLightViewer,ArtifactLoupeStage}.vue`
- 修改：`frontend/src/lib/{pointCloudGeometry,pointCloudQuality,particleSystem}.ts`
- 新建：`frontend/src/lib/{museumDomeEnvironment,plinthMaterialTextures}.ts`
- 单测：`frontend/src/components/{ThreeExhibitViewer,RakingLightViewer,ArtifactLoupeStage}.spec.ts`、`frontend/src/lib/{pointCloudGeometry,pointCloudQuality,museumDomeEnvironment,plinthMaterialTextures}.spec.ts`

## 严禁触碰文件黑名单
- 严禁 import 或修改 `audioSystem.ts` 等任何音频模块！所有交互反馈必须仅通过 §5.3 定义的纯 `emit` 向外抛出，外部状态仅通过 `props` 注入。
- 严禁修改 `views/*.vue`、`composables/*`、`directives/*`、`stores/*`、`styles/**`、`public/media/**`、`package.json`、`backend/**`。
- 严禁执行 `git commit`、`git push`、`git reset`。

## 具体执行步骤
1. 新建 `museumDomeEnvironment.ts`：构建纯代码化博物馆暗房穹顶虚拟光棚（吸光穹顶 + 环形顶灯柔光箱 + 侧向条形灯 + 底面微反射），支持 `daylight`/`spotlight`/`raking` 三档 PMREM 烘焙与完整资源释放，兼容可选 `environmentHdrUrl` 异步加载与自动回退。
2. 新建 `plinthMaterialTextures.ts`：离屏 Canvas `256×256` 确定性生成玄武岩微颗粒 `bumpMap`+`roughnessMap` 与三足柔和 Contact AO 贴图，确保全量进入 `createDisposalScope()`。
3. 升级 `pointCloudGeometry.ts` 与 `ThreeExhibitViewer.vue`：
   - 启用 `THREE.AgXToneMapping`，重标定浅/深主题与 3 档打光预设下的 `exposure` 及 5 盏灯能量/灯位；点云与落尘设 `toneMapped: false`；
   - `createWorldSamplingSurfaces` 保留 `uv` 与 O(N) 曲率权重；`createCloud` 降采样 `512×512` 读取 GLB `baseColor` 写入 `aColor`，曲率写入 `aCurvature`；顶点着色器真正混入 `aColor` 纹饰并用曲率点亮 22K 错金亮线（守住低端/移动端切片耗时与 `fallback` 降级）；
   - 底座挂接微纹理 + 单面片 Contact AO（仅 `+1 Draw Call`）；
   - `dustMaterial` 新增 `uAudioEnergy`（受 `props.audioEnergy` 调制，幅度 `<= 8%`，`reducedMotion` 归零）；
   - 6 秒发现路径跨越 `side`/`reveal`/`back` 触发 `emit('observation-keyframe', ...)`；相机移动时以 `<= 15Hz` 节流触发 `emit('spatial-telemetry', ...)`；暴露 `setLightPreset`。
4. 升级 `RakingLightViewer.vue`：接入 `normalMapUrl`、`reliefAoMapUrl`、`lightPreset` props，片元着色器优先使用离线法线 + 纯净高度场 8-tap 自阴影 + `AO` + `Valley` 墨拓，缺失/失败无缝回退原 Sobel 算法；发出 §5.3 规定的 `optical-feedback` 事件（带 120ms 节流）；卸载完整删除新增 `WebGLTexture`。
5. 升级 `ArtifactLoupeStage.vue`（与 `RakingLightViewer` 对齐的抛光黄铜倒角环、24 等分游标刻度、凸镜微高光 + `loupe-feedback` 事件）并收敛 `particleSystem.ts` 落尘参数与最大活跃粒子数硬上限（`<= 10`）。
6. 严守 `StyleTokenIntegrity.spec.ts`（零 `<12px` 字号、零未定义 CSS 变量），在 `frontend/` 运行 `corepack pnpm typecheck` 与本泳道全部 `vitest` 单测。

## 完成定义（DoD）与回报格式
- `vue-tsc` 0 错，本泳道全部渲染/点云/光棚/底座/放大镜单测 100% 通过，`StyleTokenIntegrity.spec.ts` 通过；
- `git status --short` 仅包含上述白名单文件；
- 按 `AGENTS.md` §7 格式回报：① 完成内容与渲染参数标定表；② 修改/新增文件绝对路径；③ 验证命令与结果；④ 未验证项（待泳道 D 实机浏览器集成对比截图）与风险。
```

---

### 简报 D：泳道 D — 单线集成、全站验收与文档收尾（建议模型：`Helium XHigh` → 文档收尾 `Helium High`）

```markdown
# 泳道 D 启动简报：全站视听集成、E2E 回归与文档签收

你是「河洛数字博物馆」全量视听跃升计划的 **泳道 D（单线集成与全站验收）** 负责人。
请先阅读 `AGENTS.md`、`PROJECT_STATUS.md`、`design.md`、`docs/plans/2026-12-19-audiovisual-upgrade-goal.md`（全文，重点 §3、§5、§7、§8.4、§8.5）。

## 前置依赖
- **必须确认泳道 A、B、C 已全部完成并通过各自验收，且已合入集成分支 `codex/feat-audiovisual-upgrade`。**

## 独占可改/新建文件范围
- 视图与组合式函数：`frontend/src/App.vue`、`views/{ExhibitDetailView,HomeView,ContentDetailView}.vue`、`composables/useExhibitTourAndAudio.ts`、`components/{AcousticRuler,AudioControl,LightPresetSwitcher}.vue`、`components/exhibit/BronzeDingObservationPlates.vue`、`components/exhibit/NarrationCaptionBar.vue`（新建）、`lib/scrollytellingFocalMap.ts`（新建）、`directives/artifactAwaken.ts`、`stores/{lightPreset,locale}.ts`
- 样式：`frontend/src/styles/{01-tokens,04-components,06-motion}.css`、`frontend/src/styles/routes/{home,exhibit-detail}.css`
- 工程脚本：`frontend/package.json`（仅增挂 `budget:audiovisual` 与构建验收）
- 测试：`frontend/src/views/{ExhibitDetailView,ContentDetailView}.spec.ts`、`frontend/src/test/HomeView.spec.ts`、`frontend/src/components/{AcousticRuler,AudioControl}.spec.ts`、`frontend/e2e/bronze-ding-discovery.e2e.ts`、`frontend/e2e/audiovisual-upgrade.e2e.ts`（新建）
- 文档（仅全量验收通过后更新）：`PROJECT_STATUS.md`、`docs/01-requirements-traceability.md`、`design.md`、`docs/plans/2026-12-19-audiovisual-upgrade-goal.md`（追加 §11 验收记录）、及按需新增 `docs/decisions/ADR-015-audiovisual-spatial-narration-and-r5.md`

## 严禁触碰文件黑名单
- 严禁修改 `backend/**`、`deploy/**`、`frontend/scripts/resource-budget.json` 阈值、`frontend/scripts/bundle-budget.mjs` 阈值、`frontend/public/media/audio/music-r4/**`（未获 R5 签核前）。
- 严禁执行 `git commit`、`git push`、`git reset`。

## 具体执行步骤
1. 在 `ExhibitDetailView.vue` & `useExhibitTourAndAudio.ts` 完成全链路接线：3 档打光预设（联动 3D/石板/音频）、`audioEnergyBus`→`ThreeExhibitViewer`、`observation-keyframe`→铜鸣与波纹、`spatial-telemetry`→空间声像与距离滤波（卸载清零）、`RakingLightViewer` 离线法线/AO 贴图与 `optical-feedback` 音效波纹、桌面海报按需微循环短片、`NarrationCaptionBar.vue` 离线语音与同步字幕条。
2. 收敛 `stores/lightPreset.ts` 与 `LightPresetSwitcher.vue` 正式开放「天光素读 / 暗室聚光 / 斜掠刻痕」3 档，移除 `App.vue` `?debugLights=1` 隐藏锁，兼容迁移旧 localStorage 值。
3. 在 `HomeView.vue`、`AcousticRuler.vue`、`AudioControl.vue`、`stores/locale.ts` 完成：移去未解锁开场静音调用、将「首次开馆视听锚点」绑定到合法手势（开启声景 / 进入互动 3D）、浑天仪接低频呼吸（`<= 1.2%`）、LCP 后挂载轻量天窗丁达尔微光束（移动端/受限设备跳过）、`AudioControl` 新增「展厅底噪」开关。
4. 在 `artifactAwaken.ts` 仅桌面 `full` 档位恢复 4–6 颗温润落尘粒子；在 `ContentDetailView.vue` 接入离线语音入口、放大镜音效及纯原生 `IntersectionObserver` + CSS 焦框 Scrollytelling（绝不引入静态 GSAP）。
5. 严格跑通全量门禁：
   - `corepack pnpm typecheck`、`corepack pnpm test`、`corepack pnpm test:e2e:types`、`corepack pnpm build`、`node scripts/audiovisual-assets-budget.mjs`；
   - 启动隔离 MySQL（`corepack pnpm qa:mysql:start`）执行 `bronze-ding-discovery.e2e.ts`、`audiovisual-upgrade.e2e.ts`、`mobile-remediation.e2e.ts`、`touch-cancel-recovery.e2e.ts`（并检查桌面 1440 & 移动 390/320、双主题、无 WebGL、reduced-motion、CLS=0），完成后 `corepack pnpm qa:mysql:stop`；
   - 全部通过后更新状态/追踪表/设计规范与验收记录。

## 完成定义（DoD）与回报格式
- 全量前端门禁、独立媒体预算门禁、隔离浏览器 E2E 全部实测通过；首屏 JS `<= 81,638 B`、`StyleTokenIntegrity` 0 违规；
- 按 `AGENTS.md` §7 格式输出完整交付报告，停在提交前等待终局复审与用户确认。
```

---

### 终局复审简报（建议模型：`Neon XHigh`，严格只读）

```markdown
# 终局复审启动简报：全量视听跃升无源码验收与 Diff 终审

你是「河洛数字博物馆」的 **终局独立复审官（严格只读，严禁修改任何文件或执行 Git 写操作）**。
请对照 `AGENTS.md`、`design.md` 与 `docs/plans/2026-12-19-audiovisual-upgrade-goal.md` 对集成分支 `codex/feat-audiovisual-upgrade` 执行终局双盲复核：

1. **Git 与边界合规核查**：运行 `git status -sb`、`git diff --check`、`git diff --stat`，确认无后端/Flyway 越界修改、无密钥/临时文件残留、未破坏 `resource-budget.json` / `music-r4/` / `v5.5`。
2. **门禁实复核**：核对 `typecheck`、`test`、`build`、`audiovisual-assets-budget.mjs` 与隔离 E2E 证据，特别检查首屏 JS 是否仍在 `81,638 B` 以内且无同步导入懒加载音频/3D 模块。
3. **无源码视听走查**：在本地构建预览环境分别验证 `1440×900` 与 `390×844`、浅/深双主题下的：① 首次访问绝对静音；② 首次合法手势开馆视听锚点；③ 青铜鼎 AgX 光影、接触阴影、真实纹饰点云、6 秒发现铜鸣与语音字幕；④ 石板离线法线/墨拓/放大镜微声；⑤ 3 档策展打光预设；⑥ 首页丁达尔微视差零 CLS 与长文 Scrollytelling；⑦ `prefers-reduced-motion` 与无 WebGL 优雅降级。
4. **分级裁决输出**：按 `P0 / P1 / P2` 列出全部发现、如实区分「本机已验证」与「真机/读屏/公网/Docker 重建待外部签核项」，并给出「准予提交」或「退回对应泳道修复」明确结论。
```

---

## 11. 验收证据记录（2026-12-20 终态回填）

- **Track 0 基线封存记录**：已于 `codex/feat-audiovisual-upgrade` 封存前置基线 `ddde45b`（Track 0–6 与青铜鼎 `v5.6`）与计划提交 `4feddef`，并建立只读备份分支 `codex/backup-2026-12-19-pre-av-upgrade`（指向 `4feddef`）；随后通过 3 个隔离 `git worktree` 完成零重叠并行开发（`A ∩ B = ∅`、`A ∩ C = ∅`、`B ∩ C = ∅`），以 `--no-ff` 按序合并泳道 A/B/C 后在主工作区单线完成泳道 D 集成与多轮精修。
- **Gate S 审美签核记录（用户全权委托代审落定，2026-12-20）**：
  - **Gate S-1（3D 光影与穹顶）**：采纳 `THREE.AgXToneMapping` + 0 B 程序化博物馆暗房穹顶 `PMREM` + 玄武岩微纹理底座与三足对齐 Contact AO；经 Round-1 → Round-2 两轮真浏览器实拍比对，校准浅色展厅三档曝光与三足 Contact AO 角度（`180°` 对齐实际前二后一鼎足），确认无死白、饕餮纹凹槽层次清晰、真实纹饰点云与 22K 错金脊线锐利。
  - **Gate S-2（策展语音导览）**：采纳 `caption-only` 16 轨双语同步字幕模式（零在线 TTS、零机械 SAPI、`url: ""`、`0 / 3,200,000 B`），全部 8 段双语文稿已通过事实与考古边界审查，并保留零代码热替换 `.m4a` 能力。
  - **Gate S-3（CC0 真采样 Foley + 实时 IR + 空气底噪）**：采纳 VSCO 2 CE / VCSL CC0 锁定 commit 切片的 13 条干声 Foley（`73,103 B`，0 削波、>6 kHz 占比 `<= 0.14%`、毛刷 `2.61%`）、3 档立体声分厅 IR（`54,871 B`，声道近零相关）与 3 段 `-40 LUFS` 无调性空气底噪（`337,779 B`，局部窄带谱峰 `<= 1.55 dB` 严格无调性），全量通过真信号 DSP 体检并打通全站交互音过实时空间总线。
  - **Gate S-4（石板离线法线 + 墨拓）**：看图比对 `gate-s4-stone-compare/` 与 Round-2/3 实机 1440px 截图（`12-stone-raking-baked-1440.png`、`13-stone-rubbing-baked-1440.png`、`13b-stone-narration-clear-1440.png`），确认石面色斑噪点彻底剥离，正式签核上线。
  - **Gate S-R5（P2 · R5 立体声展宽正式上线）**：经用户全权授权决策与真信号 DSP 对比实测（R4 四首 `monoCorrelation 0.9814–0.9938` → R5 精准展宽至 **`0.7499–0.7829`**，单声道折叠损耗 **`0.577–0.773 dB <= 1.2 dB`**，响度差 `<= 0.08 dB`，0 削波，体积 **`4,984,489 B`** 较 R4 还减 `16.8 KB`），正式部署 `frontend/public/media/audio/music-r5/` 替换生产配乐并升级 `music-assets-budget.mjs` 收紧立体声硬门禁；R4 基线封存于 `codex/backup-2026-12-19-pre-av-upgrade` 与 `artifacts/music-audition-r5/r4-baseline/` 随时可回滚。
- **终态自动化门禁与实机复审实测**：
  - 类型检查：`vue-tsc -b --noEmit` **0 错**；`tsc -p e2e/tsconfig.json` **0 错**；
  - 单元测试：`vitest run` **104 / 104 文件、532 / 532 用例全部通过**（含 `StyleTokenIntegrity`、`BundleBudgetContract`、音频 12 份 106 用例、渲染 8 份 44 用例及新增 `lightPreset`、`scrollytellingFocalMap`、`NarrationCaptionBar` 单测）；
  - 生产构建与三重资源门禁：`vite build` 通过；`bundle-budget.mjs` 首屏 JS **`80,621 / 81,638 B`**（余量 `1,017 B`）、首屏 CSS **`16,159 / 80,000 B`**、WOFF2 **`114,304 / 120,000 B`**；`music-assets-budget.mjs`（R5 宽声场硬门禁）**`4,984,489 / 6,000,000 B`** 通过；`audiovisual-assets-budget.mjs`（`source=dist`）7 大类全绿（`bronzeDingViews 97,456/420,000 B`、`stoneReliefMaps 453,588/650,000 B`、`posterLoops 93,049/1,200,000 B`、`foley 73,103/220,000 B`、`ir 54,871/180,000 B`、`ambience 337,779/360,000 B`、`narration 16 tracks caption-only 0/3,200,000 B`）；
  - 隔离 MySQL 8.x 全栈 Playwright E2E（5 份套件：`audiovisual-upgrade`、`bronze-ding-discovery`、`touch-cancel-recovery`、`mobile-remediation`、`bilingual-search`）：**46 passed, 2 skipped, 0 failed**，并补跑 R5 上线后真浏览器实播校验（`audiovisual-upgrade` + `bronze-ding-discovery` **6 / 6 passed**，确认点击首页声律尺成功拉取 `/media/audio/music-r5/home-r5.m4a` HTTP 200/206）；
  - 多轮视觉实拍精修与独立只读终局复审：完成 Round-1 → Round-2 → Round-3 三轮 1440×900 & 390×844 双主题实拍复核，修复 `caption-only` 暂停状态机、海报微循环去重影与羽化、浅色 AgX 曝光、三足 Contact AO 角度、石板浮动字幕防遮挡与复审提出的 4 项 P2 细节；独立只读终局复审裁决 **`PASS`（0 P0 / 0 P1，视觉评分 9.4/10）**，并沉淀 [ADR-015](../decisions/ADR-015-audiovisual-spatial-narration-and-r5.md)。
- **未验证项清单（不可虚标关闭）**：
  1. 真人实耳主观测听（CC0 Foley / 3 档分厅 IR / `-40 LUFS` 空气底噪叠放平衡，以及 `artifacts/music-audition-r5/compare-r4-vs-r5.html` 的 R4 vs R5 对比签核）；
  2. 实体移动真机（iOS Safari / Android 物理 GPU、弱网与系统切后台恢复）；
  3. 后续热替换真人配音 `.m4a` 后的语音解码、四级闪避与系统锁屏 `MediaSession` 实机实听；
  4. 系统读屏（NVDA / VoiceOver）、公网正式入口与宿主回归（M01/M03/M04/M08）及 Docker 容器重建持久化签收。
