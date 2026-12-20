# 全站默认深色启动与 PocketBay #329 覆盖更新计划

## 1. 目标

1. 将全站（前台 + 管理后台）首次访问的默认主题由浅色（`light`）调整为深色（「冷夜玄青 / 曜石黑」`dark`），保留用户手动切换浅色/深色并经 `localStorage['heluo.theme']` 持久化的能力，并保持首屏零白屏闪烁。
2. 按用户明确指令，将当前本地工作树（包含默认深色启动修改及既有未提交的青铜鼎 `v6.0` 与视听升级产物）按 PocketBay Agent 部署协议（v2.2）覆盖更新部署至已有应用 `#329`（`heluo`），不新建项目、不提交或推送 Git。

## 2. 关联需求

- 前台浏览、3D 展厅与双主题体验：`F-01`、`F-02`、`F-05`、`F-06`、`F-07`
- 性能、构建门禁、部署与可访问性：`N-01`、`N-02`、`N-03`、`N-05`、`N-06`

## 3. 影响范围

- **前端运行时入口**：
  - `frontend/boot/theme-preload.js`：未存储偏好时默认回退 `'dark'`（`=== 'light' ? 'light' : 'dark'`），首帧同步 `data-theme="dark"`、`colorScheme="dark"`、`theme-color="#0c1015"` 及移动端深色首页封面预加载。
  - `frontend/index.html`：`<html>` 补齐 `data-theme="dark"`，初始 `<meta name="theme-color">` 改为 `#0c1015`。
  - `frontend/src/stores/theme.ts`：初始状态改为 `storedTheme === 'light' ? 'light' : 'dark'`。
  - `frontend/src/components/ThreeExhibitViewer.vue`：默认场景雾色与主题解析对齐默认 `'dark'`（`dataset.theme === 'light' ? 'light' : 'dark'`）。
- **前端单元测试**：
  - `frontend/src/stores/theme.spec.ts`
  - `frontend/src/assets/StyleTokenIntegrity.spec.ts`
  - `frontend/src/test/HomeView.spec.ts`
  - `frontend/src/components/ThreeExhibitViewer.spec.ts`
- **线上部署**：
  - 按根 `Dockerfile` + `docker-entrypoint.sh` + `frontend/` + `backend/` + `content/luosheng/` + 配对页批准的 `pocketbay.properties` 打包（排除依赖、缓存、构建产物、文档、设计源文件、本地数据库与未批准密钥），覆盖更新 PocketBay `#329 / heluo`。

## 4. 实施步骤

1. 修改上述 4 个前端运行时文件与 4 个对应单测文件。
2. 在 `frontend/` 执行 `corepack pnpm typecheck`、`corepack pnpm test`、`corepack pnpm test:e2e:types`、`corepack pnpm build`（含首屏包体、配乐、视听三大预算门禁）。
3. 核查本地工作树打包清单与压缩包体积、SHA-256 及禁用条目数（0 禁用项）。
4. 按 PocketBay Agent 部署协议（v2.2）创建配对会话并引导用户在配对页确认覆盖 `#329 / heluo` 及批准 `pocketbay.properties`。
5. 按协议核对源码基线、上传发布包并轮询部署状态至 `next_action=done` 且对应部署与项目均为 `running`。
6. 在真实公网地址核验 `/api/v1/health`、`/api/v1/ready`、默认无缓存访问进入深色模式（`data-theme="dark"`）及手动切换浅色/刷新记忆。
7. 同步更新本计划验证结果、`PROJECT_STATUS.md` 与 `docs/01-requirements-traceability.md`，并审查 `git status` / `git diff`。

## 5. 验收标准

- 前端 `vue-tsc`、`vitest` 全部通过，`corepack pnpm build` 及三大资产预算门禁全部通过。
- 首次无缓存访问页面（含前台与后台），`html[data-theme="dark"]` 与 `meta[name="theme-color" content="#0c1015"]` 生效，无浅色闪烁；手动切浅色后写入 `heluo.theme="light"`，刷新后保持浅色。
- PocketBay `#329 / heluo` 新部署成功切换活动版本（`project_status=running`、`deployment.status=running`、`next_action=done`、`is_failed!=true`）。
- 线上公开入口健康检查返回 HTTP 200 与 `UP`，浏览器无缓存实测默认深色启动与切浅色功能正常。

## 6. 风险

- 本机已有未提交的青铜鼎 `v6.0` 与相关资产，打包将直接包含当前工作树所需的生产文件，不执行 Git 提交、推送、重置或删除。
- `pocketbay.properties` 含运行时演示配置，只报路径、大小与 SHA-256，严禁在对话、日志或文档中泄露内容。
- 已存 `heluo.theme="light"` 的历史浏览器访问会继续尊重本地偏好，属预期行为。
- 线上覆盖部署会随当前工作树一同应用 `V36` 迁移与 `v6.0` 青铜鼎模型，需确认线上 H2 迁移顺利启动及 `/api/v1/ready` 为 `UP`。

## 7. 验证结果

### 本地代码与构建验证
- `corepack pnpm typecheck`（`vue-tsc -b`）：**0 错**。
- `corepack pnpm test:e2e:types`（`tsc -p e2e/tsconfig.json`）：**0 错**。
- `corepack pnpm exec vitest run --maxWorkers=2`：**104/104 测试文件，533/533 用例全部通过**（含新增的默认深色启动断言与 `ThreeExhibitViewer` 默认深色雾效用例）。
- `corepack pnpm build` + 三大预算门禁全绿：
  - 首屏 JS **`80,625 / 81,638 B`**（`assets/boot-theme-b929d20d.js` + `assets/index-Cr3DTE4r.js`）
  - 首屏 CSS **`16,159 / 80,000 B`**（`assets/index-CM6sx332.css`）
  - 展示子集 WOFF2 **`114,304 / 120,000 B`**
  - R5 宽声场配乐 **`4,984,489 / 6,000,000 B`**
  - 视听资产 7 大类预算全部通过。

### PocketBay #329（`heluo`）覆盖部署结果
- 发布包：`846` 文件、`42,264,035 B`，SHA-256 `33f705d7fd2706ec30383a9df5c4d80d8ae72563201ca25a34bbc1a2d3ec7eb5`，禁用条目 `0`；仅携带配对页批准的唯一运行时配置 `pocketbay.properties`（`228 B`，SHA-256 `87635ce63b1ec33373d6695009294c5c49158d38c6fdc2ce129ff021472100ee`，内容零泄露）。
- 线上发布：`project_slug=heluo`（控制台 `https://pocketbay.com/dashboard/projects/329`），`deployment_id=20240`，`release_id=18203`，`active_release_id=18203`（`active_release_unchanged=false`，替换旧基线 `18521`）；`project_status=running`、`deployment.status=running`、`next_action=done`、`is_failed=false`。
- 启动迁移日志：H2 `/data/museum` 自动由 `v35` 平滑升级至 `V36__upgrade_heluo_bronze_ding_to_v6_0.sql`（耗时 `6ms`），Spring Boot 8.095s 启动就绪。

### 线上健康检查与真实浏览器验收
- 外层入口 `https://heluo.pocketbay.app` 与内层应用 `https://heluo--e.pocketbay.app`：
  - `/api/v1/health` 与 `/api/v1/ready` 均返回 **HTTP 200**、`data.status=UP`。
  - `/api/v1/exhibits/heluo-bronze-ding-3d` 返回最新 `v6.0` 模型：`/media/models/heluo-bronze-ding-v6.0.glb`（`4,128,416 B`）与 `/media/models/heluo-bronze-ding-v6.0-mobile.glb`（`1,407,184 B`）。
  - 线上根 HTML 精确匹配本次构建：`data-theme="dark"`、`meta[name="theme-color" content="#0c1015"]`、`/assets/boot-theme-b929d20d.js`、`/assets/index-Cr3DTE4r.js`。
- 真浏览器验证（`https://heluo.pocketbay.app/` 内嵌 `https://heluo--e.pocketbay.app/`）：
  - 首次冷启动即处于深色模式（`html[data-theme="dark"]`、`#0c1015`，实拍视觉复核通过）；
  - 点击顶栏切换键切至浅色模式并刷新页面，稳定持久化为 `light` / `#f9f6f0`；
  - 切回深色模式并刷新页面，稳定保持 `dark` / `#0c1015`；应用内控制台错误与请求错误均为 `0`。
- 未验证项保留：线上管理后台登录后深色巡检、移动端实体真机在线复测、线上预约写入/公网 M01/M03/M04/M08 宿主项保持挂起不虚标关闭；未执行 `git commit` / `git push`。

