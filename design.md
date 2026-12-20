# Design — 河洛数字博物馆（Heluo Editorial 3.0）

> 全站锁定设计系统。新增或修改任何页面前必须先读取本文件；必须扩展本系统的 `@layer` 与 OKLCH 语义令牌，禁止在页面中临时发明孤立色板、硬编码 `#hex/rgb` 或新增散装补丁 CSS。
>
> *2026-08-15 Tactile UI 历史专项验收归档于 [docs/archive/design-qa-2026-08-15-tactile-ui.md](docs/archive/design-qa-2026-08-15-tactile-ui.md)。*

## Genre & Aesthetic Direction

- **美学定位**：`Heluo Editorial 3.0` —— 当代国际数字博物馆画册与静谧数字展厅的融合。浅色主题为**「清透当代美术馆宣白 · Crisp Museum Paper」**，深色主题为**「冷夜玄青 / 苍冥曜石黑 · Cold Obsidian Gallery」**，管理后台采用独立**「极净典藏白灰 · Archivist Neutral」**工作台令牌。
- **核心原则**：克制、精准、呼吸感、以器物为主角。以冷暗建筑空间衬托暖香槟鎏金、青铜粉绿锈与朱砂红；通过 1px 细线边框、清晰表面明度阶梯、非对称画册构图与微克制动效营造高级质感，严禁厚拟物投影、双层塑料边框、浑浊暖棕泥感或高饱和渐变装饰。

## CSS Architecture (`@layer`)

全局样式严格收敛于 `frontend/src/styles/` 18 份分层文件 + `frontend/src/assets/luosheng-palette.css`（**总计 19 个 CSS 文件**），所有页面与组件样式均必须归位 `@layer`：

```css
@layer reset, tokens, base, surface, components, views, overrides;
```

1. **基础与首屏入口 7 层（`main.ts` 顺序导入）**：
   - `00-layers.css`：声明全局层叠顺序。
   - `01-tokens.css`：浅/深双主题 OKLCH 语义色板、暗房分级阶梯、矿物色谱、展示字体 `@font-face` 子集、间距、圆角、投影、动效曲线与 `--disabled-opacity`（零未引用兼容别名）。
   - `02-reset-base.css`：盒模型、`overflow-x: clip`、全站字号下限 `>= 12px`、中英排印基线与高对比焦点环。
   - `03-surfaces.css`：纸面（`.surface-paper`）、展台（`.surface-plinth`）、暗房展窗（`.surface-vitrine`）、三档玻璃材质（`data-glass="light|dark|compact"`）以及 `prefers-reduced-transparency` / `prefers-contrast: more` / `forced-colors`（含 `.surface-vitrine`）/ 弱端设备降级。
   - `04-components.css`：共享组件基元（`FluidButton`、`MuseumSearchField`、`StatusBadge`、`InlineStatus`、`LoadingSkeleton`、`BottomSheet` 交互态 `will-change`、`.acoustic-ruler--light-gallery` 瓷白声景尺等）。
   - `05-shell.css`：吸顶收缩导航栏（`72px -> 60px`）、`html[data-exhibit-darkroom="true"]` 暗房顶栏接管（D2 契约）、全局 `AmbientGalleryBackdrop`、3 栏页脚与移动端底部 Tab Bar（热区 `>= 48px`）。
   - `06-motion.css`：策展缓动曲线、跨路由 `active-artifact-plate` View Transitions、纯 CSS `@keyframes curatorial-fade-up` 内页入场、`PointerCursor` 仅限前台 `.app-shell:not(.app-shell--admin)` 生效及 `prefers-reduced-motion: reduce` 兜底（全站仅此一处使用 `reduce` 下 5 条 `!important`）。
2. **路由视图按需包 `@layer views`（`styles/routes/*.css`）**：
   - `routes/home.css`、`routes/exhibit-detail.css`、`routes/appointment.css`、`routes/luosheng-guide.css`（及随引导组件加载的 `assets/luosheng-palette.css`），全部包裹进 `@layer views`。
3. **管理后台按需拆包（`07-admin.css` + `styles/admin/*.css`）**：
   - 核心壳层入口 `07-admin.css` 仅聚合 `tokens-and-shell.css`、`toolbar-and-tables.css`、`drawers-and-governance.css`、`palette-and-responsive.css`（`~52 KB`，彻底移除未按需加载的看板/排班样式）；
   - `admin/dashboard-and-charts.css` 由 `AdminDashboardView.vue` 按需加载（自含其断点响应式，D3 浅色/深色分布卡覆盖）；
   - `admin/slots-and-checkin.css` 由 `AdminSlotsView.vue` / `AdminAppointmentsView.vue` 按需加载（自含其断点响应式）；
   - 后台零 `#hex`、零 `!important`、**零 Element Plus（`--el-` 归 0，使用原生 `AdminSelect`）**、零 `var(--font-display)` 标题、列表行去卡片嵌套改用水平细线分隔。

## Theme — OKLCH 语义三色板

### 浅色前台「清透当代美术馆宣白 · Crisp Museum Paper」
- `--surface-canvas`: `oklch(97.4% 0.008 84)` / `--surface-subtle`: `oklch(95.4% 0.010 84)` / `--surface-elevated`: `oklch(99.5% 0.003 85)`
- `--surface-plinth`: `oklch(94.6% 0.010 84)` / `--surface-vitrine`: `oklch(14.0% 0.006 238)`
- `--ink-primary`: `oklch(18.5% 0.008 238)` / `--ink-secondary`: `oklch(34.5% 0.009 236)` / `--ink-muted`: `oklch(45.5% 0.010 234)`（AA 达标）
- `--accent-jade`: `oklch(23.5% 0.014 238)` / `--accent-bronze`: `oklch(46.5% 0.072 68)` / `--accent-patina`: `oklch(44% 0.064 168)` / `--accent-seal`: `oklch(47.5% 0.142 26)`

### 深色前台「冷夜玄青 / 苍冥曜石黑 · Cold Obsidian Gallery」
- `--surface-canvas`: `oklch(12.2% 0.006 238)` / `--surface-subtle`: `oklch(15.2% 0.007 238)` / `--surface-elevated`: `oklch(18.2% 0.008 238)` / `--surface-plinth`: `oklch(14.6% 0.007 238)` / `--surface-darkroom`: `oklch(10.8% 0.006 238)`（形成清晰的冷暗明度阶梯）
- `--ink-primary`: `oklch(95.0% 0.004 86)` / `--ink-secondary`: `oklch(81.5% 0.006 228)` / `--ink-muted`: `oklch(68.0% 0.007 230)`
- `--accent-jade`: `oklch(82% 0.054 78)` / `--accent-bronze`: `oklch(75% 0.062 74)` / `--accent-patina`: `oklch(68% 0.072 168)` / `--accent-seal`: `oklch(65% 0.136 27)`
- 3D 展厅视觉统一：浅色采用通透山水玻璃屏风环形建筑大厅配浅冷灰白阶梯底座；深色与暗房模式切换冷曜石氛围 `#0d1014`（浅色雾 `#f4f3ef`）及镶金细圈黑曜展台，点云采用青铜粉绿锈 × 22K 错金铭文 × 银白高光核。

### 3D / 暗房顶栏接管契约（决策 D2） & 浅色看板统一约定（决策 D3）
- **D2 暗房顶栏接管**：仅当 `ExhibitDetailView` 处于暗房阶段（点云视角或斜射光/暗色展厅）同步设置 `html[data-exhibit-darkroom="true"]`，`05-shell.css` 将公开顶栏切入黑金暗房玻璃态（金丝激活下划线与可读文字）；在浅色默认 3D 模型展厅（`.exhibit-scene.is-light-gallery`）保持通透瓷白顶栏与 `.acoustic-ruler--light-gallery` 浅色声景标尺，不强塞黑条。
- **D3 后台极净白灰订单与图表秩序**：浅色管理后台下「入馆时段人气分布」花瓣罗盘覆盖使用纯白卡片、浅灰底槽与宋瓷/鎏金/翡翠实色系列（仅保留 `.admin-chart-card--darkroom` 钩子而在深色主题保持玄墨质感）；全后台页头压缩为无框单行，主题切换键下沉至桌面侧栏底部，线性表行仅留 `1px` 底隔线；`<= 640px` 移动端图表自动切换窄屏 `viewBox` 保障渲染字体等效 `>= 12px`，0 样本时居中覆盖柔和引导胶囊。

## Typography, Icons, Radii & Accessibility

- **展示字重子集 WOFF2 策略**：首屏核心汉字标题采用离线精简子集 `heluo-display-semibold-subset.woff2`（`<= 120,000 B`，剔除 ASCII 杂字，覆盖全部前台已知展示标题与首页策展汉字，可通过 `scripts/build-display-font-subset.py` 按 SQL/源码字表再生；`font-display: swap` + `theme-preload.js` 首帧异步防闪避让）。
- **最小字号与移动端防放大**：全站可见文字及 SVG 标签一律 `>= 12px`（CSS `<12px` 规则 `= 0`，`--text-xs: 0.75rem`）；`<= 767px` 移动端（含前后台所有筛选与表单）输入框、选择框 `font-size >= 16px` 防 iOS 自动缩放。
- **图标与圆角语法收敛**：全站功能图标统一 `24×24 viewBox`、圆角端点与 `stroke-width: 1.65`（零多档混用）；主要交互按钮与分段选项按钮统一使用 `var(--radius-sm)`（`6px`，仅声景尺与状态圆点/胶囊微标用 `var(--radius-pill)`）。
- **长文行宽与触控焦点**：`--reading-max: 68ch`、等宽 `.font-mono` / `tabular-nums`；交互控件热区 `>= 44px × 44px`（移动底栏 `>= 48px`）。

## Macrostructure Across Routes

- **首页（`/`）**：满屏主题感知封面 + 几何浑天细环与双主题高清器物视口 → 「礼 · 玉 · 河 · 洛」卷首眉题 → 5:7 非对称“一鼎之间”器物精读（3 看点左推镜联动 + `?focus=ear|motif|feet` 直达 3D）→ `1.35fr : 1fr : 1fr` 三脉画廊 → 描线预约邀请函 → 3 栏冷夜玄青页脚。
- **探索馆藏（`/explore`）**：极净检索栏与类目横带 → 无实框器物陈列与 120ms 悬停预取 / `active-artifact-plate` 共享元素一镜到底 → 文化专题延伸阅读。
- **文物/文章详情（`/artifacts/:slug`、`/articles/:slug`）**：60/40 展台（2.5× 黄铜游标微距镜与全屏暗房高清检视）+ 实体铭牌（矿物色谱与工艺线索签）→ `68ch` 图录长文 + 顶部古铜进度条 + 朱砂策展批注笺。
- **3D 展厅（`/exhibits`、`/exhibits/:slug`）**：数字重制与斜射光双展示厅 + 展柜内一键切柜、双层精简 HUD、移动端沉底预览卡整器露出、模型加载百分比条与 WebGL 优雅降级。
- **河洛文创（`/shop`）**：无外框开放买手画廊（独立编号与图文排版、实拍图零角标遮挡、灵感文物切片抽屉与模拟支付收藏出库笺）。
- **预约、个人档案、登录与 404（`/appointment`、`/profile`、`/login`、`/*`）**：365 天放号 / 14 天高亮 + 月份切换与自动预选首个可约日、`loadError` 防误报`--`、活字合印待钤印券与藏书票弹窗；个人中心嵌入观展手账；登录页无阻塞秒开双分栏；404「编号未录 · 待考残简」。
- **管理后台（`/admin`、`/admin/*`）**：`Archivist Neutral` 单行工作台、4 项 `tabular-nums` KPI、5 类原生策展 SVG 图表与真实 4 格数字资产（含「展陈分类体系」）、无套娃水平分隔表行与滑出预览抽屉。

## Motion & Fallback

- **EXHIBIT 01 青铜鼎观察**：首页看点先到海报，3D 首帧只邀请观察。以单行问题取代多层悬浮说明，沿用主题实色表面与 44px 操作区；开始时收起会提前揭示答案的标尺，先停侧面。访客自转或显式播放 Blender 6 秒路径，拖动、滚轮、方向键或触摸即时接管，减弱动效直接到对应机位。背面显示遮挡解释，图版与手札无需 WebGL。父容器不禁触，子画布按设备采用 `pan-y` 或 `none`。详见[验收方案](docs/plans/2026-12-13-bronze-ding-discovery-experience.md)。

- **内页零静态 GSAP & 首屏即开**：登录、探索、文创、预约、个人中心、专题/3D 列表与文章详情全面剥离静态 `gsap` 与 `ScrollTrigger`，改由纯 CSS `@keyframes curatorial-fade-up` + 原生 `IntersectionObserver` / Web Animations API 驱动（彻底消除 `visibility: hidden` 卡输入与首屏冗余包体）；`gsap` + `ScrollTrigger` 专供 `HomeView` 异步按需加载。
- **首页滚动叙事与 `matchMedia` 隔离**：`HomeView` 在 `performanceTier === 'full'` 且 `prefers-reduced-motion: no-preference` 时经 `gsap.matchMedia()` 挂载：开屏封面/浑仪 `scrub` 景深视差 +「一鼎之间」图版微缩落位 / 三脉画廊 `60ms` stagger / 预约函细线先描后文（全部 `once: true` 且 `onEnter` 瞬时过渡后 `clearProps`，确保首屏或回滚零隐身元素）。
- **光标隔离与硬件合成收敛**：`PointerCursor` 与 `PointerDotField` 仅服务公开前台展示区，管理后台路由彻底停用并还原原生指针；`will-change` 仅在拖拽/悬浮脉冲激活期挂载，3D 展厅卸载即释放全部 WebGL 上下文与几何纹理。

## Audiovisual Craft, Curatorial Lighting & Spatial Sound（2026-12-20）

- **3 档策展打光预设（正式开放）**：`stores/lightPreset.ts` 收敛为 `daylight`（天光素读）、`spotlight`（暗室聚光）、`raking`（斜掠刻痕）三档并无痛迁移历史缓存值；通过 `LightPresetSwitcher` 在 3D/石板展厅右上与移动档案中常驻开放，同步驱动 `html[data-light-preset]`、3D `AgXToneMapping` 三点灯组与程序化博物馆穹顶 `PMREM`、石板光源倾角以及音频主题滤波器亮度。
- **3D 材质与真实纹饰点云**：`ThreeExhibitViewer` 启用 `AgXToneMapping`、玄武岩哑光微纹理底座与三足对齐 Contact AO 接地阴影；点云模式（`toneMapped: false`）从 GLB 反照率贴图与法线曲率生成铜绿锈基色与 22K 错金脊线，并接收 `<= 8%` 幅度的强平滑音频低频包络呼吸（`prefers-reduced-motion` 或静音时零开销）。
- **光学石板离线法线与黄铜微距镜统一**：`RakingLightViewer` 加载离线预烘焙切线法线与 `Height/AO/Valley/Mask` 通道图（加载失败自动回退单图 Sobel），彻底剥离石面色斑噪点并强化乌金墨拓反差；`ArtifactLoupeStage` 升级为 24 等分抛光黄铜游标放大镜，与长文宽屏（`>= 1100px`）左侧纯原生 `IntersectionObserver` + CSS 焦框 Scrollytelling 协同。
- **空间声学、合法手势开馆锚点与离线策展字幕**：全站严格默认静音；首次合法手势触发一次会话级开馆青铜轻鸣与声律尺涟漪（静音态进入 3D 不消耗名额）；交互音采用 VSCO 2 CE / VCSL CC0 真采样并经实时共享 3 档分厅 `ConvolverNode` IR 与视角空间滤波输出，辅以 `-40 LUFS` 独立可开关无调性空气底噪；`NarrationCaptionBar` 提供 8 组双语策展同步字幕（支持热替换真人 `.m4a`、四级自动闪避与 `forced-colors`），按需资产统一由 `audiovisual-assets-budget.mjs` 独立把关（见 [ADR-015](docs/decisions/ADR-015-audiovisual-spatial-narration-and-r5.md)）。
