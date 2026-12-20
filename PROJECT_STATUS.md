# 项目状态

> 本文件只记录**当下状态、风险与下一步**（硬上限 150 行）。完整历史记录已归档至 [docs/archive/status-2026.md](docs/archive/status-2026.md)。

## 当前总览（2026-12-20）

[全量视听跃升方案（P0+P1+P2）](docs/plans/2026-12-19-audiovisual-upgrade-goal.md) 已在分支 `codex/feat-audiovisual-upgrade` 完成 Track 0 基线封存（备份分支 `codex/backup-2026-12-19-pre-av-upgrade` → `4feddef`）、A/B/C 三条零重叠并行泳道合入、泳道 D 全站单线集成、全量音频 DSP 客观体检并正式批准 **R5 宽声场配乐上线**（替代 R4）、三轮真浏览器视觉实拍精修及独立只读终局复审（裁决 **`PASS`，0 P0 / 0 P1**），沉淀 [ADR-015](docs/decisions/ADR-015-audiovisual-spatial-narration-and-r5.md)。实测 `vue-tsc` 0 错、`vitest` **104/104（532/532）**、`test:e2e:types` 0 错、生产构建与三重预算门禁全绿（首屏 JS **`80,621 / 81,638 B`**、CSS `16,159 / 80,000 B`、WOFF2 `114,304 / 120,000 B`、R5 宽声场配乐 **`4,984,489 / 6,000,000 B`** 且 `monoCorrelation 0.75–0.78`、新增 7 大类视听资产全部达标）、隔离 MySQL 实机 E2E（5 套件）**46 passed, 2 skipped, 0 failed** + R5 上线专项 **6/6 passed**。后端源码/迁移零修改；真人实耳体验、实体手机真机、系统读屏、容器重建持久化及公网预约/宿主项（M01/M03/M04/M08、F-06、N-03、T5.2）继续保持挂起不虚标关闭。

| 模块 | 当前状态 | 说明 |
| --- | --- | --- |
| 全站默认深色启动 & PocketBay `#329` 覆盖部署 | **已完成本地全绿验收与 PocketBay `#329 / heluo` 线上覆盖部署（未提交，待确认）** | [实施与部署记录](docs/plans/2026-12-20-default-dark-theme-and-pocketbay-deploy.md)；前后台无缓存首次访问默认进入深色模式（`data-theme="dark"`、`#0c1015`、移动端预加载深色封面）并保留切浅色持久化记忆；前端 `104/104（533/533）`、首屏 JS **`80,625 / 81,638 B`**、三大预算门禁全绿；PocketBay `#329`（`https://heluo.pocketbay.app`）已切换至 `deployment 20240 / release 18203`（自动应用 `V36`），外/内层 `health`/`ready` 均为 `200/UP`，真浏览器首次冷启动默认深色与双向切主题持久化实测通过 |
| 河洛青铜鼎 `v6.0` 几何精度与金属 PBR 10 轮自迭代 | **已完成 10 轮实机迭代、V36 迁移与全栈验收（未提交，待确认）** | 分支 `codex/feat-audiovisual-upgrade`；[10 轮计划](docs/plans/2026-12-20-bronze-ding-geometry-metal-10-rounds.md) + [v6.0 溯源](assets/models/bronze-ding/source/heluo-bronze-ding-v6.0-SOURCE.md)；250k 满血网格 + 边界锁死拉普拉斯微雕锐化 + Cycles 2K 真实 AO/曲率 + 90%+ 双相古青铜 PBR + RNM 显微法线 + HDR 穹顶 IBL + 16× 各向异性 + 2048 柔影 + 玄武岩/汉白石展台与拉丝铜环；桌面 **`3.94 MiB`**（`-20.8%`）、移动 **`1.34 MiB`**（`76,950` 面）；后端 `V36` `139/139`、前端 `532/532`、首屏 JS **`80,603 B`** |
| 全量视听跃升（P0+P1+P2） | **已完成全量门禁、R5 上线、3 轮视觉精修与独立复审（待确认推送）** | 分支 `codex/feat-audiovisual-upgrade`；`AgXToneMapping` + 穹顶 PMREM + 玄武岩底座/三足 Contact AO + 真实纹饰 22K 错金点云 + v5.6 高清对照图版 + 离线石板法线/AO + CC0 Foley/实时 3 厅 IR/`-40 LUFS` 底噪 + **R5 宽声场配乐（`4,984,489 B`）** + 16 轨双语字幕导览 + 3 档打光 + 丁达尔光/开馆锚点 + 长文推镜；`532/532` 单测、首屏 JS `80,621 B`、隔离 MySQL E2E `46 passed, 2 skipped` + R5 专项 `6/6` |
| 全站前端样式升级与青铜鼎发现体验（Track 0–6 + v5.6） | **已封存为基线（`ddde45b`）并合并入本分支** | `codex/backup-2026-12-19-pre-av-upgrade` 完整留存；`F-06`/`N-03` 外部项保持挂起 |
| 数字博物馆主体（前后端 + 3D + 预约 + 商城模拟支付 + 后台） | **提交前修复与 Track 1–4、5.1 全量门禁通过；容器重建与外部签核待验** | 修复后最新实测：后端 `139/139`（JAR `45,735,684 B`）、前端 `90/90（474/474）`、首屏 JS `78,228 B`、隔离 MySQL 8.4（`V35`）全量 E2E **60 passed, 2 skipped** + 双票碰撞防误核实测通过（保留 Track 4 原口径：`136` / `474` / `60 passed, 2 skipped`）；容器重建、M01/F-06、N-03 与 T5.2 挂起 |
| 前端审美跃迁与多模态策展体验 3.0（Heluo Editorial 3.0） | **已完成全量门禁与合并** | 基线封存至 `codex/backup-2026-11-24-baseline`，当前分支 `codex/feat-production-hardening-v4`；规范见 [design.md](design.md) |
| 洛笙 AI 向导 v2（可选扩展） | **v2.3 聊天抽屉便捷度与 365 天工具窗口已升级** | 支持 `Alt+L` / `Ctrl+/`、`420px ↔ 560px` 宽屏切换；[洛笙说明](docs/luosheng/README.md)、[ADR-010](docs/decisions/ADR-010-luosheng-v2-museum-agent.md) |

## 最近完成（2026-12-19～12-20）

- **全站默认深色模式启动与 PocketBay `#329（heluo）` 覆盖上线（2026-12-20，待用户确认提交）**：按[实施计划](docs/plans/2026-12-20-default-dark-theme-and-pocketbay-deploy.md)调整 `boot/theme-preload.js`、`index.html`、`stores/theme.ts` 与 `ThreeExhibitViewer.vue`，使全站（前后台）首次访问默认以深色模式启动并保留手动切浅色记忆；实测 `vue-tsc`、`test:e2e:types` 0 错、`vitest` **104/104（533/533）**、首屏 JS **`80,625 / 81,638 B`** 及三大预算门禁全绿；经 PocketBay v2.2 配对流程覆盖更新 `#329 / heluo`（`deployment 20240 / release 18203`，自动迁移至 `V36`），外/内层 `health`/`ready` 均为 `200/UP`，在线 `v6.0` 模型与默认深色/切浅色刷新持久化均经真浏览器核验通过。
- **河洛青铜鼎 `v6.0` 模型精度与金属光泽 10 轮自迭代（2026-12-20，待用户确认提交）**：针对实机审查指出的面数腰斩（136k）、`np.repeat` 块马赛克、伪 AO（`99.6%` 纯白）、低导体 $F_0$ 与自阴影斑马纹，按[10 轮实施计划](docs/plans/2026-12-20-bronze-ding-geometry-metal-10-rounds.md)连续完成 R1–R10 实机闭环迭代：恢复完整 `250,000` 三角面并施以边界锁死拉普拉斯微雕（`67,829` 顶点）、Cycles 2K 真实 AO/Cavity/Pointiness 烘焙、90%+ 黑漆古/磨光暖金双相导体 PBR + RNM 显微铸铜法线、HDR 穹顶高光带 + `16×` 各向异性 + `clearcoat` 包浆膜 + 2048 柔影 + 玄武岩/汉白石展台与拉丝铜环；桌面 GLB（Meshopt）反瘦身至 **`4,128,416 B`**（`-20.8%`）、移动高精版 **`1,407,184 B`**（`76,950` 面）；新增 Flyway `V36`，实测后端 `139/139`、前端 `532/532`、首屏 JS **`80,603 / 81,638 B`**、三大预算门禁全绿。
- **全量视听跃升 P0+P1+P2 端到端交付（分支 `codex/feat-audiovisual-upgrade`）**：按[执行计划](docs/plans/2026-12-19-audiovisual-upgrade-goal.md)与 [ADR-015](docs/decisions/ADR-015-audiovisual-spatial-narration-and-r5.md) 完成：① **P0 核心光影与点云**：`ThreeExhibitViewer` 切换 `AgXToneMapping`、重标定浅/深三档光棚、程序化暗房穹顶 PMREM、玄武岩底座微纹理与三足 Contact AO、反照率+曲率 22K 错金点云、Blender v5.6 渲染 8 张高清对照图版（`97.5 KB`）；② **P1 空间听觉与光学石板**：VSCO 2 CE/VCSL CC0 13 条真采样 Foley + 实时 3 厅 `ConvolverNode` IR + `-40 LUFS` 独立底噪、3D 方位/距离滤波与 6 秒关键帧铜鸣波纹、16 轨双语 `caption-only` 策展字幕条（支持热替换 `.m4a` 与四级闪避）、CIE Lab 离线烘焙石板法线/AO 图与声学反馈、正式开放「天光素读/暗室聚光/斜掠刻痕」3 档打光；③ **P2 沉浸锚点与长文**：合法手势首次开馆视听锚点、低频包络微呼吸（`<=8%` / `<=1.2%`）、桌面按需 6s 海报微循环与 LCP 后天窗丁达尔光束、24 等分黄铜微距镜与桌面极微落尘、宽屏长文 Scrollytelling 焦框、R5 立体声展宽试听台留档及独立 `audiovisual-assets-budget.mjs` 门禁。经 3 轮真浏览器实拍精修与独立只读复审通过（`0 P0 / 0 P1`）。
- **前端样式深度升级（2026-12-06～12-13，已封存至 `ddde45b`）**：完成 Track 0–6 全站视觉规范与 WOFF2 子集（`114,304 B`）、D2 暗房顶栏与 D3 后台看板以及青铜鼎 6 秒发现体验。

- **GitHub Actions CI 失败根治（2026-12-03，分支 `codex/fix-ci-failures`）**（历史归档摘要）：针对 `main` 合并后 Run `#47121042885` 完成测试上传目录隔离、品牌 `unicode-range` 扩充、WebGL 空间投影缓存切片与详情断言修正。
- **2026-11-28～11-29 生产级加固 v2（Track 1–4、5.1）及提交前阻塞修复**：去 JPA 改 `spring-boot-starter-jdbc`（JAR 减 38.8%）、清零重依赖 (`element-plus`/`motion-v`)、`LIKE ... ESCAPE '!'`、Flyway `V32–V35`、`ADMIN/CURATOR/RECEPTIONIST/STORE_MANAGER` 四角色 RBAC、零内联严格 CSP 与 Prometheus/受控 OpenAPI 已合并，详情见[需求追踪表 §6](docs/01-requirements-traceability.md#6-生产级加固性能与体系收敛增量验收2026-11-28) 与[v2 执行方案](docs/plans/2026-11-28-production-hardening-and-architecture-goal.md)。

## 最近完成（2026-11-26）与历史归档

- **历史交付归档（2026-11-22～2026-11-27）**：完成移动端预约页重构与声景高度修正（[预约计划](docs/plans/2026-11-27-mobile-appointment-redesign.md)）；移动端首页 `v4` 对齐、`<= 760px` 全出血精修（[精修计划](docs/plans/2026-11-26-mobile-home-curatorial-refinement.md)）、电子票根与共享底部抽屉模态焦点改造及默认构建独立门禁（[移动端审查方案 §8](docs/plans/2026-11-25-production-mobile-audit-and-remediation.md#8-实施与复验2026-11-25)）；Heluo Editorial 2.0/3.0 与 365 天全年预约、配乐 R4 AAC（[ADR-011](docs/decisions/ADR-011-music-r4-eastern-accents-and-aac-delivery.md)）、声景刻度 `AcousticRuler`、洛笙 AI v2.0–v2.3（[ADR-010](docs/decisions/ADR-010-luosheng-v2-museum-agent.md)）及后端安全 Gate 0–2（[ADR-012](docs/decisions/ADR-012-backend-trust-runtime-and-detail-visibility.md)），完整流水见 [2026 历史归档](docs/archive/status-2026.md)。

## 当前风险与运维注意

0. **公网预约与宿主风险**：PocketBay `#329` 曾复现外层/内层 ready 200/UP 但未来 7 天公开预约为空（M01），以及外层反馈热区覆盖（M03）、iframe 路由未同步（M08）与 CLS（M04）。推荐后续切至独立域名自建 MySQL 8.4（Track 5.1）或获准运行只读诊断 SQL（[诊断脚本](docs/testing/appointment-availability-diagnostics-h2.sql)）。
1. **生产开启安全阀**：开启 `VITE_GUIDE_ENABLED=true`、`MUSEUM_GUIDE_ENABLED=true` 时，密钥仅经服务端环境变量注入，日额度默认 `200` 次/天、最大并发 `4`，可通过 `MUSEUM_GUIDE_PAUSE_PATH` 热暂停或置 `MUSEUM_GUIDE_MODEL_ENABLED=false` 无缝切换至馆藏直出。
2. **移动旧版 Chrome 3D 既有问题**：Android V2366HA Chrome 133 存在 WebGL `contextlost`，无 WebGL 时 `ExhibitDetailView` 已自动温和降级至静态 3 看点图版。
3. **旧 Mailpit 仍在运行**：宿主机历史 `deploy-mailpit-1` 仍绑定 `0.0.0.0:8025`，待正式发布前确认归属并停用；本仓库 Compose 已将 Mailpit 约束在 `dev-mail` Profile 与 `127.0.0.1`。

## 下一步

1. 审阅《起床展示验收报告》与分支 `codex/feat-audiovisual-upgrade`，确认后推送分支或合入 `main`（R4 基线完整封存于 `codex/backup-2026-12-19-pre-av-upgrade` 随时可回滚）。
2. 在启动 Docker Desktop / 目标宿主机 Docker 引擎后，执行一次 `docker compose up -d --build` 与容器重建后 `/uploads/**` 原上传资源可读签收。
3. 待外部人工签核项（T5.2）：陌生人手机正式入口预约分享、PocketBay `#329` 诊断或独立域名迁出、旧 `deploy-mailpit-1` 停用、实体真机与读屏、五人三分钟认知盲测。
