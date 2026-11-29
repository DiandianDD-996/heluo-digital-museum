# 河洛数字博物馆：生产级加固、性能治理、体验聚焦与产品闭环 Goal 执行方案

> 版本：`v2（经跨模型交叉评审修订，2026-11-28）`
> 日期：2026-11-28
> 状态：待确认 / 就绪可执行（适配 `/goal` 长程推进）
> 关联需求：`F-04`、`F-05`、`F-06`、`F-07`、`F-08`、`F-09`、`F-10`、`F-11`、`F-13`、`N-01`、`N-02`、`N-03`、`N-05`、`N-06`
> 关联决策与文档：[AGENTS.md](../../AGENTS.md)、[PROJECT_STATUS.md](../../PROJECT_STATUS.md)、[01-requirements-traceability.md](../01-requirements-traceability.md)、[ADR-012-backend-trust-runtime-and-detail-visibility.md](../decisions/ADR-012-backend-trust-runtime-and-detail-visibility.md)、拟新增 `ADR-013`（媒体上传与持久化存储）、拟新增 `ADR-014`（后台细粒度岗位 RBAC）

> [!NOTE]
> **源码复核勘误与 v2 核心修订摘要**：
> 1. **邮件异步链路与投递可靠性**：复核 [NotificationService.java](../../backend/src/main/java/com/heluo/museum/common/notification/NotificationService.java)（L59–L84）确认，邮件发送已采用 `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)` + `notificationExecutor` 异步执行，不存在“事务内同步阻塞 SMTP”。但其真正的缺口在于**线程池拒绝或 `MailException` 时仅记一条 `log.warn` 后静默丢弃**，缺少失败留痕与重试机制（已纳入 v2 T1.3）。
> 2. **v2 吸纳的 6 项交叉评审升级**：
>    - **业务闭环优先于工程洁癖**：将“去 JPA / 卸载 `element-plus` 与 `motion-v` / 拆分 5,000 行 CSS 与巨型 Vue”降为 **Track 4（P2 可选架构整理包）**，优先完成安全、数据口径、性能、3D 微导览聚焦、上传/RBAC 闭环及公网/真机验收；
>    - **指标口径与热门榜权威源修正**：修正后台将“按自然日去重 UV 直接求和”展示为“独立访客”造成的馆员误读；热门榜改由后端 `JOIN` 权威馆藏/文章/展项表取现行标题（同步消除 `max(target_title)` 改名滞后）；
>    - **废弃未经授权的默认自动放号**：没有馆方明确开放规则时自动出售未来名额存在业务事故风险，T2.4 改为**看板排班不足预警 + 过期表清理**（自动补排班默认 `false`）；
>    - **实测前置避免过度断言**：T1.2 先在真实 MySQL 8.4 实测订单有效期偏差再统一三端配置；T1.5 先按 HTML/静态资源/API 三类实测现有响应头再补齐缺失项；
>    - **3D 微导览聚焦模式与实拍遮挡修复**：针对 [pointcloud-tour-motif.png](../showcase/pointcloud-tour-motif.png) 中屏显元素过满及底部微导览条压挡空间标尺 `Ø 200 mm` 的实拍缺陷，在 Track 3 新增 **T3.1**；
>    - **真实观众认知验证**：在 Track 5 新增**五人三分钟独立观展认知盲测**，并把**陌生人用手机在正式入口走通预约与分享**列为外部验收第一顺位。

---

## 0. Goal 总目标、分层交付策略与完成红线（Done Definition）

本 Goal 旨在推动「河洛数字博物馆」从**“高完成度策展级全栈作品”**正式跨越到**“安全可控、口径准确、性能稳健、可交付馆方长期运维的生产级系统”**。全案按优先级划分为 **Track 0 ～ Track 5**（其中 Track 1～3 为 P0/P1 必做主线，Track 4 为 P2 可选独立架构整理包，Track 5 为生产编排加固与外部/人工终局收口），采用**单 Track 独立闭环、每阶段独立过全量门禁且可独立回滚**的交付纪律，严禁跨 Track 混改。

### 完成红线（Done Definition）

1. **后端门禁全绿**：`mvn -B test` 100% 通过；所有安全加固、口径修复、Flyway `V33`/`V34` 迁移（兼顾 MySQL 8.4 与 H2 `MODE=MySQL` 双引擎）、权限矩阵与媒体上传均须配有单元或集成测试。
2. **前端门禁与包体预算全绿**：`pnpm typecheck`、`pnpm test`、`pnpm test:e2e:types`、`pnpm build`（含 `scripts/bundle-budget.mjs` 首屏 JS gzip `<= 81,638 B`、CSS gzip `<= 80,000 B`、`woff2 === 0`、`scripts/music-assets-budget.mjs`）100% 通过。
3. **样式与无障碍纪律**：[07-admin.css](../../frontend/src/styles/07-admin.css)（及若执行 Track 4 拆分后的 `frontend/src/styles/admin/*.css`）严格保持**零 `#hex`、零 `!important`**，遵循 `@layer` 样式分层与 OKLCH 令牌体系；核心公开与后台页面保持零已知 `impeccable detect` 违规。
4. **E2E 与双端实机门禁**：全部 Playwright E2E（含新增 `admin-workspace-v2.e2e.ts`）通过；`1440×900` 深/浅双主题与 `390×844` 移动端零控制台报错、零横向溢出。
5. **诚实验收边界（严禁越权关闭状态）**：
   - 陌生人正式入口预约与分享验证、PocketBay `#329` 只读诊断或独立域名迁出、宿主机旧容器 `deploy-mailpit-1` 核实关停、实体真机（iOS/Android/微信）与读屏（VoiceOver/TalkBack）、五人三分钟观展认知盲测均属于**外部/人工验收边界**；
   - 在获得真实生产与真机实测证据前，绝不擅自关闭 `F-06` 与 `N-03`；
   - 严格遵循 `AGENTS.md`，未经用户明确确认不执行 `git commit`、`git push` 或破坏性清理操作。

---

## 1. 全局执行总览与依赖拓扑

```mermaid
flowchart LR
  T0["Track 0: 基线冻结与分支准备"] --> T1["Track 1 (P0): 安全/口径/时区/审计"]
  T1 --> T2["Track 2 (P0/P1): 性能治理与排班预警"]
  T2 --> T3["Track 3 (P1): 微导览聚焦/上传/RBAC/E2E"]
  T3 --> T5["Track 5 (P0外部): 部署加固与真机/盲测收口"]
  T3 -. "可选 P2 独立排期" .-> T4["Track 4 (P2): 去JPA/去重依赖/大文件拆分"]
```

| 阶段 | 优先级 | 核心目标 | 关键变更 / 迁移 | 风险等级 | 独立验收门禁 |
| --- | --- | --- | --- | --- | --- |
| **Track 0** | P0 | 冻结可比对基线，隔离未跟踪材料 | 建立分支 `codex/feat-production-hardening-v4`；记录前后端基线；隔离 `docs/promo/` | 低 | 基线数据留档、工作区边界清晰 |
| **Track 1** | P0 必做 | 封堵埋点篡改、修正 UV 口径与热门榜主档关联、时区实测统一、登录限流、审计与通知留痕 | `SiteAnalyticsService` + `AdminDashboardController` JOIN + `AdminDashboardView` UV 文案、真实 MySQL 时区实测 + `Clock` 统一、登录/注册限流、`JwtService` TTL、禁用吊销会话、异常修正、`AdminContentController` 审计、`NotificationService` 失败留痕、响应头实测加固 | 中 | 安全单测 + MySQL 时区实测 + 响应头实测 + E2E 回归 |
| **Track 2** | P0/P1 必做 | 消除核验码全表扫隐患、N+1、潜在锁序死锁，上线排班不足预警与表清理 | **Flyway V33**（核验码落库与唯一索引）、订单列表批量拉取、加锁序统一与 `OrderExpiryJob` 分批、`MuseumHousekeepingScheduler`（预警 + 清理，默认不自动放号） | 中 | H2 & MySQL 8.4 V33 迁移 + 并发锁测试 + 调度器单测 |
| **Track 3** | P1 必做 | 修复微导览实拍遮挡与分心，补齐上传、岗位 RBAC 与后台 2.0 E2E | 3D 微导览聚焦模式（修 `Ø 200 mm` 压挡）、**ADR-013** 上传流水线、**Flyway V34** + **ADR-014** 4 角色 RBAC、`admin-workspace-v2.e2e.ts` 接入 CI | 中高 | 微导览截图复验 + 魔数拒毒测试 + 4 角色 403 矩阵 + CI MySQL E2E |
| **Track 4** | P2 可选 | 架构整理与工程瘦身（独立排期，不阻塞业务交付） | 后端去 `data-jpa` 换 `jdbc` 并抽 Service；前端清零 `element-plus` / `@element-plus/icons-vue` / `motion-v`；拆分 `07-admin.css` 与 4 大巨型 Vue 文件 | 高 | JAR/Bundle 前后对比 + `BottomSheet` 触屏拖拽回归硬门禁 + 全量 E2E |
| **Track 5** | P0 外部 / P1 运维 | 独立域名编排加固、可观测性与公网/真机/五人盲测终局收口 | `deploy/compose.yaml` 加固、`deploy/Caddyfile.example`、Prometheus/可选 OpenAPI、外部 5 项人工验收签核清单 | 低（代码部分） | `compose config` + 容器就绪检查 + 外部/真机/盲测签核 |

---

## 2. Track 0：基线冻结与分支治理

### T0.1 工作分支与脏文件隔离
- 从 `main`（`3550435`）创建并确认工作分支 `codex/feat-production-hardening-v4`。
- 保持工作区原有未跟踪目录 `docs/promo/` 独立不触碰，不夹带进任何代码变更或提交审查范围。

### T0.2 量化基线采集
1. **后端基线**：记录 `mvn -B test` 通过总数与耗时；`mvn -B -DskipTests package` 产出的 `museum-api-*.jar` 字节大小与冷启动耗时。
2. **前端基线**：记录 `pnpm test` 文件/用例总数；`pnpm build` 输出的首屏 JS gzip、首屏 CSS gzip、全量 JS/CSS gzip（参考 [resource-budget.json](../../frontend/scripts/resource-budget.json) 与 [bundle-budget.mjs](../../frontend/scripts/bundle-budget.mjs)）。

---

## 3. Track 1：安全漏洞封堵、统计口径修正、时区实测与审计闭环（P0 必做）

### T1.1 封堵匿名埋点篡改、热门榜关联权威主档与修正“独立访客”口径
- **涉及文件**：
  - [SiteAnalyticsController.java](../../backend/src/main/java/com/heluo/museum/analytics/SiteAnalyticsController.java)
  - [SiteAnalyticsService.java](../../backend/src/main/java/com/heluo/museum/analytics/SiteAnalyticsService.java)
  - [AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java)（L138、L272–L289）
  - [AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)（L272 及图表副标题）
  - [RankedBarChart.vue](../../frontend/src/components/admin/charts/RankedBarChart.vue)
  - [visitTracker.ts](../../frontend/src/lib/visitTracker.ts)
- **现状缺陷**：
  1. `POST /api/v1/analytics/page-view` 虽已有每分钟 60 次限频，但仍直接把客户端传入的 `targetTitle` 写入 `site_page_daily_stats`（`target_title=coalesce(?,target_title)`），且不校验 `targetSlug` 是否真实存在。匿名攻击者可污染热门榜展示标题或灌入海量随机 `slug` 脏行。
  2. `AdminDashboardController`（L273）用 `max(target_title)` 聚合热门榜标题，即便写入端可信，文物改名后看板也会滞后或按字典序取错名。
  3. **统计口径误导（GPT 新发现）**：[SiteAnalyticsService.java](../../backend/src/main/java/com/heluo/museum/analytics/SiteAnalyticsService.java#L68) 按自然日加盐去重，[AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java#L138) 将 `7/30/90` 天每日 `uv_count` 直接累加，而 [AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue#L272) 显示为 `独立访客 xxx UV`。同一观众连续 7 天每日来访会被计为 7，极易让馆员误解为 7 个不同的人。
  4. `markUniqueVisitor` 与 `upsertDailyStat` 在 `@Transactional` 内靠捕获 `DataIntegrityViolationException` 实现去重与更新，在并发下存在异常流控与事务状态风险。
- **实施方案**：
  1. **写端权威校验**：`PageViewRequest` 保持对 `targetTitle` 的 JSON 反序列化兼容但服务端**完全丢弃**；`ARTIFACT`/`ARTICLE`/`EXHIBIT` 必须反查权威表校验 `status='PUBLISHED' and deleted_at is null`，不存在则返回 `recorded: false` 静默丢弃；静态路由清空 `slug` 并使用服务端固定标题；`visitTracker.ts` 停止发送 `targetTitle`。改用无事务回滚污染的幂等 SQL（兼容 MySQL 8.4 与 H2）。
  2. **读端热门榜关联权威主档**：`AdminDashboardController` 查询 `topContent` 时，关联 `artifacts`、`articles`、`exhibits_3d` 权威表读取当前最新标题（仅当对应记录已删除时才回退 `target_title` 或过滤），彻底解耦统计表冗余标题。
  3. **修正“独立访客”周期求和口径误导**：
     - 保留现有按日匿名加盐去重的隐私保护设计；
     - 在 [AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue#L272)（L272）与 `RankedBarChart.vue` 将周期累计指标文案明确修正为 `累计日访客（按日去重之和）`（或同时展示 `日均 xx UV`），并在副标题/提示条注明：`按自然日匿名去重后累加，同一观众跨天多次访问按天计次`，消除馆员读数误解。
- **验收标准**：
  - 单测覆盖篡改 `targetTitle` 无效、伪造 `slug` 不入库、文物改名后热门榜立即反映新标题、同访客同日重复访问仅计 1 UV；
  - 前端单测与视觉巡检确认新标签与口径说明在 `1440×900` 与 `390×844` 下零截断、零溢出。

### T1.2 前置实测真实 MySQL 时区偏差并统一全链路时间契约
- **涉及文件**：
  - [deploy/compose.yaml](../../deploy/compose.yaml)（L31）、[application.yml](../../backend/src/main/resources/application.yml)（L5）、[.github/workflows/ci.yml](../../.github/workflows/ci.yml)（L62）
  - [OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)、[OrderExpiryJob.java](../../backend/src/main/java/com/heluo/museum/store/OrderExpiryJob.java)、[AuthController.java](../../backend/src/main/java/com/heluo/museum/auth/AuthController.java)、[JwtAuthenticationFilter.java](../../backend/src/main/java/com/heluo/museum/auth/JwtAuthenticationFilter.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)
- **实施前必做实测（先证伪/量化再改动）**：
  - 在 `deploy/compose.yaml`（`serverTimezone=Asia/Shanghai` 对默认 UTC 的 `mysql:8.4` 容器）与 `application.yml`/`ci.yml`（`serverTimezone=UTC`）环境下，先通过集成检查/实测验证刚创建订单的 `expires_at` 与数据库 `current_timestamp(3)` 之间的实际差值（明确记录是否出现 8 小时漂移，且注明此项与 PocketBay 文件型 H2 线上预约为空无关）。
- **实施方案**：
  1. **三端配置显式统一**：将 `deploy/compose.yaml`、`application.yml`、`ci.yml` 的 JDBC `serverTimezone` 与 MySQL 容器时区（`TZ=Asia/Shanghai` + `--default-time-zone=+08:00`）统一对齐，彻底消灭环境分裂。
  2. **参数化时钟替代 SQL `current_timestamp(3)` 比较**：上述业务控制器、认证过滤器与超时任务全部使用注入的 `Clock`（[MuseumTimeConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/MuseumTimeConfiguration.java)）在 Java 侧生成与比较 `Timestamp`/`LocalDateTime` 参数，不再把 Java 写入的时间戳与数据库节点的 `current_timestamp(3)` 混用比较。
- **验收标准**：在真实 MySQL 8.4（UTC 容器与上海配置对比）及 H2 双环境下实测：新建订单 30 分钟超时窗、JWT 8 小时有效期、密码重置 30 分钟有效期与“今日核销数”精确到秒无漂移。

### T1.3 认证限流、JWT TTL 死配置修复、禁用吊销会话、异常修正与通知投递留痕
- **涉及文件**：
  - [AuthController.java](../../backend/src/main/java/com/heluo/museum/auth/AuthController.java)、[JwtService.java](../../backend/src/main/java/com/heluo/museum/auth/JwtService.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)
  - [GlobalExceptionHandler.java](../../backend/src/main/java/com/heluo/museum/common/error/GlobalExceptionHandler.java)
  - [NotificationService.java](../../backend/src/main/java/com/heluo/museum/common/notification/NotificationService.java)
- **实施方案**：
  1. **登录与注册限流**：`/api/v1/auth/login` 接入 `SlidingWindowLimiter`（IP 限流 + 同账号连续错密退避限流返回 `429 TOO_MANY_REQUESTS`），`/api/v1/auth/register` 接入 IP 限流（注意测试阈值与现有 E2E 同 IP 登录频次不冲突）。
  2. **修复 `JwtService` TTL 死配置**：注入 `@Value("${museum.security.access-token-ttl:PT8H}") Duration accessTokenTtl` 与 `Clock`（校验 `PT5M ~ P7D`），替换硬编码的 8 小时。
  3. **禁用用户同步吊销会话**：`AdminUserController.updateStatus` 设为 `DISABLED` 时同步 `update auth_sessions set revoked_at=? where user_id=? and revoked_at is null`，彻底防止日后解禁时旧 Token 复活。
  4. **修正异常误映射**：移除 `GlobalExceptionHandler` L27 将 `IncorrectResultSizeDataAccessException` 一律返回 `401 "用户名或密码错误"` 的逻辑，避免掩盖非认证数据异常（改记告警日志返回 `500`）。
  5. **加固 `NotificationService` 投递可靠性**：当 `notificationExecutor` 拒绝任务或 `mailSender.send` 抛出 `MailException` 时，增加 1 次轻量延迟退避重试，并在最终失败时通过 `OperationLogService` 记录不含邮箱/令牌明文的失败审计（`NOTIFICATION` / `DELIVERY_FAILED`），让管理员可感知、可排查。
- **验收标准**：覆盖登录爆破 429、注册限流、自定义 TTL 生效、禁用→解禁旧 Token 返回 401、非认证多行查询返回 500、通知异常触发重试与失败审计 6 项单测。

### T1.4 补齐内容管理审计盲区
- **涉及文件**：[AdminContentController.java](../../backend/src/main/java/com/heluo/museum/content/AdminContentController.java)
- **实施方案**：注入 `OperationLogService`，为分类新建/更新，以及文物/文章的创建、更新、发布、撤回、软删除、恢复全部补齐 `CONTENT` 模块审计日志，确保后台 `AdminLogsView` 全量可追溯。
- **验收标准**：内容 CRUD 集成测试断言 `operation_logs` 逐条落库。

### T1.5 按资源类型实测安全响应头并加固双拓扑（Nginx + Spring Security）
- **涉及文件**：[frontend/nginx.conf](../../frontend/nginx.conf)、[SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)
- **实施前实测**：分别检查 HTML（`/`）、静态资源（`/assets/*`）、API（`/api/v1/*`）三类端点的实际响应头（确认 Spring Security 默认已经发送的 `X-Content-Type-Options: nosniff` 等，避免重复或矛盾头）。
- **实施方案**：
  1. 在 [frontend/nginx.conf](../../frontend/nginx.conf) 与 Spring Security 层统一补齐缺失的 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy: camera=(), microphone=(), geolocation=()`；
  2. 配置兼容 Three.js / WebGL / Canvas 导出（`img-src 'self' data: blob:`、`worker-src 'self' blob:`、`connect-src 'self'`、`script-src 'self'`、`style-src 'self' 'unsafe-inline'`）的分级 `Content-Security-Policy`（独立 Nginx 设 `frame-ancestors 'self'`，PocketBay Profile 按宿主需求单独控制）；
  3. 清理 `SecurityConfiguration.java` 未使用的 CORS import 或改为显式可配白名单 Bean。
- **验收标准**：三类路径响应头校验通过；Playwright 实跑 3D、斜射光、票根/手账 `.png` 导出、音频与洛笙 SSE 零 CSP 拦截报错。

---

## 4. Track 2：消除隐藏性能隐患、排班不足预警与表清理自治（P0/P1 必做）

### T2.1 预约核验码持久化与 $O(1)$ 索引直查（Flyway V33）
- **涉及文件**：
  - 新增 `backend/src/main/resources/db/migration/V33__persist_appointment_verification_code.sql`
  - [AppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentController.java)、[AdminAppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentController.java)、[AppointmentVerification.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentVerification.java)
- **现状缺陷**：[AdminAppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentController.java#L534-L575) 通过 10 位核验码查询时，会先拉取未来 366 天或全库（无 `LIMIT`）`CONFIRMED` 预约进入内存逐条算 HMAC 比对。随着预约规模扩大，存在明显的慢查询与内存放大隐患，且强耦合 `MUSEUM_JWT_SECRET` 导致密钥轮换风险。
- **实施方案**：
  1. **V33 迁移**：在 `appointments` 表增加 `verification_code VARCHAR(16) NULL` 与唯一索引 `uq_appointments_verification_code`（兼容 MySQL 8.4 与 H2）。
  2. **落库与索引直查**：`AppointmentController.create` 写入 10 位大写核验码；提供幂等历史空值回填（仅针对 `verification_code IS NULL`）；`AdminAppointmentController` 核验码查询改为 `where a.verification_code = ?` $O(1)$ 索引直查（保留对极少数未回填行的安全兜底）。
- **验收标准**：MySQL 8.4 与 H2 双库 V33 迁移通过；新建与历史回填记录均走索引直查命中。

### T2.2 消灭订单分页 N+1 与认证高频双查
- **涉及文件**：
  - [OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)（L114–L116）、[AdminStoreController.java](../../backend/src/main/java/com/heluo/museum/store/AdminStoreController.java)
  - [JwtAuthenticationFilter.java](../../backend/src/main/java/com/heluo/museum/auth/JwtAuthenticationFilter.java)（L39–L40）
- **实施方案**：
  1. 订单分页先取当前页 `orders`，再单次 `where order_id in (...) order by order_id, id` 批量拉取明细并内存聚合（1 页 20 条从 42 次 SQL 降至 3 次）；后台订单列表同步优化。
  2. `JwtAuthenticationFilter` 将 session 校验与用户角色查询合并为单条 `JOIN` SQL，每次认证请求减少 1 次 DB 往返。
- **验收标准**：单测验证空页、多明细顺序完全一致，回归 `order-concurrency.e2e.ts` 与 `authorization-statistics.e2e.ts`。

### T2.3 消除高并发潜在锁序死锁并加固 `OrderExpiryJob` 分批清理
- **涉及文件**：[OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)、[OrderExpiryJob.java](../../backend/src/main/java/com/heluo/museum/store/OrderExpiryJob.java)
- **实施方案**：
  1. `OrderController.lockCartItems` 增加 `order by p.id asc`，`pay`、`expire` 与 `OrderExpiryJob` 均按 `product_id ASC` 顺序更新 `products` 行，消除交叉购物车并发下单的潜在 InnoDB 死锁风险。
  2. `OrderExpiryJob` 改为每次 `LIMIT 100` 分批处理（循环直至本轮无剩余或达单次上限），释放锁定库存并补齐 `OperationLogService.record(null, "ORDER", "EXPIRE", "ORDER", String.valueOf(id))` 审计日志（[V5](../../backend/src/main/resources/db/migration/V5__create_password_reset_and_operation_log_tables.sql#L17) 已允许 `actor_user_id` 为 `NULL`）。
- **验收标准**：并发交叉购物车集成测试零死锁；超时取消任务按批处理且审计日志可查。

### T2.4 排班不足预警与过期表定期清理（严禁未经授权默认自动放号）
- **涉及文件**：
  - 新增 `backend/src/main/java/com/heluo/museum/common/schedule/MuseumHousekeepingScheduler.java`
  - [AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java)（扩展 `todoCounts`）
  - [AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)（展示排班预警待办，一键跳 `/admin/slots`）
  - [application.yml](../../backend/src/main/resources/application.yml)
- **为什么改掉“自动补排班”（采纳 GPT 评审意见）**：在没有馆方确认的节假日/特展/检修规则下，系统静默向未来自动投放可预约名额，可能把本应闭馆的日期直接卖出门票，造成比暂无排班更严重的业务事故。
- **实施方案**：
  1. **默认不自动放号，改为“排班预警 → 馆员审核批排”**：`museum.housekeeping.rolling-slots-enabled` 默认设为 `false`；在看板 `todoCounts` 新增 `lowFutureSlotDaysCount`（统计未来 30 天内周二至周日仍无任何 `OPEN` 时段的天数），当不足时在看板「馆务待办与预警」高亮提示馆员点击直达 `/admin/slots` 使用现成的 90 天批量排班抽屉人工放号（仅当馆方显式开启开关才允许受控滚动补缺，且绝不覆盖手工 `CLOSED`/`CANCELLED` 记录）。
  2. **过期数据表定期瘦身**：`MuseumHousekeepingScheduler` 每日凌晨按 `LIMIT 1000` 分批清理过期超过 7 天的 `auth_sessions`、`password_reset_tokens`，以及距今超过 30 天的 `site_visitor_daily_uniques` 明细行（**永久保留** `site_page_daily_stats` 汇总数据）。
- **验收标准**：可注入 `Clock` 的单测覆盖排班不足统计、默认关闭自动写时段、分批清理过期会话与去重明细且汇总统计零丢失。

---

## 5. Track 3：策展体验聚焦与真实产品闭环（P1 必做）

### T3.1 3D 微导览聚焦模式 & 修复实拍空间标尺压挡缺陷
- **涉及文件**：
  - [ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue)
  - [ThreeExhibitViewer.vue](../../frontend/src/components/ThreeExhibitViewer.vue)
- **问题实证（来自实拍图与 GPT 交叉评审）**：
  - 查阅 [pointcloud-tour-motif.png](../showcase/pointcloud-tour-motif.png) 可见：① 进入「3 步微导览」后，顶部仍同时显示 6 个胶囊 + 声景邀请条，底部堆着微导览条 + 控制坞 + 十二律吕声景尺，初次观展极易分散注意力；② 底部微导览浮条（`02 / 03 器腹兽面纹带`）**实机压挡并截断了空间标尺底部的 `Ø 200 mm` 尺寸文字**。
- **实施方案**：
  1. **开启微导览即进入「聚焦模式」**：当 3 步微导览处于激活态时，界面自动柔和收隐空间标尺（`showRuler` 临时让位，既减少屏幕噪音又**彻底解决 `Ø 200 mm` 被底部浮条压挡的遮挡 Bug**）以及浮悬的声景邀请条，优先突出**“看哪里（锚点提示）、为什么看（导览词）、下一步”**，并在导览结束或关闭时平滑恢复。
  2. **兜底间距防御**：非微导览态同时开启空间标尺与控制坞时，确保标尺底部文字基线与控制坞之间保留至少 `16px` 安全间隙，在 `1440×900` 与 `390×844` 均零压字。
- **验收标准**：Playwright 实机截图对比修复前后的点云纹带微导览画面，确认无文字裁切遮挡、元素明显更聚焦，且原有 3 步手势接管/回归全绿。

### T3.2 后台媒体与 3D 模型上传流水线（新增 `ADR-013`）
- **决策边界**：遵循 `AGENTS.md`（不擅自引入未批准的云服务），先落地抽象接口 `MediaStorageService` + 本地持久化实现 `LocalMediaStorageService`（可配置 `MUSEUM_UPLOAD_DIR`），并预留 S3/MinIO 扩展口。
- **涉及文件**：
  - 新增 `docs/decisions/ADR-013-media-upload-and-persistent-storage.md`
  - 新增 `backend/src/main/java/com/heluo/museum/media/{MediaStorageService,LocalMediaStorageService,AdminMediaController}.java`
  - 修改 [StaticResourceCacheConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/StaticResourceCacheConfiguration.java)、[SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)、[application.yml](../../backend/src/main/resources/application.yml)、[application-pocketbay.yml](../../backend/src/main/resources/application-pocketbay.yml)、[frontend/nginx.conf](../../frontend/nginx.conf)、[deploy/compose.yaml](../../deploy/compose.yaml)
  - 新增 `frontend/src/components/AdminMediaUploader.vue`，接入 `AdminContentView.vue`、`AdminExhibitsView.vue`、`AdminProductsView.vue`
- **安全与功能规格**：
  1. 端点 `POST /api/v1/admin/media/upload`（`kind=IMAGE|MODEL_3D`），前端同步保留直接填既有 `/media/...` URL 的兼容模式。
  2. 魔数头 + 大小硬校验：`IMAGE` `<= 10 MB`（仅 `.webp` `RIFF....WEBP`、`.png` `89 50 4E 47`、`.jpg/.jpeg` `FF D8 FF`，**禁传 `.svg` 防 XSS**）；`MODEL_3D` `<= 25 MB`（仅 `.glb` 魔数 `glTF` `0x676C5446`）。同步调整 Spring multipart `30MB/32MB` 与 Nginx `client_max_body_size 30m`。
  3. UUID 隔离路径 `YYYY/MM/<UUID>.<ext>` 落盘到独立持久卷（Compose `museum-uploads`，PocketBay `/data/uploads`），响应 `/uploads/**` 强制输出 `X-Content-Type-Options: nosniff`，全量记入 `OperationLogService` 审计。
- **验收标准**：单测覆盖伪装魔数（HTML/SVG 改后缀 `.png`）、超限文件、路径穿越文件名拒绝，以及合法 WebP/GLB 上传回读。

### T3.3 细粒度岗位 RBAC 与多管理员治理（Flyway V34 + 新增 `ADR-014`）
- **涉及文件**：
  - 新增 `docs/decisions/ADR-014-fine-grained-staff-rbac.md`
  - 新增 `backend/src/main/resources/db/migration/V34__add_staff_rbac_roles.sql`
  - 修改 [SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)、[AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java)
  - 修改 [router/index.ts](../../frontend/src/router/index.ts)、[AdminShell.vue](../../frontend/src/components/AdminShell.vue)、[AdminCommandPalette.vue](../../frontend/src/components/AdminCommandPalette.vue)、[AdminUsersView.vue](../../frontend/src/views/AdminUsersView.vue)、[useAdminNavCounts.ts](../../frontend/src/composables/useAdminNavCounts.ts)
- **权限边界（后端唯一可信边界，保持 `ADMIN` 与 `USER` 100% 向下兼容）**：
  - `V34` 新增角色：`CURATOR`（策展编辑）、`RECEPTIONIST`（前厅核销员）、`STORE_MANAGER`（文创运营）。
  - `ADMIN`：全部 `/api/v1/admin/**`；`CURATOR`：看板只读 + 分类/文物/文章/3D 展项/媒体上传；`RECEPTIONIST`：看板摘要只读 + 时段只读 + 预约查看/确认/核销/导出；`STORE_MANAGER`：看板只读 + 商品/订单/媒体上传。
  - **防自锁与防提权**：仅 `ADMIN` 可创建员工账号或调整角色（公开注册只能获得 `USER`）；禁止禁用或降权最后一个活跃 `ADMIN`；角色变更或禁用同步吊销既有 `auth_sessions`；前端侧边栏、`Ctrl+K` 指令栏与路由守卫按 `meta.roles` 同步裁剪。
- **验收标准**：后端 MockMvc 覆盖 4 角色 × 全模块接口权限矩阵（越权必 403）及最后一个 `ADMIN` 防自锁校验。

### T3.4 后台 2.0 全套 Playwright E2E 回归
- **涉及文件**：新增 `frontend/e2e/admin-workspace-v2.e2e.ts`，纳入 [.github/workflows/ci.yml](../../.github/workflows/ci.yml) 的 `business-mysql` 任务。
- **覆盖场景**：看板 `7/30/90` 天切换与 UV 口径核验、月历排班与 10 位核验码核销（实测 V33 索引路径）、媒体上传与回显、文创 `+10` 补货与订单 BOM CSV 导出、`Ctrl+K` 指令栏、4 角色 RBAC 菜单隔离与越权 403 矩阵。

---

## 6. Track 4：可选架构整理包 — 前后端工程瘦身与大文件拆分（P2 独立排期）

> [!IMPORTANT]
> 本 Track 属于**高改动面、可独立延后排期的工程整理包**，绝不阻塞 Track 1～3 与 Track 5 的业务闭环与线上发布；执行时须逐项独立验证，严防回归既有交互。

### T4.1 后端移除零使用的 JPA/Hibernate 并抽离核心 Service 层
- **涉及文件**：[backend/pom.xml](../../backend/pom.xml)、[application.yml](../../backend/src/main/resources/application.yml)、[application-pocketbay.yml](../../backend/src/main/resources/application-pocketbay.yml)、控制器 `jakarta.transaction.Transactional` → Spring `@Transactional`（特别核对 `OrderController.pay` 的 `dontRollbackOn` → `noRollbackFor = PaymentExpiredException.class`），抽离 `CsvExportSupport`、`AdminAppointmentService`、`AdminContentService`、`AdminStoreService`。
- **验收标准**：`mvn -B test` 全绿（重点核验订单超时 `PaymentExpiredException` 后事务仍提交取消状态），并记录 JAR 体积与冷启动耗时对比。

### T4.2 前端清零 `element-plus`、`@element-plus/icons-vue` 与 `motion-v`
- **涉及文件**：[frontend/package.json](../../frontend/package.json)、新增 `MuseumIcon.vue` 与 `AdminSelect.vue`、改造 [BottomSheet.vue](../../frontend/src/components/BottomSheet.vue)、`AdminContentView.vue`、`AdminOperationsView.vue` 及 11 个图标引用处。
- **硬前置门禁**：在替换 `BottomSheet.vue` 的 `motion-v` 前，必须锁定 `mobile-remediation.e2e.ts` 与 `business.e2e.ts` 中**移动购物袋触屏上拖/下拖、Spring 回弹、双向 Tab 焦点循环与关闭回焦**的全部浏览器实测；用原生 Pointer Events + CSS 弹簧过渡重写后，全部上述用例必须 100% 原样通过，且 Home 首屏仍零静态导入无关图标。

### T4.3 拆分巨型 CSS 与 Vue 上帝文件 & 后台旧总页收敛
- **涉及文件**：[07-admin.css](../../frontend/src/styles/07-admin.css)（5,091 行 → `styles/admin/*.css` 6 模块，延续零 `#hex` 零 `!important`）、`AppointmentView.vue`（2,846 行）、`ExhibitDetailView.vue`（2,583 行）、`HomeView.vue`（1,973 行）、`LuoshengSiteGuide.vue`（1,926 行）、`AdminOperationsView.vue`（756 行收敛为兼容导向页）。
- **验收标准**：`pnpm build` 首屏 JS/CSS 预算不升反降、`impeccable detect` 0 违规、全路由 1440/390 双主题视觉巡检零溢出。

---

## 7. Track 5：独立部署加固、可观测性与公网/真机/认知终局收口

### T5.1 独立生产编排加固与轻量可观测性（可由代码交付）
- **涉及文件**：
  - [deploy/compose.yaml](../../deploy/compose.yaml)、[deploy/.env.example](../../deploy/.env.example)、新增 `deploy/Caddyfile.example`（独立域名自动 HTTPS + SSE 关缓冲 + 安全头 + `/uploads/` 代理，彻底摆脱 PocketBay iframe）
  - [backend/pom.xml](../../backend/pom.xml)、[application.yml](../../backend/src/main/resources/application.yml)
- **实施方案**：
  1. `deploy/compose.yaml` 补齐 `restart: unless-stopped`、`backend` 与 `frontend` 健康检查、`museum-uploads` 命名卷、内存/CPU 限额与统一时区变量；更新 `deploy/.env.example` 说明 `MUSEUM_ANALYTICS_VISITOR_SALT` 与 `MUSEUM_UPLOAD_DIR`；
  2. 接入 `micrometer-registry-prometheus`（仅内网暴露，Nginx 禁止公网直接访问 `/actuator/prometheus`）与默认关闭的 `springdoc-openapi-starter-webmvc-ui`（`springdoc.api-docs.enabled=false`，仅开发/联调开启）。

### T5.2 外部与人工终局验收签核清单（按优先级排序，不可由代码自证）
1. **#1 陌生人手机正式入口实走闭环（最高优先）**：请未参与开发的测试者使用个人手机访问正式入口，独立走通一次**登录/注册 → 预约时段选中 → 电子票根生成 → 将看中的文物/展项深链接分享给他人并打开直达**。
2. **#2 解决公网 M01 与宿主限制（M03/M04/M08）**：获 PocketBay `#329` 授权运行只读诊断 SQL（[appointment-availability-diagnostics-h2.sql](../testing/appointment-availability-diagnostics-h2.sql)）查明正式库预约为空根因，**或**切换至基于 `deploy/compose.yaml` + `deploy/Caddyfile.example` 的独立域名 MySQL 8.4 部署（推荐后者）。
3. **#3 核实并清理宿主机旧测试收件箱**：确认当前宿主机环境 `deploy-mailpit-1` 是否仍在运行，核实归属后获准停用绑定 `0.0.0.0:8025` 的历史实例（本仓库 `deploy/compose.yaml` 已将 Mailpit 约束在 `dev-mail` Profile 与 `127.0.0.1`）。
4. **#4 实体真机与读屏回归**：完成真实 iOS Safari、Android Chrome（含 WebGL `contextlost` 降级）、微信内置浏览器及系统读屏（VoiceOver / TalkBack）走查，并在独立域名 HTTPS 下跑通 3 次冷缓存移动 Lighthouse（LCP `<= 2.5s`、CLS `0`）。
5. **#5 五人三分钟独立观展认知盲测（策展价值终极验收）**：邀请 5 位未接触过本项目的观众，**不听作者任何前置讲解**，自选展品自由观展 3 分钟，随后回答三个问题：① 能否说出青铜鼎的一个具体可见特征（如鼎耳、兽面纹带或三足）及它在哪里看到；② 能否解释石板展项中“斜射光”为什么有助于看清表面纹理；③ 能否分清馆藏档案事实与数字重制/概念演绎的边界。根据盲测反馈决定下一轮策展文案微调。

---

## 8. 风险清单、回滚策略与 `/goal` 执行纪律

### 8.1 关键风险与应对

| 风险点 | 可能影响 | 预防与回滚策略 |
| --- | --- | --- |
| **时区切换引发边界用例偏差** | 订单超时或日统计跨天边界失败 | T1.2 先在真实 MySQL 8.4 实测量化偏差；Java 侧统一走注入 `Clock` 参数化时间并在 H2 + MySQL 双库过全套 E2E |
| **去 JPA 后 `@Transactional` 语义漏改** | `PaymentExpiredException` 导致订单取消被回滚 | T4.1 明确改为 `noRollbackFor = PaymentExpiredException.class` 并保留专门单测回归 |
| **去 `motion-v` 引起移动抽屉退化** | iOS WebKit 拖拽回弹或 Tab 焦点异常 | T4.2 设触屏拖拽与焦点回焦硬门禁，未通过绝不合入且可单文件回退 |
| **CSP 头过严误杀 3D/导出/音频** | WebGL Shader、Canvas PNG 导出或 Blob URL 报错 | T1.5 在 Playwright 中开启 `pageerror` 与 CSP 违例监听全路由实测 |
| **排班与权限变更破坏存量测试** | 既有 `ADMIN` 或预约夹具断言失败 | 保留 `ADMIN` 100% 全权限兼容；默认关闭自动放号，只增设看板待办预警字段 |

### 8.2 单 Track 标准验证命令块

```powershell
# 1. 后端编译与全部单测/集成测试
mvn -B -f backend/pom.xml test

# 2. 前端类型检查、Vitest 全部单测、E2E 类型检查与生产构建 + 双预算门禁
pnpm --dir frontend typecheck && pnpm --dir frontend test && pnpm --dir frontend test:e2e:types && pnpm --dir frontend build

# 3. Compose 配置校验
docker compose -f deploy/compose.yaml config --quiet

# 4. Track 1/2/3/4 完成后，启动 MySQL 隔离环境跑全量 Playwright E2E（含 admin-workspace-v2.e2e.ts）
```

### 8.3 每阶段收尾文档同步规范
1. 在本方案 §9 追踪表补录该 Track 的修改文件与实测对比指标；
2. 同步更新 [PROJECT_STATUS.md](../../PROJECT_STATUS.md)（严格 `<= 150` 行）与 [01-requirements-traceability.md](../01-requirements-traceability.md)；
3. Track 3 落地前同步提交 `ADR-013` 与 `ADR-014`；
4. 检查 `git status` 与 `git diff`，仅在用户明确确认后执行 `git commit` / `git push`。

---

## 9. 阶段执行追踪表（供 `/goal` 实时打钩）

| Track | 优先级 | 状态 | 实际修改文件清单 | 验证结果与关键指标 |
| --- | --- | --- | --- | --- |
| **Track 0：基线冻结与分支准备** | P0 | `已完成` | 分支 `codex/feat-production-hardening-v4`（基线 `3550435`），未触碰 `docs/promo/` | 后端 `mvn test` **116/116**（`80.56 s`）、JAR `67,325,354 B`、冷启动 `11,348 ms`；前端 `typecheck` 0 错、`vitest` **86/86（465/465）**、`test:e2e:types` 0 错、`vite build` 首屏 JS **`77,116 / 81,638 B`**、CSS **`15,348 / 80,000 B`**（全量 JS `836,168 B` / CSS `81,723 B`）、`woff2=0`、R4 `5,001,307 / 6,000,000 B`、`07-admin.css` 零 `#hex`/零 `!important` |
| **Track 1：安全、UV口径、时区实测与审计** | P0 必做 | `已完成` | [SiteAnalyticsService.java](../../backend/src/main/java/com/heluo/museum/analytics/SiteAnalyticsService.java)、[AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java)、[JwtService.java](../../backend/src/main/java/com/heluo/museum/auth/JwtService.java)、[JwtAuthenticationFilter.java](../../backend/src/main/java/com/heluo/museum/auth/JwtAuthenticationFilter.java)、[AuthController.java](../../backend/src/main/java/com/heluo/museum/auth/AuthController.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)、[SlidingWindowLimiter.java](../../backend/src/main/java/com/heluo/museum/common/web/SlidingWindowLimiter.java)、[RateLimitExceededException.java](../../backend/src/main/java/com/heluo/museum/common/error/RateLimitExceededException.java)、[GlobalExceptionHandler.java](../../backend/src/main/java/com/heluo/museum/common/error/GlobalExceptionHandler.java)、[NotificationService.java](../../backend/src/main/java/com/heluo/museum/common/notification/NotificationService.java)、[AdminContentController.java](../../backend/src/main/java/com/heluo/museum/content/AdminContentController.java)、[AdminExhibitController.java](../../backend/src/main/java/com/heluo/museum/content/AdminExhibitController.java)、[AdminStoreController.java](../../backend/src/main/java/com/heluo/museum/store/AdminStoreController.java)、[OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)、[OrderExpiryJob.java](../../backend/src/main/java/com/heluo/museum/store/OrderExpiryJob.java)、[AppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentController.java)、[AdminAppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentController.java)、[SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)、[application.yml](../../backend/src/main/resources/application.yml)、[.github/workflows/ci.yml](../../.github/workflows/ci.yml)、[deploy/compose.yaml](../../deploy/compose.yaml)、[nginx-security-headers.conf](../../frontend/nginx-security-headers.conf)、[nginx.conf](../../frontend/nginx.conf)、[Dockerfile](../../frontend/Dockerfile)、[theme-preload.js](../../frontend/boot/theme-preload.js)、[index.html](../../frontend/index.html)、[vite.config.ts](../../frontend/vite.config.ts)、[visitTracker.ts](../../frontend/src/lib/visitTracker.ts)、[AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)、[AreaTrendChart.vue](../../frontend/src/components/admin/charts/AreaTrendChart.vue)、[RankedBarChart.vue](../../frontend/src/components/admin/charts/RankedBarChart.vue)、测试与 E2E 修复（`Track1HardeningTests.java`、`visitTracker.spec.ts`、`bilingual-search.e2e.ts`、`business.e2e.ts`、`mobile-remediation.e2e.ts` 等） | 真实 MySQL 8 时区实测：`MYSQL_GLOBAL_UTC + Asia/Shanghai` 复现 `+28,800s`（`diff_vs_db_now_sec=30,599`）漂移，对齐 `+08:00` 与 `Clock` 参数化比较归零并修复 `topContent` `ONLY_FULL_GROUP_BY`；严格 CSP 将首屏启动脚本外链为带指纹 `boot-theme-*.js`，Playwright 实测 3D/点云/斜射光/Canvas 导出与看板 1440 双主题/`390×844` **`CSP_VIOLATIONS: []`、`CONSOLE_ERRORS: []`**。门禁：后端 `124/124`、前端 `typecheck` 0 错、`vitest` **`87/87（466/466）`**、`vite build` 首屏 JS **`77,774 / 81,638 B`**、CSS `15,348 / 80,000 B`、`07-admin.css` 零 `#hex`/零 `!important`、`compose config` 0 错、隔离 MySQL Playwright E2E **57/57 通过**（2 条未开外部 AI 洛笙测试按条件跳过） |
| **Track 2：性能治理、排班预警与表清理** | P0/P1 必做 | `已完成` | [V33__persist_appointment_verification_code.sql](../../backend/src/main/resources/db/migration/V33__persist_appointment_verification_code.sql)、[AppointmentVerification.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentVerification.java)、[AppointmentVerificationBackfill.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentVerificationBackfill.java)、[AppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentController.java)、[AdminAppointmentController.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentController.java)、[JwtAuthenticationFilter.java](../../backend/src/main/java/com/heluo/museum/auth/JwtAuthenticationFilter.java)、[OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)、[OrderExpiryJob.java](../../backend/src/main/java/com/heluo/museum/store/OrderExpiryJob.java)、[MuseumHousekeepingScheduler.java](../../backend/src/main/java/com/heluo/museum/common/schedule/MuseumHousekeepingScheduler.java)、[AdminDashboardController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminDashboardController.java)、[application.yml](../../backend/src/main/resources/application.yml)、[adminDemoAnalytics.ts](../../frontend/src/lib/adminDemoAnalytics.ts)、[AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)、[AvailabilityTests.java](../../backend/src/test/java/com/heluo/museum/common/web/AvailabilityTests.java)、[Track2PerformanceAndHousekeepingTests.java](../../backend/src/test/java/com/heluo/museum/Track2PerformanceAndHousekeepingTests.java)、[AdminDashboardView.spec.ts](../../frontend/src/views/AdminDashboardView.spec.ts) | `V33` `appointments.verification_code` + 唯一索引与幂等启动回填（解耦密钥轮换）；`OrderController.list` 批量拉取明细降至 3 SQL，认证单 SQL `LEFT JOIN`；并发测试暴露 `JOIN...FOR UPDATE` 死锁后改为显式单行 `products where id=? for update` 按 `product_id ASC` 加锁（并发降到 5ms 无死锁），`OrderExpiryJob` 每次 `LIMIT 100` 事务分批取消 + `EXPIRE` 审计；`rolling-slots-enabled=false` 严守不自动放号，看板增 `lowFutureSlotDaysCount` 预警与 `MuseumHousekeepingScheduler` 分批清理并永久保留汇总。门禁：后端 `128/128`、前端 `vitest` **`87/87（467/467）`**、首屏 JS **`77,752 / 81,638 B`**、CSS `15,348 / 80,000 B`、真实 MySQL 8.4 执行 V33 与 E2E **57/57 通过**（2 skip） |
| **Track 3：微导览聚焦、上传、RBAC 与 E2E** | P1 必做 | `已完成` | [ADR-013](../decisions/ADR-013-media-upload-and-persistent-storage.md)、[ADR-014](../decisions/ADR-014-fine-grained-staff-rbac.md)、[V34](../../backend/src/main/resources/db/migration/V34__add_staff_rbac_roles.sql)、[MediaStorageService.java](../../backend/src/main/java/com/heluo/museum/media/MediaStorageService.java)、[LocalMediaStorageService.java](../../backend/src/main/java/com/heluo/museum/media/LocalMediaStorageService.java)、[AdminMediaController.java](../../backend/src/main/java/com/heluo/museum/media/AdminMediaController.java)、[StaticResourceCacheConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/StaticResourceCacheConfiguration.java)、[SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)、[application.yml](../../backend/src/main/resources/application.yml)、[application-pocketbay.yml](../../backend/src/main/resources/application-pocketbay.yml)、[deploy/compose.yaml](../../deploy/compose.yaml)、[nginx.conf](../../frontend/nginx.conf)、[vite.config.ts](../../frontend/vite.config.ts)、[ThreeExhibitViewer.vue](../../frontend/src/components/ThreeExhibitViewer.vue)、[ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue)、[mediaUpload.ts](../../frontend/src/lib/mediaUpload.ts)、[AdminMediaUploader.vue](../../frontend/src/components/AdminMediaUploader.vue)、[adminRbac.ts](../../frontend/src/lib/adminRbac.ts)、[stores/auth.ts](../../frontend/src/stores/auth.ts)、[router/index.ts](../../frontend/src/router/index.ts)、[App.vue](../../frontend/src/App.vue)、[LoginView.vue](../../frontend/src/views/LoginView.vue)、[useAdminNavCounts.ts](../../frontend/src/composables/useAdminNavCounts.ts)、[AdminShell.vue](../../frontend/src/components/AdminShell.vue)、[AdminCommandPalette.vue](../../frontend/src/components/AdminCommandPalette.vue)、[AdminDashboardView.vue](../../frontend/src/views/AdminDashboardView.vue)、[AdminContentView.vue](../../frontend/src/views/AdminContentView.vue)、[AdminExhibitsView.vue](../../frontend/src/views/AdminExhibitsView.vue)、[AdminCategoriesView.vue](../../frontend/src/views/AdminCategoriesView.vue)、[AdminAppointmentsView.vue](../../frontend/src/views/AdminAppointmentsView.vue)、[AdminSlotsView.vue](../../frontend/src/views/AdminSlotsView.vue)、[AdminProductsView.vue](../../frontend/src/views/AdminProductsView.vue)、[AdminOrdersView.vue](../../frontend/src/views/AdminOrdersView.vue)、[AdminUsersView.vue](../../frontend/src/views/AdminUsersView.vue)、[admin-workspace-v2.e2e.ts](../../frontend/e2e/admin-workspace-v2.e2e.ts)、[business.e2e.ts](../../frontend/e2e/business.e2e.ts)、单测及集成测试（`MediaUploadTests.java`、`Track3RbacAndLockoutTests.java`、`ExhibitDetailView.spec.ts`、`AdminMediaUploader.spec.ts`、`adminRbac.spec.ts`） | **T3.1**：3D 微导览激活进入 `.is-tour-active` 聚焦态，自动柔隐 `Ø 200 mm`/`H 245 mm`、暗房声景邀请条与底部标尺并仅留当前热点；`.exhibit-dock` 抬高至 `64px/58px/56px` 使非导览态下尺寸标尺与 dock/声景尺间实测 `>= 16px` 安全间隙；已产出并在视觉核查 `artifacts/sitewide-quality/pointcloud-tour-focus-fixed.png`；**T3.2**：WebP/PNG/JPG `<=10MB`（SVG 禁传）与 GLB v2 `<=25MB` 魔数校验落盘至 `/uploads/**`（含 `nosniff` 与审计）；**T3.3**：`V34` 落地 `ADMIN`/`CURATOR`/`RECEPTIONIST`/`STORE_MANAGER` 四角色矩阵、多管理员生命周期与最后活跃 `ADMIN` `exists (...) for update` 防自锁；**T3.4**：`admin-workspace-v2.e2e.ts` 接入 CI 并修复跨月日历 `business.e2e.ts`。门禁：后端 `131/131`、前端 `typecheck` 0 错、`vitest` **89/89（472/472）**、`vite build` 首屏 JS **`78,497 / 81,638 B`**、CSS **`15,348 / 80,000 B`**（R4 `5,001,307 / 6,000,000 B`）、后台样式零 `#hex`/零 `!important`、`compose config` 0 错、`test:e2e:types` 0 错、真实 MySQL 8.4（V34）全量 Playwright E2E **60/60 通过**（2 skip） |
| **Track 4：去JPA/去重依赖/大文件拆分** | P2 可选 | `已完成` | [pom.xml](../../backend/pom.xml)、[application.yml](../../backend/src/main/resources/application.yml)、[application-pocketbay.yml](../../backend/src/main/resources/application-pocketbay.yml)、[application-test.yml](../../backend/src/test/resources/application-test.yml)、[CsvExportSupport.java](../../backend/src/main/java/com/heluo/museum/common/web/CsvExportSupport.java)、[AdminAppointmentService.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentService.java)、[AdminContentService.java](../../backend/src/main/java/com/heluo/museum/content/AdminContentService.java)、[AdminStoreService.java](../../backend/src/main/java/com/heluo/museum/store/AdminStoreService.java)、[OrderController.java](../../backend/src/main/java/com/heluo/museum/store/OrderController.java)（等 9 处 `@Transactional` 迁移）、[Track4JdbcAndServiceRefactorTests.java](../../backend/src/test/java/com/heluo/museum/Track4JdbcAndServiceRefactorTests.java)、[package.json](../../frontend/package.json)、[pnpm-lock.yaml](../../frontend/pnpm-lock.yaml)、[MuseumIcon.vue](../../frontend/src/components/MuseumIcon.vue)、[AdminSelect.vue](../../frontend/src/components/AdminSelect.vue)、[BottomSheet.vue](../../frontend/src/components/BottomSheet.vue)、[07-admin.css](../../frontend/src/styles/07-admin.css) → [styles/admin/*.css](../../frontend/src/styles/admin/tokens-and-shell.css)（6 模块）、[AppointmentView.vue](../../frontend/src/views/AppointmentView.vue)（+ `appointmentCalendar.ts` / `AppointmentVenueInfo.vue` / `AppointmentPassModal.vue` / `routes/appointment.css`）、[ExhibitDetailView.vue](../../frontend/src/views/ExhibitDetailView.vue)（+ `useExhibitTourAndAudio.ts` / `ExhibitMicroTourBar.vue` / `routes/exhibit-detail.css`）、[HomeView.vue](../../frontend/src/views/HomeView.vue)（+ `HomeCuratedChapters.vue` / `routes/home.css`）、[LuoshengSiteGuide.vue](../../frontend/src/components/LuoshengSiteGuide.vue)（+ `useLuoshengChat.ts` / `LuoshengMessageList.vue` / `routes/luosheng-guide.css`）、[AdminOperationsView.vue](../../frontend/src/views/AdminOperationsView.vue)（+ `useAdminOperationsLegacy.ts`）、同步更新对应 `.spec.ts` | **T4.1**：全库零 JPA 改用 `spring-boot-starter-jdbc` 与 `OrderController` `noRollbackFor = PaymentExpiredException.class`，JAR 由 `74,703,908 B` 降至 **`45,733,628 B`**（**-38.8%**），隔离 MySQL 8.4 冷启动实测 **`11.218 s`**；**T4.2**：彻底移除 `element-plus` / `@element-plus/icons-vue` / `motion-v`（非测试与 `package.json` 零残留），原生重写 `MuseumIcon` / `AdminSelect` / `BottomSheet`，全量 JS gzip 由 `842,290 B` 降至 **`757,341 B`**（**-10.1%**）、全量 CSS 由 `82,467 B` 降至 **`77,928 B`**；**T4.3**：`07-admin.css` 5,093→**7 行**（6 模块零 `#hex`/零 `!important`/零 `--el-`），`AppointmentView` 2,846→**870 行**、`ExhibitDetailView` 2,609→**899 行**、`HomeView` 1,973→**387 行**（独立生成 `HomeView-Dm90hMOF.css`）、`LuoshengSiteGuide` 1,926→**263 行**、`AdminOperationsView` 754→**390 行**（含后台 2.0 直达条）。终局门禁：后端 `136/136`、`compose config` `0` 错、前端 `typecheck`/`test:e2e:types` `0` 错、`vitest` **90/90（474/474）**、首屏 JS **`78,245 / 81,638 B`**、CSS **`15,483 / 80,000 B`**、`woff2=0`、R4 `5,001,307 / 6,000,000 B`，隔离 MySQL 8.4 全量 Playwright E2E **60/60 通过**（2 skip） |
| **Track 5：独立部署加固与公网/真机/盲测收口** | P0 外部 / P1 运维 | `T5.1 已完成；T5.2 外部/人工挂起` | [compose.yaml](../../deploy/compose.yaml)、[.env.example](../../deploy/.env.example)、[deploy/README.md](../../deploy/README.md)、[Caddyfile.example](../../deploy/Caddyfile.example)、[backend/pom.xml](../../backend/pom.xml)、[backend/Dockerfile](../../backend/Dockerfile)、[application.yml](../../backend/src/main/resources/application.yml)、[SecurityConfiguration.java](../../backend/src/main/java/com/heluo/museum/config/SecurityConfiguration.java)、[PocketBaySpaController.java](../../backend/src/main/java/com/heluo/museum/config/PocketBaySpaController.java)、[nginx.conf](../../frontend/nginx.conf)、[Track5ObservabilityAndSecurityTests.java](../../backend/src/test/java/com/heluo/museum/Track5ObservabilityAndSecurityTests.java)、[Track5OpenApiEnabledTests.java](../../backend/src/test/java/com/heluo/museum/Track5OpenApiEnabledTests.java) | **T5.1 代码/运维交付完成**：① `compose.yaml` 补齐 `restart: unless-stopped`、`mysql`/`backend`/`frontend`（`/healthz`）健康检查、`backend/Dockerfile` 创建 `/var/uploads` 归属 `museum` 并保障 `curl` 探活、CPU/内存限额、`TZ=Asia/Shanghai`、`MUSEUM_ANALYTICS_VISITOR_SALT` 与 `MUSEUM_OPENAPI_ENABLED=false`；② 新增 `deploy/Caddyfile.example`（独立域名 ACME TLS、HSTS/安全头、SSE 关缓冲 `/uploads/*` 缓存与屏蔽 `/actuator*`）；③ 接入 `micrometer-registry-prometheus`（仅容器内网无代理直连或 `ADMIN` 可抓，Nginx/Caddy 与 `SecurityConfiguration` 双层拦截外网/反代）及默认关闭的 `springdoc-openapi-starter-webmvc-ui:2.8.8`（排除 `PocketBaySpaController` 公开直通且即使开启仍受 `ADMIN` 保护）。终版全量门禁：后端 `134/134`（JAR `74,703,908 B`）、`compose config` `0` 错、后台 CSS 零 `#hex`/零 `!important`、前端 `typecheck` `0` 错、`vitest` **89/89（472/472）**、`test:e2e:types` `0` 错、`vite build` 首屏 JS **`78,497 / 81,638 B`**、CSS **`15,348 / 80,000 B`**（R4 `5,001,307 / 6,000,000 B`）、隔离 MySQL 8.4 全量 Playwright E2E **60/60 通过**（2 skip）。**T5.2 外部/人工签核项保持挂起**（见第 7 节） |
| **提交前审查修复（2 P1 + 1 P2）** | P1 / P2 发布前阻断 | `已验收（真实容器重建待 Docker 引擎环境）` | [CsvExportSupport.java](../../backend/src/main/java/com/heluo/museum/common/web/CsvExportSupport.java)、[AdminAppointmentService.java](../../backend/src/main/java/com/heluo/museum/appointment/AdminAppointmentService.java)、[AdminStoreService.java](../../backend/src/main/java/com/heluo/museum/store/AdminStoreService.java)、[AdminUserController.java](../../backend/src/main/java/com/heluo/museum/auth/AdminUserController.java)、[AdminExhibitController.java](../../backend/src/main/java/com/heluo/museum/content/AdminExhibitController.java)、[AdminOperationLogController.java](../../backend/src/main/java/com/heluo/museum/admin/AdminOperationLogController.java)、[V35__add_appointment_verification_code_conflict.sql](../../backend/src/main/resources/db/migration/V35__add_appointment_verification_code_conflict.sql)、[AppointmentVerificationBackfill.java](../../backend/src/main/java/com/heluo/museum/appointment/AppointmentVerificationBackfill.java)、[AdminAppointmentsView.vue](../../frontend/src/views/AdminAppointmentsView.vue)、[deploy/compose.yaml](../../deploy/compose.yaml)、[deploy/.env.example](../../deploy/.env.example)、[deploy/README.md](../../deploy/README.md)、[PreReleaseReviewFixesTests.java](../../backend/src/test/java/com/heluo/museum/PreReleaseReviewFixesTests.java)、[Track4JdbcAndServiceRefactorTests.java](../../backend/src/test/java/com/heluo/museum/Track4JdbcAndServiceRefactorTests.java)、[AdminSlotsAndAppointments.spec.ts](../../frontend/src/views/AdminSlotsAndAppointments.spec.ts)、[admin-workspace-v2.e2e.ts](../../frontend/e2e/admin-workspace-v2.e2e.ts) | **① LIKE 统一 `!` 转义**：[CsvExportSupport.escapeLike](../../backend/src/main/java/com/heluo/museum/common/web/CsvExportSupport.java) + `escape '!'` 消除预约与另外 4 处同款 `escape '\\'` 隐患（`backend/src` 检索 `escape '\\'` 归零）；**② 核验码碰撞防误核**：`V35` 新增 `verification_code_conflict` 列与索引，回填冲突时双标待处理并审计留痕，歧义按码 `lookup`/`check-in-by-code` 均返 `409` 引导按 `AP` 预约编号核对，前端确认核销按单据 ID 直核；**③ Compose 上传路径统一**：固定 `MUSEUM_UPLOAD_DIR: /var/uploads` 对齐 `museum-uploads:/var/uploads`。修复后最新门禁：后端 `139/139`（JAR `45,735,684 B`）、前端 `typecheck`/`test:e2e:types` 0 错、`vitest` **90/90（474/474）**、`vite build` 首屏 JS **`78,228 / 81,638 B`**、CSS **`15,483 / 80,000 B`**（全量 JS `757,372 B` / CSS `77,928 B`）、`compose config` 0 错、隔离真实 MySQL 8.4（`V35`）全量 Playwright E2E **60 passed, 2 skipped**（实测姓名/`%`/`_` 搜索）及真实 MySQL 双票同码碰撞防误核专项实测（碰撞拦截 `409`、`AP` 精确核销 `200` 仅核目标票）。注：本地 Docker Desktop daemon 未运行，容器重建持久读回仅通过服务同目录重启单测与配置校验覆盖，实机容器重建待运行环境签收 |
