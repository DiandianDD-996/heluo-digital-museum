# 项目状态

> 本文件只记录**当下状态、风险与下一步**（硬上限 150 行）。完整历史记录已归档至 [docs/archive/status-2026.md](docs/archive/status-2026.md)。

## 当前总览（2026-12-13）

[青铜鼎：从观看到发现](docs/plans/2026-12-13-bronze-ding-discovery-experience.md) Track 0–4 本地增量已验收，待用户审阅。Blender 5.2 另存 v5.6 并复验相机 JSON；首页看点进入后由访客启动 3D，先看侧面、自转观察或选择 6 秒演示，背视有解释与图版，手札按需保存。沿用 v5.5 双档 GLB，无迁移或部署。前端类型、485 项单测、构建与隔离浏览器 4 项专项通过；首屏 JS 78,872 B。真机、读屏、公网与生产性能仍待验，不替代下列历史全站回归。

PR #8 已合入 `main`（`f3a3b57`）；当前在分支 `codex/feat-frontend-style-upgrade-v4` 完成[前端样式升级方案](docs/plans/2026-12-06-frontend-style-upgrade-goal.md) **Track 0 至 Track 6** 全部改造、生产构筑门禁、全站 `shoot.mjs` 复扫、`oil-ui` 独立双盲复审精修及独享隔离 MySQL 8.4 全量 62 项 Playwright E2E 验收（`60 passed, 2 skipped`），审阅 `git diff` 后待用户确认提交。容器实际重建持久化（本地 Docker daemon 未运行）、公网正式入口预约（M01 / F-06）、PocketBay 宿主与真机（M03/M04/M08 / N-03）及 T5.2 外部人工签核项仍保持挂起。

| 模块 | 当前状态 | 说明 |
| --- | --- | --- |
| 全站前端样式升级与策展/后台体验收敛（Track 0–6） | **已完成全量门禁、双盲精修与隔离 MySQL 全量 E2E（待确认提交）** | 分支 `codex/feat-frontend-style-upgrade-v4`；实测 `vue-tsc` 0 错、`vitest` **91/91（479/479）**、首屏 JS **`78,881 / 81,638 B`**、CSS **`16,163 / 80,000 B`**、WOFF2 `114,304 / 120,000 B`、R4 `5,001,307 / 6,000,000 B`、隔离 MySQL E2E **60 passed, 2 skipped (1.9m)**；双盲复审 **0 P0 / 0 P1**；F-06/N-03 保持挂起 |
| 数字博物馆主体（前后端 + 3D + 预约 + 商城模拟支付 + 后台） | **提交前修复与 Track 1–4、5.1 全量门禁通过；容器重建与外部签核待验** | 修复后最新实测：后端 `139/139`（JAR `45,735,684 B`）、前端 `90/90（474/474）`、首屏 JS `78,228 B`、隔离 MySQL 8.4（`V35`）全量 E2E **60 passed, 2 skipped** + 双票碰撞防误核实测通过（保留 Track 4 原口径：`136` / `474` / `60 passed, 2 skipped`）；容器重建、M01/F-06、N-03 与 T5.2 挂起 |
| 前端审美跃迁与多模态策展体验 3.0（Heluo Editorial 3.0） | **已完成全量门禁与合并** | 基线封存至 `codex/backup-2026-11-24-baseline`，当前分支 `codex/feat-production-hardening-v4`；规范见 [design.md](design.md) |
| 洛笙 AI 向导 v2（可选扩展） | **v2.3 聊天抽屉便捷度与 365 天工具窗口已升级** | 支持 `Alt+L` / `Ctrl+/`、`420px ↔ 560px` 宽屏切换；[洛笙说明](docs/luosheng/README.md)、[ADR-010](docs/decisions/ADR-010-luosheng-v2-museum-agent.md) |

## 最近完成（2026-12-06～12-07）

- **前端样式深度升级全链路交付（Track 0–6，分支 `codex/feat-frontend-style-upgrade-v4`）**：按[前端样式升级方案](docs/plans/2026-12-06-frontend-style-upgrade-goal.md)采纳 D1/D2/D3 预案完成全链路改造：① **视觉规范与字体**：清零全站 9 组未定义 CSS 变量与 59 处 `<12px` 字号、扩充 [heluo-display-semibold-subset.woff2](frontend/src/assets/fonts/heluo-display-semibold-subset.woff2) 至 `639` 字形（`114,304 B`，已知标题缺字 `= 0`）、补全浅/深双主题对比度阶梯；② **前台与多模态精修**：落地 D2 暗房/3D 顶底栏黑曜接管、2 层 HUD、移动端沉底预览卡片与海报暗囊协同、首页三脉 `1.35fr : 1fr : 1fr` 与探索页无实框陈列；③ **后台看板与移动端适配**：禁用后台 `PointerCursor`、落地 D3 浅色白灰鎏金看板、`14 天` `0%` 零误绘蓝条、分类表头对齐与去空洞 `^ 新增` 徽章；④ **CSS 分层与动效收敛**：4 份路由样式入 `@layer views`，`AdminShell` CSS 拆包，内页去静态 GSAP 并为首页注入 `gsap.matchMedia()` `scrub`+`once` 叙事，同步更新 [design.md](design.md) 并归档 [历史设计评审](docs/archive/design-qa-2026-08-15-tactile-ui.md)；⑤ **双盲精修与终验**：经 `oil-ui` 视觉初审、真实浏览器 UX 走查与二轮无源码复核确认 **`0 P0 / 0 P1`** 准予发布（消零首屏五框滞留、390 暗房底栏 8px 缝隙、320px 类目裁切、测试数据污染与全站 `待确认` 文案及跨零点闭馆单测）。终态实测：`vue-tsc` 0 错、`vitest` **91/91（479/479）**、`test:e2e:types` 0 错、`build` 双门禁通过（首屏 JS `78,881 / 81,638 B`、CSS `16,163 / 80,000 B`、全量 JS `759,411 B`、CSS `82,628 B`、`WOFF2 114,304 B`、R4 `5,001,307 B`）、纯净库 57 组 `shoot.mjs` + 18 组拼图 `issues=[] lint=[]`、独享隔离 MySQL 8.4 全量 62 项 E2E **60 passed, 2 skipped (1.9m)**。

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

1. 审阅分支 `codex/feat-frontend-style-upgrade-v4` 当前全部改动与 `git diff`，确认后执行 `git commit` 留档。
2. 在启动 Docker Desktop / 目标宿主机 Docker 引擎后，执行一次 `docker compose up -d --build` 与容器重建后 `/uploads/**` 原上传资源可读签收。
3. 待外部人工签核项（T5.2）：陌生人手机正式入口预约分享、PocketBay `#329` 诊断或独立域名迁出、旧 `deploy-mailpit-1` 停用、实体真机与读屏、五人三分钟认知盲测。
