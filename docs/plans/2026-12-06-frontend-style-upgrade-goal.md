# 河洛数字博物馆：前端样式全方位升级与体系收敛 Goal 执行方案

> 版本：`v1（基于 oil-ui 10 轮全方位只读审查与双盲复核，2026-12-06）`
> 日期：2026-12-06
> 状态：待确认 / 就绪可执行（专为 `/goal` 长程无人值守推进设计）
> 关联需求：`F-01`、`F-02`、`F-03`、`F-05`、`F-06`、`F-08`、`F-09`、`F-12`、`F-13`、`F-14`、`N-03`、`N-06`
> 关联文档与事实源：[AGENTS.md](../../AGENTS.md)、[PROJECT_STATUS.md](../../PROJECT_STATUS.md)、[01-requirements-traceability.md](../01-requirements-traceability.md)、[design.md](../../design.md)、[bundle-budget.mjs](../../frontend/scripts/bundle-budget.mjs)、[resource-budget.json](../../frontend/scripts/resource-budget.json)

> [!IMPORTANT]
> **执行前 3 项设计规范裁定默认预案（Decision Defaults）**
> 为确保 `/goal` 启动后不因文档冲突而卡壳，本方案预设以下 3 项推荐默认决策；如用户有不同偏好，可在启动 `/goal` 时一句覆盖对应编号即可：
> - **D1（`design.md` 与现行结构差异及旧 `design-qa.md` 处理）**：以当前已通过 60 条 Playwright E2E 验证的前端宏观结构为准回写同步 [design.md](../../design.md)（更新 9→19 CSS 分层清单、WOFF2 子集策略、去 Element Plus 现状、三脉画廊/365 天月历说明），并将 2026-08-15 旧版 Tactile UI 的 [design-qa.md](../../design-qa.md) 归档至 `docs/archive/design-qa-2026-08-15-tactile-ui.md`。
> - **D2（浅色主题进入强制暗房 3D 展项的顶栏策略）**：在 `/exhibits/:slug` 强制暗房场景（如斜射光石板页及深色 3D 展厅态）下，让 `.site-header` 自动接管深色半透明顶栏，彻底消除浅白顶栏与黑画布间的生硬灰白过渡带。
> - **D3（浅色管理后台「入馆时段人气分布」玄墨暗房卡片）**：在浅色 `Archivist Neutral` 工作台模式下切换为纯净白灰配色（保持 1px 冷石墨细线与统一重心），深色后台模式下保留冷曜石暗房视觉锚点。

---

## 0. Goal 总目标、交付策略与完成红线（Done Definition）

本 Goal 旨在一次性消化 10 轮 `oil-ui` 审查定位出的 **47 项前端样式、可读性、跨端响应、控件语法、后台体验与 CSS 架构升级项**（含 7 项 P0、16 项 P1、16 项 P2、8 项 P3），将「河洛数字博物馆」的前后台视觉完成度、无障碍合规度与样式工程可维护性推升至**国际当代美术馆级标杆水准**。

全案拆分为 **Track 0 ～ Track 6**，严格执行**“单 Track 独立闭环 → 跑完本轮最小+模块门禁 → 截前后对比图核验 → 更新追踪表再进下一 Track”**纪律，严禁跨 Track 混改或破坏已有业务契约。

### 终局完成红线（Done Definition）

1. **类型、单测与契约门禁 100% 通过**：
   - `vue-tsc -b` 0 错；
   - `vitest run` 100% 通过（总用例数 `>= 474`，并新增未定义变量扫描、`< 12px` 字号红线与后台无自定义光标等自动化契约单测）；
   - `tsc -p e2e/tsconfig.json` 0 错。
2. **构建与双资源预算红线全绿**：
   - 首屏 JS gzip `<= 81,638 B`（基线 `77,751 × 1.05`，当前 `78,251 B`，**净余量仅 3.3 KB，严禁新增同步入口 JS**；Track 5 摘除内页静态 GSAP 预期进一步下降）；
   - 首屏 CSS gzip `<= 51,259 B`（基线 `48,819 × 1.05`，硬上限 `80,000 B`，当前 `15,736 B`）；
   - WOFF2 展示字体总大小 `<= 120,000 B`（目标 `90,000–115,000 B`，实现全站已知标题零混血缺字）；
   - R4 配乐门禁 `5,001,307 / 6,000,000 B` 保持不变。
3. **样式工程静态零违规**：
   - 全库无 fallback 未定义 CSS 变量 **`= 0`**（当前 8 个变量 / 19 处）；
   - `frontend/src/styles/admin/*.css` 保持 **`0` `#hex`、`0` `!important`、`0` `--el-`**；
   - 全站可见文字 `< 12px` 规则 **`= 0`**（当前 57 处）；
   - `styles/routes/*.css` 100% 纳入 `@layer views`，消除与 `@layer overrides` / `@layer surface` 的级联倒挂。
4. **`oil-ui` 真机多视口与自动化 Lint 门禁**：
   - 在隔离 MySQL 8.4 全栈环境（`http://127.0.0.1:4192`）使用 `shoot.mjs` 复扫全站前台 10 路由 + 后台核心工作台，覆盖 `320×568`、`390×844`、`800×900`、`1024×768`、`1440×900`、`1920×1080` 及浅/深双主题：
   - **`contrastLow = 0`**、**`smallText = 0`**、**`mobileSmallInput = 0`**、**`overflow = false`**、**`consoleErrors = []`**；
   - 探索、文物详情、文创商城、登录、后台文物/商品列表 `boxedGroups` 告警全部清零。
5. **E2E 与隔离双盲复审收口**：
   - 隔离真实 MySQL 8.4 全量 Playwright E2E（`60 passed`）回归全绿（如文案或结构微调涉及合理 E2E 断言，须先确认非业务退化再同步更新断言并留证）；
   - Track 6 派发**全新隔离的独立视觉盲审 Subagent**（按 `oil-ui` 存量润色评审，不给源码）与**独立轻量 UX 走查 Subagent**（确保隔离后端健康 200 状态跑通端到端核心路径）完成闭环复审。
6. **Git 与诚实边界纪律**：
   - 严禁触碰原有未跟踪目录 `docs/promo/`；
   - 严禁擅自关闭 `F-06`（公网 M01）与 `N-03`（真机/宿主/读屏）挂起项；
   - 全部完成后输出 diff 审阅清单并停止，**未经用户明确确认不执行 `git commit`、`git push` 或破坏性操作**。

---

## 1. 全局执行拓扑与 Track 总览

```mermaid
flowchart LR
  T0["Track 0: 基线冻结与分支准备"] --> T1["Track 1 (P0): 显性视觉崩坏止血与断点修复"]
  T1 --> T2["Track 2 (P0/P1): 对比度/暗色阶梯/WOFF2扩字/清零极小字"]
  T2 --> T3["Track 3 (P1): 前台策展降噪、任务页与3D/音频精修"]
  T3 --> T4["Track 4 (P1): 后台2.0极净瘦身、禁艺术光标与图表打磨"]
  T4 --> T5["Track 5 (P2): @layer归位、拆包、图标统一、滚动叙事与文档同步"]
  T5 --> T6["Track 6 (P0): 全量E2E、shoot.mjs前后拼图与独立双盲终审"]
```

| 阶段 | 优先级 | 核心目标 | 覆盖审查项数 | 风险等级 | 独立门禁 |
| --- | --- | --- | :---: | :---: | --- |
| **Track 0** | P0 | 建分支、冻结基线截图与数据、锁住契约测试防线 | — | 低 | `typecheck` / `vitest` / `build` 基线留档 |
| **Track 1** | P0 必做 | 消除拉伸 `+` 水印、修 1024/800/320/390 四大断点崩坏、修 8 个未定义 CSS 变量 | 13 项 | 低中 | 4 视口前后对比截图 + 未定义变量=0 + `vitest` |
| **Track 2** | P0/P1 必做 | 清零全部 WCAG `< 4.5:1` 对比度红灯、拉深色明度阶梯、WOFF2 扩字去混血、清零 57 处 `< 12px` 与移动端 `< 16px` 输入 | 9 项 | 中 | WCAG 自动复算 + WOFF2 缺字=0 + `shoot.mjs` `contrastLow=0 & smallText=0` |
| **Track 3** | P1 必做 | 前台全线去套娃与降噪（首页/探索/文物与文章详情/3D 与斜射光/预约/文创/登录/个人中心/音频/洛笙） | 14 项 | 中高 | 前台 10 路由 `boxedGroups=0` + 3D/预约/商城交互回归 |
| **Track 4** | P1 必做 | 后台禁用 `PointerCursor`、页头与表格去套娃瘦身、移动端 SVG 轴可读性、浅色罗盘协调与演示口径自洽 | 6 项 | 中 | 后台 9 工作台双主题+移动巡检 + `AdminQuality.spec.ts` |
| **Track 5** | P2 必做 | `routes/*.css` 入 `@layer views`、`AdminShell.css` 按需拆包、42 内联 SVG 收敛与圆角统一、内页去 GSAP + 首页滚动叙事、文档治理 | 5 项 | 中高 | CSS 预算下降 + `--motion` 探针验证滚动叙事 + 文档校验 |
| **Track 6** | P0 收口 | 隔离 MySQL 全量 E2E、全站前后拼图、独立无源码视觉盲审 + 独立真机 UX 走查、同步 `PROJECT_STATUS.md` | 全量复核 | 低 | E2E 全绿 + 独立双盲复审无 P0/P1 残留 |

---

## 2. Track 0：基线冻结、工作分支与契约快照（P0）

### T0.1 建立独立功能分支与脏文件隔离
- 从当前 `main`（`f72198a`）创建分支：`codex/feat-frontend-style-upgrade-v4`；
- 确认 `git status --short` 仅存在原有未跟踪目录 `docs/promo/`，全过程绝不修改、不清理、不暂存 `docs/promo/`。

### T0.2 锁定当前基线指标与静态扫描脚本
- 记录修改前基线：`vitest` 文件/用例数、`initialJsGzipBytes`、`initialCssGzipBytes`、`AdminShell.css` 体积、`woff2Bytes`、`totals.javascriptGzipBytes`、`totals.cssGzipBytes`；
- 保留 10 轮审查截图目录作为修改前（Before）基准，供后续 `--stitch` 前后对比拼图使用。

---

## 3. Track 1：P0 级显性视觉崩坏止血、跨端断点修复与失效变量清零

### T1.1 根治全站浅色背景巨型拉伸 `+` 水印（P0-1）
- **涉及文件**：[05-shell.css](../../frontend/src/styles/05-shell.css)（L9–L17）、[01-tokens.css](../../frontend/src/styles/01-tokens.css)（L89–L91）
- **根因**：浅色 `--surface-skylight-wash` 含 2 个逗号分隔渐变，使 `.app-shell` 的 `background-image` 展开为 4 层，循环匹配 3 项 `background-size`/`repeat` 导致第 4 层 `--pattern-yunlei` 被拉伸成 `100% 100% no-repeat`。
- **改动方案**：
  1. 将 `.app-shell` 的 `background-image` 改为单层平铺 `--pattern-yunlei`（`repeat` / `72px 72px`），将 `--surface-skylight-wash` 与 `--pattern-veil-gauze` 移至 `.app-shell::before`（`position: fixed; inset: 0; pointer-events: none; z-index: 0;`）或统一显式 4 项 `background-repeat` / `background-size`（并在深色将 `--surface-skylight-wash` 设为 `linear-gradient(transparent, transparent), linear-gradient(transparent, transparent)` 保持层数严格对称）；
  2. 优先推荐移至独立层或固定 4 层对称写法，并用单测守护层数一致性。
- **验收**：首页、探索、文物/文章详情、预约 5 页浅色 `1440×900` 整页截图中心巨型 `+` 彻底消失，72px 建筑隐纬微距十字均匀微弱呈现。

### T1.2 修复 `1024×768` 黄金宽屏顶栏文字撞车重叠（P0-2）
- **涉及文件**：[05-shell.css](../../frontend/src/styles/05-shell.css)（L215–L395、L736）
- **改动方案**：
  1. 新增 `@media (max-width: 1220px) and (min-width: 961px)` 紧凑桌面档位：隐藏 `.site-header .brand-copy small`（英文长副标 `HELUO DIGITAL MUSEUM`），收紧 `.site-header` 的 `gap`（`var(--space-4)`）与 `nav` 间距（`clamp(0.75rem, 1.6vw, 1.35rem)`）；
  2. 在 `<= 1120px` 隐藏 `.notebook-toggle span` 与 `.audio-toggle span`（仅保留清晰图标 + `aria-label`/`title`，保持 `44×44` 热区），即便管理员登录后多出「内容管理」第 5 项导航也有充裕净距。
- **验收**：`1024×768` 游客态与管理员登录态实拍零文字碰撞，品牌区、主导航、工具区边界清晰。

### T1.3 修复 `761px–960px` 平板首页青铜鼎裁切、声景尺腰斩与移动下方 128px 空白断层（P0-3）
- **涉及文件**：[home.css](../../frontend/src/styles/routes/home.css)（L20–L48、L284–L395、L534–L571）、[App.vue](../../frontend/src/App.vue)（动态挂 `has-floating-guide`）
- **改动方案**：
  1. 将 `.home-cover__ruler` 与 `.home-cover__foot` 避让固定 `.mobile-tab-bar` 的断点前移对齐至 `@media (max-width: 960px)`（在 `761px–960px` 预留 `bottom: calc(74px + env(safe-area-inset-bottom, 0px))` 净空或改入流式底部，绝不被底栏压住）；
  2. 在 `761px–1024px` 优化 `.corridor-home__hero-media` 的 `object-position`（如 `68% center`）与 `.home-cover__copy` 最大宽度（`min(420px, 48vw)`），确保青铜鼎完整入镜不切右耳；
  3. 修复 `<= 760px` 移动端 `.home-cover__ruler` 的 `margin-top: 84px` 产生的 128px 空白断层（改为 `margin-top: var(--space-4)`，并为首屏底部 `今日开放` 留足 `padding-bottom: calc(68px + var(--space-3))` 不贴底栏）；
  4. **条件化悬浮洛笙右避让**：仅当 `SiteGuide` 实际挂载时给 `document.documentElement` 加上 `has-floating-guide` 类，`.home-cover__ruler`、`.home-foot-link` 与 [05-shell.css](../../frontend/src/styles/05-shell.css#L711-L715) `.site-footer__bottom` 的右侧避让内边距仅在 `html.has-floating-guide` 下生效，默认关闭态下全站右边界 100% 笔直对齐。
- **验收**：`800×900` 青铜鼎完整、声景尺 100% 可见可点；`390×844` 整页无 128px 空洞；`1440×900` 顶栏/底栏/声景尺/页脚右轴线四线对齐。

### T1.4 修复 `320×568` 搜索按钮顶穿外框、热词圆饼与分类栏无滚动线索（P0-4）
- **涉及文件**：[04-components.css](../../frontend/src/styles/04-components.css)（L141–L270）、[ExploreView.vue](../../frontend/src/views/ExploreView.vue)
- **改动方案**：
  1. `.museum-search-field__control` 将写死的 `height: 46px` 改为 `min-height: 46px; height: auto;`，并在 `@media (pointer: coarse), (max-width: 760px)` 下让容器与 `.museum-search-field__submit` 同步对齐（如容器 `min-height: 52px; padding: 3px;`，按钮 `height: 44px; min-block-size: 44px;`），杜绝任何越界穿框；
  2. 探索页热门检索词在窄屏保持扁平胶囊外观（视觉高度 `32px` + 透明上下扩触区或紧凑 `padding: 0 0.85rem; min-height: 36px` 配行间净距，不再撑成 44px 胖正圆球）；
  3. 探索页分类 Tab 容器在窄屏溢出时加右侧渐变遮罩提示（`mask-image`）或允许优雅换两行，使后 3 个分类明确可发现。
- **验收**：`320×568` 与 `390×844` 实拍搜索按钮严格嵌套在边框内部，热词整齐不占屏，分类栏可发现后 3 项。

### T1.5 修复移动登录页主按钮掉出首屏、灰底输入态与冗余入口（P0-5）
- **涉及文件**：[LoginView.vue](../../frontend/src/views/LoginView.vue)
- **改动方案**：
  1. `<= 760px` 移动端将顶部建筑海报压缩至 `max-height: 112px`（去除高占位装饰胶囊 `河洛展馆 · 洛阳` / 坐标），分段器选中「登录」后隐藏下方重复的 `<h2>登录</h2>` 与冗余内部提示（“管理员账号登录后将进入后台工作台”），删掉底部与顶部 Tab 重复的左下角「创建账号」链接；
  2. 浅色模式登录输入框改用纯净 `--surface-elevated` 白底 + 清晰边框（区分正常输入态与禁用态）；
  3. 同步确保登录表单初始挂载不因 GSAP `autoAlpha: 0` 陷入 `visibility: hidden` 阻断首屏输入。
- **验收**：`390×844` 移动首屏完整显示「用户名」「密码」与主按钮「登录」（无需滚动），桌面端双主题观感依旧干净大气。

### T1.6 一次性清零全库 8 个无 fallback 未定义 CSS 变量（19 处失效样式）
- **涉及文件与精确映射**：
  1. [HomeCuratedChapters.vue](../../frontend/src/components/home/HomeCuratedChapters.vue#L500)：`var(--space-7)` → `var(--space-6)`（修复一鼎之间按钮粘连文字）；
  2. [AppointmentPassModal.vue](../../frontend/src/components/appointment/AppointmentPassModal.vue#L218)（7 处）与 [appointment.css](../../frontend/src/styles/routes/appointment.css#L919)（2 处）：`var(--ease-standard)` → `var(--ease-curatorial)`；
  3. [exhibit-detail.css](../../frontend/src/styles/routes/exhibit-detail.css#L279-L281)（3 处）：`var(--duration-normal)` → `var(--duration-ui)`；
  4. [palette-and-responsive.css](../../frontend/src/styles/admin/palette-and-responsive.css#L323) & `:508`：`var(--status-danger)` → `var(--status-negative)`（恢复低库存红字警告）；
  5. [AdminMediaUploader.vue](../../frontend/src/components/AdminMediaUploader.vue#L140-L152) & [AdminUsersView.vue](../../frontend/src/views/AdminUsersView.vue#L514-L548)：`--border-subtle` → `--border-hairline`、`--surface-sunken` → `--surface-subtle`、`--jade` → `--accent-jade`、`--ink` → `--ink-primary`。
- **验收**：编写前端自动化契约测试（扫描 `src/**/*.{css,vue}` 所有无 fallback `var(--*)` 必须在 `01-tokens.css` 或本地作用域有定义），实测未定义变量 `= 0`。

---

## 4. Track 2：WCAG AA 对比度达标、深色明度阶梯、WOFF2 扩字与 `< 12px` 清零（P0/P1）

### T2.1 深色 4 组状态徽章 + 后台浅色侧栏对比度校准 & 深色表面阶梯重塑（P0-7）
- **涉及文件**：[01-tokens.css](../../frontend/src/styles/01-tokens.css)（L140–L167、L258–L359）、[tokens-and-shell.css](../../frontend/src/styles/admin/tokens-and-shell.css)（L7–L80）、[theme.ts](../../frontend/src/stores/theme.ts)（L22）、[02-reset-base.css](../../frontend/src/styles/02-reset-base.css)（L160–L186）
- **改动方案**：
  1. **深色 4 组状态令牌提升至 WCAG AA `>= 4.8:1`**：
     - `--status-positive`: `oklch(78% 0.082 164)` / `--status-positive-bg`: `oklch(72% 0.076 164 / 0.11)`；
     - `--status-warning`: `oklch(82% 0.084 76)` / `--status-warning-bg`: `oklch(77% 0.080 76 / 0.11)`；
     - `--status-negative`: `oklch(76% 0.135 27)` / `--status-negative-bg`: `oklch(68% 0.136 27 / 0.12)`；
     - `--accent-bronze`（暗色 `--status-info`）在 `info-bg` 上提升至 `oklch(80% 0.064 74)` 或将 `--status-info-bg` 压至 `0.10`；
  2. **后台浅色次级文字达标**：[tokens-and-shell.css](../../frontend/src/styles/admin/tokens-and-shell.css#L14) `--ink-muted` 由 `oklch(54% 0.008 250)` 压深至 `oklch(47.5% 0.009 250)`（在 `--surface-subtle` 上实测 `>= 5.4:1`），同时将浅色图表 `--chart-series-4` 文本场景提供深金变体（`>= 4.6:1`）；
  3. **深色表面明度阶梯拉通**：将深色 `--surface-darkroom` 维持 `10.0%`、`--surface-vitrine` `10.8%`、`--surface-canvas` 抬至 `14.5%`、`--surface-stone-band` / `--surface-subtle` `17.5%`、`--surface-elevated` `21.0%`、`--footer-anchor-bg` `11.0%`，使卡片、暗房展柜、石板带与页脚拥有清晰的建筑面差（同步复核并兼容 `darkThemeCohesion.spec.ts` 契约）；
  4. **浅色交互输入框边界强化**：新增 `--border-control: oklch(24% 0.014 238 / 0.28)` 应用于原生 `input/textarea/select` 默认描边，告别低对比显示器下输入框隐形问题；
  5. **同步 `meta[name="theme-color"]`**：[theme.ts](../../frontend/src/stores/theme.ts#L22) 更新为与现行 OKLCH 画布精确匹配的 sRGB 值（浅色 `#f9f6f0`、深色 `#0c1015`）；同步排查首页深色 Hero 右上角坐标压聚光灯束对比度（加重顶边缘轻微渐隐罩）。
- **验收**：OKLCH→WCAG 脚本全表 `>= 4.5:1`；`shoot.mjs` 全站浅深双主题与后台看板 `contrastLow = 0`。

### T2.2 WOFF2 展示字体子集扩字工程（终结全站混血标题撕裂，P0-6）
- **涉及文件**：新增 `frontend/scripts/build-display-font-subset.py`、更新 [heluo-display-semibold-subset.woff2](../../frontend/src/assets/fonts/heluo-display-semibold-subset.woff2)、[01-tokens.css](../../frontend/src/styles/01-tokens.css)（L5–L23）、[tokens-and-shell.css](../../frontend/src/styles/admin/tokens-and-shell.css)
- **改动方案**：
  1. 编写可复现子集构建脚本 `frontend/scripts/build-display-font-subset.py`：自动抽取全站前台 Vue 静态标题/章题/按钮主字 + 后端 Flyway 种子 SQL 中全部馆藏文物、文化专题、3D 展项、文创商品、分类标题中文汉字 + 中文排印标点，**剔除被 `unicode-range` 屏蔽的冗余拉丁字母**；
  2. 基于开源 SIL OFL 1.1 `Noto Serif SC SemiBold` 生成扩充子集（预计 ~380–450 汉字，严格验证输出字节 `<= 115,000 B <= 120,000 B` 预算硬门禁），并在仓库字体说明中记录开源许可与复现步骤；
  3. **离线降级预案**：若执行环境无法获取 Noto Serif SC 源字体，则将 `Heluo Display Subset` 精确限定在 100% 全覆盖的首页主标题与品牌字标，内页动态标题统一回落单一系统衬线字栈，先确保单行零混血再择机补全；
  4. **后台标题无衬线化**：管理后台工作台 `.admin-workspace` 全部页头大标题统一改用清晰利落的 `var(--font-body)`（`font-weight: 650`），彻底避免未来后台动态 CMS 标题出现字形混血。
- **验收**：运行字集覆盖脚本核验全站所有已知标题与 API 真实条目**缺字数 `= 0`**；`bundle-budget.mjs` WOFF2 门禁通过；文章/展项/商品/404 实拍截图标题笔画粗细 100% 统一。

### T2.3 清零全站 57 处 `< 12px` 违规极小字 & 移动端表单 `>= 16px` 防缩放
- **涉及文件**：[CuratorialBookmarkSheet.vue](../../frontend/src/components/CuratorialBookmarkSheet.vue)、[MuseumPassCard.vue](../../frontend/src/components/MuseumPassCard.vue)、[appointment.css](../../frontend/src/styles/routes/appointment.css)、[dashboard-and-charts.css](../../frontend/src/styles/admin/dashboard-and-charts.css)、[palette-and-responsive.css](../../frontend/src/styles/admin/palette-and-responsive.css)、[slots-and-checkin.css](../../frontend/src/styles/admin/slots-and-checkin.css)、[tokens-and-shell.css](../../frontend/src/styles/admin/tokens-and-shell.css)、[02-reset-base.css](../../frontend/src/styles/02-reset-base.css)
- **改动方案**：
  1. 将全部 57 处 `9px–11.5px` 规则统一提升至 `var(--text-xs)`（`0.75rem = 12px`），同步微调所在紧凑格（如热力日历单元、`Ctrl K` 键帽、手账印签、票根角标）的 `padding` 与 `gap` 防撑破换行；
  2. 在 [02-reset-base.css](../../frontend/src/styles/02-reset-base.css) 增加 `@media (max-width: 760px)` 规则，保证移动端启用态 `input/textarea/select` 字号 `font-size: max(16px, 1rem)`，避免 iOS Safari 聚焦自动缩放；
  3. 同步拆解 `.tabular-nums`（[02-reset-base.css](../../frontend/src/styles/02-reset-base.css#L77-L81)），仅保留 `font-variant-numeric: tabular-nums` 不强制覆写中文字族；移除 `html { scroll-behavior: smooth; }` 避免工具台与跳转迟滞（仅对明确页内目录锚点平滑）。
- **验收**：静态扫描 `< 12px` 规则 `= 0`；`shoot.mjs` 全站 `smallText = 0` 且 `mobileSmallInput = 0`。

---

## 5. Track 3：前台全路由策展降噪、业务任务页重构与 3D/音频精修（P1）

### T3.1 首页 & 全局音频/壳层精修
- **涉及文件**：[05-shell.css](../../frontend/src/styles/05-shell.css)、[HomeView.vue](../../frontend/src/views/HomeView.vue)、[HomeCuratedChapters.vue](../../frontend/src/components/home/HomeCuratedChapters.vue)、[AudioControl.vue](../../frontend/src/components/AudioControl.vue)、[04-components.css](../../frontend/src/styles/04-components.css)、[theme.ts](../../frontend/src/stores/theme.ts)
- **改动方案**：
  1. **浅/深双主题顶栏形态统一**：消除浅色胶囊 vs 深色 4px 直角矩形的分裂；收敛移动端顶栏右上角登录按钮视觉重量（告别硕大纯黑实心圆钉）；
  2. **首页三脉画廊第三张图融合校准**：为「河洛故事」石板卡匹配与前两张青铜爵、玉璧一致的暗房留黑边孤品比例（去过度 `scale(1.28)` 模糊满铺）及清晰高分辨率响应式源图；
  3. **音频组件 3 处修复**：将 [AudioControl.vue](../../frontend/src/components/AudioControl.vue#L166) 按钮类名从 `.theme-toggle audio-toggle` 改为独立语义类 `.header-utility-btn audio-toggle`（同步修好 `theme.ts` 键盘切换扩散圆心）；为 `.audio-panel__switch i` 补上带位移过渡的白色滑块圆钮 `::after`；复选框换用项目自带 `GlassCheckbox`；为 `<details class="audio-panel__notes">` 增加清晰展开/收起指示箭头；
  4. **孤字与时间不拆行**：为首页简介、开放时间 `09:00–17:00` 及三脉副标题做语义 `nowrap` 与 `text-wrap: pretty`，彻底消除 `到馆 / 里坐坐。`、`09:00– / 17:00`、`慢慢翻 / 看`。

### T3.2 探索馆藏与文物/文章详情页去套娃、清开发术语与补缺图
- **涉及文件**：[ExploreView.vue](../../frontend/src/views/ExploreView.vue)、[ContentDetailView.vue](../../frontend/src/views/ContentDetailView.vue)、[04-components.css](../../frontend/src/styles/04-components.css)
- **改动方案**：
  1. **探索页**：修复首篇延伸阅读《参观与数字导览须知》封面按 `isDark` 切暗色建筑图并优化解码加载（消除桌面空白灰块）；为青铜鼎卡片同步括号拆签逻辑消除 `河洛青铜鼎（数字重 / 制）`；**将全部站内跳转箭头从 `↗` 改为 `→`**（严格保留 `↗` 仅给外部链接）；拍平「主题导览」多余外框并与整页左对齐轴线统一；
  2. **文物详情页铭牌大幅减重**：拍平 `.detail-header__body` 内部三层嵌套方框（用 `1px` 水平细分割线替代套娃灰盒，清零 `boxedGroups` 告警，使左右 60/40 高度自然齐平）；矿物色谱隐藏面向开发者的 `OKLCH` 及 `oklch(...)` 字符串（保留矿物圆点 + 中文传统色名 + 简短器物部位/质感标注）；去掉正文首字「先」的生硬外边框改纯衬线沉降首字；清理正文中内部迭代号 `v5.5` 与裸露长 URL（改为可读文字超链 + `↗`）；
  3. **专题文章详情页**：调整无参数表时的头部右侧排版留白，拓宽左栏 Sticky 目录宽度并优化换行避免连续单字折行；文末无关联 3D 展项时，预约卡片自适应为优雅横幅不再孤悬半边。

### T3.3 3D 数字展厅与斜射光检视视觉融合与移动端启动屏重整
- **涉及文件**：[ExhibitsView.vue](../../frontend/src/views/ExhibitsView.vue)、[ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue)、[ThreeExhibitViewer.vue](../../frontend/src/components/ThreeExhibitViewer.vue)、[RakingLightViewer.vue](../../frontend/src/components/RakingLightViewer.vue)、[exhibit-detail.css](../../frontend/src/styles/routes/exhibit-detail.css)、[App.vue](../../frontend/src/App.vue)
- **改动方案**：
  1. **补回顶栏「数字展厅」激活态**：在 `/exhibits/:slug` 路由下保持顶栏「数字展厅」选中下划线；
  2. **落实决策 D2（暗房顶栏接管）与浅色青铜鼎展台去 CG 感**：在暗房 3D/斜射光路由让顶栏切换深色半透明，去除石板页顶部生硬灰白过渡带；将青铜鼎 3D 底座高饱和橘黄硬环收敛为克制的哑光古铜细环，浅色大厅模式将“开启暗房声景”文案修正为“开启展厅声景”，并统一 HUD 材质不出现上白下黑割裂；
  3. **斜射光 HUD 垂直降噪**：将桌面端底部 3 层悬浮黑条精简合并为 2 层（声景刻度折叠进主控制坞或微缩至侧角），释放 50–60px 纵向展品观赏空间；
  4. **重整移动端 3D/斜射光启动门禁屏**：修复顶部 160px 背景空白断层（图片满铺 `cover`），将「进入互动 3D」启动条改为底部轻量浮卡不再横腰遮挡青铜鼎主体；斜射光仅 51 KB 底图直接完整展示石板静态高清预览 + 底部「开启斜射光交互」按钮；
  5. **展厅列表页**：移除右上角 3 个无交互静态胶囊并修正两张展项卡主标题拆词折行。

### T3.4 预约参观、文创商城、个人中心与洛笙抽屉任务流精修
- **涉及文件**：[AppointmentView.vue](../../frontend/src/views/AppointmentView.vue)、[appointment.css](../../frontend/src/styles/routes/appointment.css)、[ShopView.vue](../../frontend/src/views/ShopView.vue)、[ProfileView.vue](../../frontend/src/views/ProfileView.vue)、[luosheng-guide.css](../../frontend/src/styles/routes/luosheng-guide.css)
- **改动方案**：
  1. **预约参观页**：
     - 删除月历 31 个格内重复的「周一～周日」与「可预约」字样（改以极简圆点/余量色阶条呈现），提升已过日期文字对比度；
     - 打开页面自动预选第一个可预约日（解决默认加粗今日外框却提示未选日期的认知冲突）；
     - 修正 UX 走查实测的 2 项真实问题：**时段接口读取失败时右上余量显示 `--` 或隐藏，绝不误报“本月可约 0”**；对齐中央月份下拉框与两侧 `< 上月 / 下月 >` 翻页按钮的精确高度与垂直基线；
     - 精简冗余文案：删去照片角标 `场馆建筑实景图`（消除概念馆口吻矛盾）、合并重复的 `待钤印`/`待钤朱印`、删去重复一遍的管理员审核提醒、合并顶部步骤条与章节号视觉层级；移动端不硬截断副标题省略号，改用 7 列真实比例月历骨架；
  2. **文创商城页**：
     - **恢复视觉主次焦点**：3 张商品卡内的「加入购物车」改为精致 1px 描边次级按钮，将唯一高权重实心主按钮留给右侧购物袋结算/登录；
     - 移除压在商品实拍图左下角的厚黑胶囊（保留卡底「器物纹样溯源」优雅入口），并将溯源文物名与馆藏主档统一（`彩陶水纹罐`、`水鸟青铜雕塑`）；
     - 补齐商品加载态多卡片 `LoadingSkeleton`（消除 `1024px` 实测的纯文字条 CLS 抖动）；修复空购物袋图标提手朝上；消除孤字折行与冗长免责括号；
  3. **个人中心与洛笙 AI 抽屉**：
     - 个人中心站内快捷入口 `↗` 改为 `→`；0 件空态手账优先高亮主引导按钮「去馆藏挑第一件」；
     - [luosheng-guide.css](../../frontend/src/styles/routes/luosheng-guide.css) 将 `.luosheng-context-bar__ideas`、`.luosheng-intent-chip`、`.luosheng-scroll-bottom`、`.luosheng-header-btn` 触控热区全部补齐至 `>= 44px`（视觉可用精致内圈，触控区保底 44px）。

---

## 6. Track 4：管理后台 2.0 极净精修、禁用艺术光标与图表打磨（P1）

### T4.1 后台路由彻底禁用前台 `PointerCursor`
- **涉及文件**：[App.vue](../../frontend/src/App.vue)（L431）、[06-motion.css](../../frontend/src/styles/06-motion.css)（L592–L607）
- **改动方案**：`App.vue` 挂载条件改为 `v-if="loadPointerCursor && !isAdminRoute"`，`06-motion.css` 将 `cursor: none` 规则作用域限定在 `.app-shell:not(:has(.admin-workspace))`（或由 `App.vue` 挂 `.app-shell--public` 并在后台恢复原生指针），彻底恢复专业数据工作台的原生鼠标精度与光标反馈。
- **验收**：后台全部页面零 `PointerCursor` DOM 与样式残留，表格文本选择与按钮手型 100% 原生；新增单测守护。

### T4.2 后台页头单行瘦身、跨页统一与表格去套娃卡片化
- **涉及文件**：[AdminShell.vue](../../frontend/src/components/AdminShell.vue)、[toolbar-and-tables.css](../../frontend/src/styles/admin/toolbar-and-tables.css)、[palette-and-responsive.css](../../frontend/src/styles/admin/palette-and-responsive.css)、[AdminContentView.vue](../../frontend/src/views/AdminContentView.vue)、[AdminProductsView.vue](../../frontend/src/views/AdminProductsView.vue)、[AdminAppointmentsView.vue](../../frontend/src/views/AdminAppointmentsView.vue)
- **改动方案**：
  1. **页头单行化与跨页统一**：所有后台页面（含看板、文物、排班、核销、商品、订单、用户、日志）采用统一无框紧凑单行页头（压低高度 `110px → ~56px`，首屏立刻露出第一批表格数据）；将全局「深色/浅色」主题切换键移至侧栏底部或顶部面包屑最右端，不再混入业务操作按钮区；
  2. **数据列表去卡片套娃**：将每行独立圆角边框卡片重构为统一白底容器 + `1px` 水平细线行分隔（清零 `artifacts`/`products` 的 `boxedGroups` 告警）；
  3. **细节精准修补**：
     - 文物列表长 URL 启用 `text-overflow: ellipsis` 防把 `前台 ↗` 挤换行；
     - 商品台账右侧 4 个操作按钮改为紧凑单行排布（或将低频「删除」收进图标按钮，消灭 `3+1` 折行），溯源列展示中文文物名而非英文 slug；
     - 预约核销页工具栏统一对齐底边基线。

### T4.3 运营看板图表移动端可读性、浅色平衡、空态引导与演示口径自洽
- **涉及文件**：[AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)、[SlotRadialCompassChart.vue](../../frontend/src/components/admin/charts/SlotRadialCompassChart.vue)、[AreaTrendChart.vue](../../frontend/src/components/admin/charts/AreaTrendChart.vue)、[AppointmentFlowChart.vue](../../frontend/src/components/admin/charts/AppointmentFlowChart.vue)、[SalesTrendChart.vue](../../frontend/src/components/admin/charts/SalesTrendChart.vue)、[adminDemoAnalytics.ts](../../frontend/src/lib/adminDemoAnalytics.ts)、[dashboard-and-charts.css](../../frontend/src/styles/admin/dashboard-and-charts.css)
- **改动方案**：
  1. **移动端 SVG 坐标轴可读性**：在 `<= 640px` 视口动态切换窄屏 `viewBox`（减少横轴采样刻度数并将 SVG 内文字字号放大使最终物理渲染等效 `>= 12px`），或将 X 轴日期标签改用底部 HTML Flex 文本轨，彻底消灭 5.5px 蚂蚁字；
  2. **落实决策 D3（浅色看板「入馆时段人气分布」回归白灰秩序）**：浅色后台使用纯白卡片 + 矿物质色环，深色后台保留玄墨暗房质感；
  3. **空态友好引导与数据平衡**：0 预约/0 订单时在图表中央覆盖温和的「近 30 天暂无预约/订单记录」引导空态（带直达按钮），不展示死灰空坐标系；为「馆藏数字资产总览」第 4 格补齐真实分类总数（与前 3 格数字同构）；调顺「演示预览」样本口径（浏览量/用户数与预约人次、营收保持合理漏斗比例）；平衡热门榜与营收卡等高不留 220px 空白洞。

---

## 7. Track 5：CSS `@layer` 归位、样式拆包、控件图标收敛、滚动叙事与文档同步（P2）

### T5.1 `@layer` 完整归位与后台 `AdminShell.css` 按需拆包
- **涉及文件**：[appointment.css](../../frontend/src/styles/routes/appointment.css)、[exhibit-detail.css](../../frontend/src/styles/routes/exhibit-detail.css)、[home.css](../../frontend/src/styles/routes/home.css)、[luosheng-guide.css](../../frontend/src/styles/routes/luosheng-guide.css)、[07-admin.css](../../frontend/src/styles/07-admin.css)、[01-tokens.css](../../frontend/src/styles/01-tokens.css)、[03-surfaces.css](../../frontend/src/styles/03-surfaces.css)、[06-motion.css](../../frontend/src/styles/06-motion.css)
- **改动方案**：
  1. 将 4 个 `styles/routes/*.css` 全部包裹进 `@layer views { ... }`，修复与 `@layer surface` / `@layer overrides` 的级联倒挂；在 `03-surfaces.css` `@media (forced-colors: active)` 补齐 `.surface-vitrine`；
  2. 拆分 `07-admin.css`：`AdminShell` 仅加载壳层、工具栏与抽屉共享 CSS（约 45 KB），将 `dashboard-and-charts.css`（46.8 KB）下沉到 `AdminDashboardView.vue` 按需加载，`slots-and-checkin.css`（10.6 KB）下沉到 `AdminSlotsView.vue` / `AdminAppointmentsView.vue`；
  3. 清理 `01-tokens.css` 56 行零业务引用的历史兼容别名（保留并重命名 4 处内部 `--disabled-opacity`）与 `06-motion.css` L476–L535 60 行已 `display: none` 的死代码；梳理 `HomeCuratedChapters` / `ContentDetailView` / `ArtifactLoupeStage` 的 `mask-image` `#000` 为 `oklch(0% 0 0)` 达成全库视觉/遮罩零 `#hex`。

### T5.2 图标体系与圆角控件语法全站收敛
- **涉及文件**：[MuseumIcon.vue](../../frontend/src/components/MuseumIcon.vue)、[App.vue](../../frontend/src/App.vue)、[AdminShell.vue](../../frontend/src/components/AdminShell.vue) 及散落内联图标组件
- **改动方案**：
  1. 将高频散落内联 `<svg>`（尤其是顶栏、移动底栏、后台侧栏导航图标）逐步迁入或统一对齐至 `MuseumIcon` 规范，全站功能图标统一 `stroke-width: 1.65`（圆角端点、24×24 画布），消灭 9 种描边粗细混用；
  2. 统一全站主要交互按钮圆角为 `var(--radius-sm)`（`6px`，仅声景尺/微状态角标使用胶囊），清理 `10px / 14px / 999px` 等硬编码圆角回归 Token。

### T5.3 内页去除静态 GSAP + 首页升级真实滚动叙事（Scroll-Driven & Scroll-Triggered）
- **涉及文件**：[HomeView.vue](../../frontend/src/views/HomeView.vue)、[HomeCuratedChapters.vue](../../frontend/src/components/home/HomeCuratedChapters.vue)、[ExploreView.vue](../../frontend/src/views/ExploreView.vue)、[AppointmentView.vue](../../frontend/src/views/AppointmentView.vue)、[ShopView.vue](../../frontend/src/views/ShopView.vue)、[LoginView.vue](../../frontend/src/views/LoginView.vue)、[ExhibitsView.vue](../../frontend/src/views/ExhibitsView.vue)、[ContentDetailView.vue](../../frontend/src/views/ContentDetailView.vue)
- **改动方案**：
  1. 内页静态首屏淡入改为轻量纯 CSS `@keyframes`（零 JS 阻塞、顺手消除 `LoginView` 偶发 `visibility: hidden` 卡输入问题，降低内页包体）；
  2. 首页充分利用已安装的 `gsap` + `ScrollTrigger`（仅在 `performanceTier === 'full'` 且非 `prefers-reduced-motion` 下异步加载，经 `gsap.matchMedia()` 隔离）：
     - **滑动触发按内容差异化出场（`once: true`）**：「一鼎之间」图版从 1.05 回缩微揭幕、三脉画廊 3 张卡按 `60ms` 间隔稳重落位、预约邀请函细线先描出后落文案；
     - **至少一段滑动驱动叙事（`scrub`）**：首屏滚入「一鼎之间」期间或青铜鼎封面景深产生明显受控视差缩放（往回滚自然倒放，减少动态效果下直接呈现清晰静止帧）。
  3. 将常驻 `will-change` 优化为仅在交互激活/拖拽态挂上。
- **验收**：`shoot.mjs --motion` 探针确认首页首屏出场、首屏滚动与全页滚动 3 段动效均有清晰真实变化，且开启 `prefers-reduced-motion: reduce` 零元素停在透明态。

### T5.4 规范文档同步与历史文档归档（落实决策 D1）
- **涉及文件**：[design.md](../../design.md)、将 [design-qa.md](../../design-qa.md) 归档至 `docs/archive/design-qa-2026-08-15-tactile-ui.md`
- **改动方案**：完整更新 `design.md` 的 CSS 分层架构清单、WOFF2 展示字体子集策略、无 Element Plus 后台工作台规范、深色明度阶梯、暗房顶栏接管契约（D2）与浅色看板统一约定（D3）。

---

## 8. Track 6：终局全量门禁、前后对比拼图与独立双盲复审收口（P0）

### T6.1 全量工程与隔离 MySQL 8.4 E2E 回归
- 运行前端全量检查（`typecheck`、`vitest`、`test:e2e:types`、`build` + 双预算门禁）；
- 守护进程启动 `node frontend/scripts/quality-mysql-environment.mjs`，在真实隔离 MySQL 8.4 上跑通全量 Playwright E2E（全部 60+ 用例）。

### T6.2 `oil-ui` `shoot.mjs` 全站复扫与前后拼图验收
- 对首页、探索、文物/文章详情、3D/斜射光、预约、文创、登录、个人中心、后台看板与核心列表重跑 `shoot.mjs`（覆盖 `320×568` / `390×844` / `800×900` / `1024×768` / `1440×900` / `1920×1080`，浅/深双主题 + `--motion`）；
- 验证 `report.json` 全局 **`contrastLow = 0`、`smallText = 0`、`mobileSmallInput = 0`、`boxedGroups = 0`、`overflow = false`、`consoleErrors = []`**；
- 使用 `shoot.mjs --stitch` 对关键修复页（首页 800px/1024px/1440px、探索 320px、文物详情、文创商城、移动登录、后台看板）生成改造前后并排对比图留档。

### T6.3 隔离独立视觉盲审 + 独立真机轻量 UX 走查复验
- **必须**确认隔离后端 `/api/v1/artifacts`、`/api/v1/appointment-slots` 等均健康返回 `200` 后再派发隔离评审：
  1. 派发全新无源码 **独立视觉盲审 Subagent**（只给最新截图 + 更新后的 `design.md`），确认前 10 轮 P0/P1 缺陷全部消除且未磨平原有优势基线；
  2. 派发全新 **独立轻量 UX 走查 Subagent**，在真实浏览器中端到端走通至少一条核心路径（探索筛选 → 详情/3D → 预约选日填表），确认零任务阻断；
- 验收完毕后优雅执行 `npm run qa:mysql:stop` 清理环境；
- 同步更新本方案 §10 追踪表、[PROJECT_STATUS.md](../../PROJECT_STATUS.md)（严格 `<= 150` 行）与 [01-requirements-traceability.md](../01-requirements-traceability.md)，审阅 `git diff` 与 `git status`，**等待用户确认后提交**。

---

## 9. 风险防线、契约单测保护与标准验证命令（PowerShell 5.1）

### 9.1 核心风险与防死循环熔断策略

| 风险点 | 可能影响 | 预防与熔断策略 |
| --- | --- | --- |
| **样式契约单测误爆** | 仓库含 15+ 份 `src/assets/*.spec.ts` 正则断言特定 CSS 片段，改动类名或令牌易触发单测红灯 | 每改完一个样式文件立即跑对应 `vitest run <spec>`；若旧契约与本轮升级目标一致则保留断言，若旧契约锁死了旧缺陷（如旧色值/旧间距）须在确认无回归后同步升级断言并记录理由 |
| **首屏 JS 预算逼近上限** | 当前 `78,251 / 81,638 B` 仅余 3.3 KB，任何同步导入都会导致构建失败 | Track 1–4 严禁新增入口同步 JS 依赖；Track 5 移除内页静态 GSAP 并确保首页 `ScrollTrigger` 纯动态 `import()` |
| **WOFF2 扩字超 120 KB 或缺源字体** | 超 120 KB 触发 `bundle-budget.mjs` 失败；无网环境取不到源字体 | 脚本强制统计字节并剔除无效拉丁字形；若确无源字体立即启用 T2.2 离线降级预案，绝不引入全量中文字体或外链 CDN |
| **引入 `@layer views` 改变局部样式优先级** | 某条依赖 unlayered 覆盖共享组件样式的规则优先级回落 | Track 5 迁入 `@layer views` 后逐页对照 Track 4 截图做像素巡检，必要覆写放入 `@layer overrides` 而非堆 `!important` |
| **审美反复与死循环** | 多轮微调陷入无收益反复横跳 | 单 Track 视觉修正最多 2 轮；独立盲审无 P0/P1 阻塞项即锁定最佳版本收口 |

### 9.2 Windows PowerShell 5.1 标准验证命令块

```powershell
# 1. 前端类型检查 + 全部 Vitest 单元测试 + E2E 类型检查 + 生产构建与双预算门禁
Push-Location "c:\Users\Jie\Documents\博物馆\frontend"
npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run test:e2e:types; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Pop-Location

# 2. 隔离 MySQL 8.4 启动（建议单独常驻守护进程）与全量 E2E 回归
# 启动：node frontend/scripts/quality-mysql-environment.mjs
# 回归：Push-Location frontend; npm run test:e2e; Pop-Location
# 停止：Push-Location frontend; npm run qa:mysql:stop; Pop-Location

# 3. 核查工作区洁净度（确认仅含本任务预期修改，未触碰 docs/promo/）
git status --short
git diff --stat
```

---

## 10. 阶段执行追踪表（供 `/goal` 实时打钩）

| Track | 优先级 | 状态 | 实际修改文件清单 | 验证结果与关键量化指标 |
| --- | --- | --- | --- | --- |
| **Track 0：基线冻结与分支准备** | P0 | `已完成` | — | 分支 `codex/feat-frontend-style-upgrade-v4`（基于 `f72198a`）；`vue-tsc` 0 错、`vitest` **90/90（474/474）**、`test:e2e:types` 0 错；首屏 JS `78,251 / 81,638 B`、CSS `15,736 / 80,000 B`、全量 JS `758,190 B`、全量 CSS `78,408 B`、`AdminShell.css` `91,663 B`（gzip `13,806 B`）、WOFF2 `58,304 / 120,000 B`、R4 `5,001,307 / 6,000,000 B`；基线截图留存于 `artifacts/upgrade-v4/before/`；附加定位第 9 处 `--danger` 与 `--darkroom-glow` 未定义变量 |
| **Track 1：P0 止血、断点与 8 个未定义变量** | P0 必做 | `已完成` | `App.vue`, `AudioControl.vue`, `AdminMediaUploader.vue`, `AppointmentPassModal.vue`, `HomeCuratedChapters.vue`, `04-components.css`, `05-shell.css`, `palette-and-responsive.css`, `appointment.css`, `exhibit-detail.css`, `home.css`, `AdminUsersView.vue`, `ExploreView.vue`, `LoginView.vue`, 新增 `StyleTokenIntegrity.spec.ts` | `vue-tsc` 0 错、`vitest` **91/91（477/477）**、`test:e2e:types` 0 错、首屏 JS `78,363 / 81,638 B`、CSS `15,981 / 80,000 B`、`WOFF2 58,304 B`、R4 `5,001,307 B`；`mobile-remediation.e2e.ts` 定向 2 项通过；实机 `shoot.mjs`（含 1024 管理员态）+ `--stitch` 拼图验证拉伸 `+` 消失、1024/800/390/320 修复、未定义变量 `= 0`（9 组 22 处全清零） |
| **Track 2：WCAG 对比度、暗色阶梯、WOFF2 与 `<12px`** | P0/P1 必做 | `已完成` | `index.html`, `boot/theme-preload.js`, 新增 `scripts/build-display-font-subset.py`, 更新 `heluo-display-semibold-subset.woff2`, `stores/theme.ts`, `01-tokens.css`, `02-reset-base.css`, `tokens-and-shell.css`, `drawers-and-governance.css`, `dashboard-and-charts.css`, `palette-and-responsive.css`, `slots-and-checkin.css`, `appointment.css`, `CuratorialBookmarkSheet.vue`, `MuseumPassCard.vue`, `AreaTrendChart.vue`, `AppointmentFlowChart.vue`, `SalesTrendChart.vue`, `HomeView.vue`, `darkThemeCohesion.spec.ts`, `StyleTokenIntegrity.spec.ts` | `vue-tsc` 0 错、`vitest` **91/91（478/478）**、`test:e2e:types` 0 错；首屏 JS `78,352 / 81,638 B`、CSS `16,037 / 80,000 B`；WOFF2 **639 字形 / `114,304 B`（`<= 120,000 B`，0 ASCII 杂质，全 SQL/前台已知标题缺字 `= 0`）**；全站 `< 12px` 规则 `59 → 0`；`shoot.mjs` 浅深双主题与后台实测 `contrastLow = 0`、`smallText = 0`、`mobileSmallInput = 0`、`overflow = false` |
| **Track 3：前台策展降噪、任务页与 3D/音频精修** | P1 必做 | `已完成` | `AudioControl.vue`, `GlassCheckbox.vue`, `PlainTextLinks.vue`, `CartPanelContent.vue`, `productPresentation.ts`, `RakingLightViewer.vue`, `ThreeExhibitViewer.vue`, `AppointmentVenueInfo.vue`, `useExhibitTourAndAudio.ts`, `appointmentCalendar.ts`, `stores/locale.ts`, `App.vue`, `04-components.css`, `05-shell.css`, `home.css`, `exhibit-detail.css`, `appointment.css`, `luosheng-guide.css`, `HomeCuratedChapters.vue`, `ExploreView.vue`, `ContentDetailView.vue`, `ExhibitsView.vue`, `ExhibitDetailView.vue`, `AppointmentView.vue`, `ShopView.vue`, `ProfileView.vue`, `HomeView.spec.ts` | `vue-tsc` 0 错、`vitest` **91/91（478/478）**、`test:e2e:types` 0 错；首屏 JS `78,850 / 81,638 B`、CSS `16,436 / 80,000 B`、WOFF2 `114,304 / 120,000 B`；落地 **D2**（斜射光/暗房展厅切换深色顶栏与「数字展厅」激活线、哑光青铜底座细环、2 层 HUD 释放视口、移动端 3D/石板海报沉底浮卡与羽化）；预约日历自动选首可约日、删格内重复星期与文字、`loadError` 防误报 `--`、`Month Nav` 基线对齐、合印与去角标；商城开放画廊去实框清零 `boxedGroups`、加载骨架、提手朝上；`shoot.mjs` 全路由 `lint = []` 0 告警与 14 组 `--stitch` 拼图验讫 |
| **Track 4：管理后台 2.0 精修与图表打磨** | P1 必做 | `已完成` | `App.vue`, `06-motion.css`, `PointerCursor.spec.ts`, `AdminShell.vue`, `tokens-and-shell.css`, `toolbar-and-tables.css`, `slots-and-checkin.css`, `palette-and-responsive.css`, `dashboard-and-charts.css`, `AdminContentView.vue`, `AdminProductsView.vue`, `AdminCategoriesView.vue`, `AdminExhibitsView.vue`, `AdminLogsView.vue`, `AdminOrdersView.vue`, `AdminUsersView.vue`, `AdminDashboardView.vue`, `AdminDashboardView.spec.ts`, `adminDemoAnalytics.ts`, `chartGeometry.ts`, `AreaTrendChart.vue`, `AppointmentFlowChart.vue`, `SalesTrendChart.vue` | `vue-tsc` 0 错、`vitest` **91/91（479/479）**、`test:e2e:types` 0 错；首屏 JS `78,877 / 81,638 B`、CSS `16,445 / 80,000 B`；后台全面禁用 `PointerCursor`、侧栏底置主题切换、页头单行化、表格列表去套娃、`Row 4` 资产第 4 格真实展示 `3` 项分类体系；落地 **D3**（浅色看板对齐温润白灰底与宋瓷鎏金配色）；全 13 组桌面+移动+深色+空态实机截图 `issues=[] lint=[]` 全绿通过（`boxedGroups=0, contrastLow=0, inputZoom=0, smallText=0`） |
| **Track 5：`@layer` 归位、拆包、图标、滚动叙事与文档** | P2 必做 | `已完成` | `styles/routes/*.css`, `01-tokens.css`, `02-reset-base.css`, `03-surfaces.css`, `04-components.css`, `05-shell.css`, `06-motion.css`, `07-admin.css`, `styles/admin/*.css`, `App.vue`, `MuseumIcon.vue`, `AdminSelect.vue`, `HeluoPattern.vue`, `LightPresetSwitcher.vue`, `LuoshengMessageList.vue`, `ThreeExhibitViewer.vue`, `HomeCuratedChapters.vue`, `HomeView.vue`, `ExploreView.vue`, `ExhibitsView.vue`, `ExhibitsView.spec.ts`, `ExhibitDetailView.vue`, `ContentDetailView.vue`, `ContentDetailView.spec.ts`, `AppointmentView.vue`, `ShopView.vue`, `LoginView.vue`, `ProfileView.vue`, `AdminDashboardView.vue`, `AdminSlotsView.vue`, `AdminAppointmentsView.vue`, `design.md`, `docs/archive/design-qa-2026-08-15-tactile-ui.md` | `vue-tsc` 0 错、`vitest` **91/91（479/479）**、`test:e2e:types` 0 错；首屏 JS `78,849 / 81,638 B`、首屏 CSS `16,025 / 80,000 B`、`AdminShell.css` 由 `96.81 kB` 降至 `52.88 kB (gzip 8.07 kB)`，`AdminDashboardView.css` (`35.99 kB`) 与 `slots-and-checkin.css` (`8.88 kB`) 独立拆包；4 份路由 CSS 纳入 `@layer views`；清除 56+ 行零引用别名、`38` 行死代码、非标圆角与非 `3D` CSS `#hex`，全站 `stroke-width: 1.65` 与 `< 12px` 归零；内页剥离静态 GSAP 彻底解决输入阻断，`HomeView` 经 `gsap.matchMedia()` 落地 `scrub` 视差与三段 `once: true` 叙事（`shoot.mjs --motion` 三段探针、`prefers-reduced-motion` `hiddenOnReducedMotion=[]` 及修复页全 0 lint）；同步升级 `ExhibitsView.spec.ts` / `ContentDetailView.spec.ts` 并落实 **D1** 文档同步与归档 |
| **Track 6：全量 E2E、`shoot.mjs` 拼图与独立双盲终审** | P0 收口 | `已完成` | 视觉/UX 收口精修：`04-components.css`, `05-shell.css`, `home.css`, `exhibit-detail.css`, `appointment.css`, `dashboard-and-charts.css`, `slots-and-checkin.css`, `palette-and-responsive.css`, `drawers-and-governance.css`, `HomeCuratedChapters.vue`, `HeluoPattern.vue`, `HomeView.vue`, `ExploreView.vue`, `ExhibitDetailView.vue`, `ThreeExhibitViewer.vue`, `StatusBadge.vue`, `AreaTrendChart.vue`, `KpiSparklineCard.vue`, `AppointmentView.vue`, `LoginView.vue`, `ProfileView.vue`, `ShopView.vue`, `AdminProductsView.vue`, `AdminDashboardView.vue`, `ArtifactLoupeStage.vue`, `RakingLightViewer.vue`, `AcousticRuler.vue`, `CapacityHorizonChart.vue`, `MuseumPassCard.vue`, `AppointmentPassModal.vue`, `ProfileAppointments.vue`, `ProfileOrders.vue`, `pointerMotion.ts`, `design.md`, `AdminDashboardView.spec.ts`, `business.e2e.ts`, `mobile-remediation.e2e.ts` | `vue-tsc` 0 错、`vitest` **91/91（479/479）**、`test:e2e:types` 0 错；终版构建首屏 JS **`78,881 / 81,638 B`**、CSS **`16,163 / 80,000 B`**（全量 JS `759,411 B`、CSS `82,628 B`、WOFF2 `114,304 / 120,000 B`、R4 `5,001,307 / 6,000,000 B`）；纯净隔离 MySQL 8.4 全站 `57/57` 实拍与 `18` 组 `--stitch` 拼图均 **`issues=[] lint=[]`**（`reduced-motion` 无内容隐藏，仅 3 张悬停备用细图 `opacity: 0`）；独立视觉初审（`3a9ef86a`）+ 真实浏览器 UX 走查（`b99d6b1b`）+ 第二轮无源码复核（`d036ad65`）最终确认 **`0 P0 / 0 P1`** 准予发布（消零首屏五框滞留、390 暗房底栏 8px 缝隙、探索页无实框与 320px 类目全显、三脉 `1.35fr : 1fr : 1fr`、预约状态统一 `待确认`、看板去空洞 `^ 新增` 与分类表头对齐）；独享隔离 MySQL 8.4 全量 62 项 E2E **`60 passed, 2 skipped (1.9m)`**（2 条未开外部 AI 洛笙按条件跳过），完毕已停库清理 |

---

## 11. 一键启动 `/goal` 推荐指令

确认上述 3 项默认决策（D1/D2/D3）无异议后，可直接复制以下指令开启长程自动执行：

```text
/goal 严格按 docs/plans/2026-12-06-frontend-style-upgrade-goal.md 的 Track 0 至 Track 6 顺序完整执行前端样式升级方案（默认采纳 D1/D2/D3 决策预案）。每完成一个 Track 必须过齐该阶段类型检查、Vitest 单测、双预算门禁与 shoot.mjs 实机截图对比，实时更新方案 §10 追踪表；全部完成后在健康隔离 MySQL 环境运行全量 E2E 与 oil-ui 独立双盲复审，同步更新 PROJECT_STATUS.md 与需求追踪表，最后审阅 git diff 后停下等我确认提交。
```
