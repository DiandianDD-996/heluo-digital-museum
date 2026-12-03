# 修复 GitHub Actions CI 失败（后端测试权限与 3 类 E2E 回归）

- 日期：2026-12-03
- 分支：`codex/fix-ci-failures`（基于 `origin/main` / `f3a3b57`）
- 关联运行：GitHub Actions CI Run `#47121042885`
- 关联需求：项目 CI 质量门禁、后台媒体上传（ADR-013）、双语搜索与详情页展示、移动端无障碍 200% 字号适配、3D 微导览空间标尺交互（T3.1）

## 1. 目标

一次性根治 `main` 分支 CI 失败的 4 个问题，恢复 `frontend`、`backend`、`business-mysql`、`compose-config` 全量绿灯：

1. **后端 13 个测试 Error（Linux CI 无 `/data` 写权限）**：
   - `PocketBayGuideMetaInjectionTests`、`StaticResourceCacheConfigurationTests`、`SiteIndexTests` 激活 `test,pocketbay` profile 时继承了 `application-pocketbay.yml` 的 `/data/uploads`，在 Linux 非 root Runner 上 `LocalMediaStorageService` 建目录抛 `AccessDeniedException: /data`。
2. **E2E 9 个用例失败（详情页 `h1` 拆分括号版本标签）**：
   - 提交 `744318a` 在 `ContentDetailView.vue` 将标题末尾括号后缀拆为独立 `.detail-edition-tag`，但 `bilingual-search.e2e.ts`（8 组）与 `mobile-remediation.e2e.ts:145`（1 组）仍按完整标题精确匹配 `h1`。
3. **E2E 1 个用例失败（200% 根字号下英文品牌被截断）**：
   - 提交 `744318a` 引入 `Heluo Display Subset`（含 ASCII 字符）且未限定 `unicode-range`，较宽的拉丁字形导致 `320px` 宽 + `32px` 根字号下页头英文简称 `Heluo` 被截断为 `He…`。
4. **E2E 1 个用例超时（`T3.1` 点击 `spatial-guide-toggle` 超时 15s）**：
   - `ThreeExhibitViewer.vue` 的 `updateSpatialProjection()` 在每一帧 `animate()` 无条件执行多次 `getBoundingClientRect()` 并向 `stageSize` / `projectedPins` / `projectedDims` 写入新对象引用，导致开启空间标尺后在 SwiftShader 软件 WebGL 下触发持续同步重排与 Vue 整树更新，阻塞 Playwright 点击回执超时。

## 2. 影响范围

- `backend/src/test/java/com/heluo/museum/config/PocketBayGuideMetaInjectionTests.java`
- `backend/src/test/java/com/heluo/museum/config/StaticResourceCacheConfigurationTests.java`
- `backend/src/test/java/com/heluo/museum/content/SiteIndexTests.java`
- `frontend/src/styles/01-tokens.css`
- `frontend/src/components/ThreeExhibitViewer.vue`
- `frontend/e2e/bilingual-search.e2e.ts`
- `frontend/e2e/mobile-remediation.e2e.ts`
- `PROJECT_STATUS.md`

## 3. 实施步骤

1. **后端 PocketBay Profile 测试隔离上传目录**：在 3 个 `spring.profiles.active=test,pocketbay` 测试类的 `@SpringBootTest(properties = ...)` 中显式设置 `museum.media.upload-dir=${java.io.tmpdir}/heluo-test-uploads-...`，不影响生产 `application-pocketbay.yml` 持久化路径。
2. **中文字体子集限定 `unicode-range`**：在 `frontend/src/styles/01-tokens.css` 为 `Heluo Display Subset` 声明仅匹配中文汉字及中文排印标点的 `unicode-range`，保持中文标题人文衬线体渲染，同时让英文品牌与西文标题回退原衬线字体，消除 320px + 200% 根字号截断。
3. **消除 3D 空间标尺每帧重排与响应式风暴**：在 `frontend/src/components/ThreeExhibitViewer.vue` 为 `updateSpatialProjection` 引入布局缓存（仅在尺寸变化或模式切换时读取 `getBoundingClientRect`）与相机/状态投影指纹比对（无变化时跳过 Vue `ref` 写入）。
4. **更新详情页标题拆签 E2E 断言**：在 `frontend/e2e/bilingual-search.e2e.ts` 与 `frontend/e2e/mobile-remediation.e2e.ts` 中同步校验拆离后的主标题 `h1` 与 `.detail-edition-tag` 版本标签。

## 4. 验收标准

- 后端 `mvn -B test` 全量通过（含 3 个 `test,pocketbay` 测试类，零对 `/data` 的写依赖）。
- 前端 `pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm test:e2e:types` 全绿，WOFF2 与首屏预算通过。
- Playwright E2E 中原失败的 11 个用例（`admin-workspace-v2.e2e.ts` `T3.1`、`bilingual-search.e2e.ts` 全部 8 组、`mobile-remediation.e2e.ts` 历史上下文与 200% 根字号）全部通过，且无回归。

## 5. 风险与回滚

- `unicode-range` 需完整覆盖 `heluo-display-semibold-subset.woff2` 内的全部 121 个非 ASCII 码点（已用 `fontTools` 核验为 `U+00B7`、`U+2014`、`U+2026`、`U+3001-300D`、`U+4E00-9FFF`、`U+FF01-FF1F`），不会漏掉任何中文或标点。
- `updateSpatialProjection` 缓存须在 `resize`、`showSpatialGuide`、`tourFocusMode`、`activePart` 变化时立即失效，避免窗口缩放或进入微导览后标尺坐标滞后。
- 所有改动均在独立修复分支 `codex/fix-ci-failures` 进行，未涉及数据库表结构变更，可随时单提交回滚。

## 6. 验证结果

- 后端单元测试：`mvn -B -f backend/pom.xml test` — **Tests run: 139, Failures: 0, Errors: 0, Skipped: 0**（含 3 个 `test,pocketbay` profile 测试类，均不再访问 `/data/uploads`）。
- 前端类型/单测/构建/门禁：`pnpm --dir frontend typecheck`、`pnpm --dir frontend test`（全绿）、`pnpm --dir frontend build`（首屏 JS `78,235 / 81,638 B`、CSS `15,736 / 80,000 B`、WOFF2 `58,304 / 120,000 B`、R4 配乐 `5,001,307 / 6,000,000 B`）、`pnpm --dir frontend exec tsc -p e2e/tsconfig.json` — **全部通过**。
- Playwright 定向 E2E 复验（本地隔离后端 `pocketbay` H2 + `vite preview`，覆盖 CI Run `#47121042885` 原先失败的全部 11 个用例）：**11 passed (25.9s)**（`T3.1` 5.2s、双语搜索与详情 8 组、站内地址上下文往返、200% 根字号英文品牌均通过）。
- 未在本机实测项：GitHub Actions Ubuntu Runner 实机运行（含 MySQL 8.0 service 容器与 Linux 无头 SwiftShader 渲染）将在分支推送后由 CI 自动复验。
