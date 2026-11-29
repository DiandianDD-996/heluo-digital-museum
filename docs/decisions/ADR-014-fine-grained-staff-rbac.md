# ADR-014：四角色岗位级 RBAC 与多管理员防自锁治理

- 状态：采纳（2026-11-28）
- 范围：数据库 Flyway `V34`、Spring Security 细粒度路由矩阵、`AdminUserController` 防自锁/会话吊销与前端工作台权限裁剪。

## 决策

1. **角色定义与向下兼容（Flyway V34）**：
   - 保留 `USER`（公开观众）与 `ADMIN`（全权馆务管理员）100% 向下兼容；
   - `V34` 新增三类业务岗位角色：`CURATOR`（策展编辑）、`RECEPTIONIST`（前厅核销员）、`STORE_MANAGER`（文创运营）；
   - 公开自助注册（`/api/v1/auth/register`）仍始终硬编码授以 `USER` 角色，忽略一切客户端自报角色字段；仅 `ADMIN` 可通过后台建号或变更员工岗位角色。
2. **后端唯一可信权限边界（`SecurityConfiguration`）**：
   - `ADMIN`：放行全部 `/api/v1/admin/**` 及员工/角色/AI/审计日志管理；
   - `CURATOR`：`GET /dashboard/{summary,analytics}`（**只读，禁止 demo seed/clear**）、`categories/**`、`artifacts/**`、`articles/**`、`exhibits/**` 及 `POST /media/upload`；对其余预约/时段/商品/订单/用户/AI/日志均返回 `403`；
   - `RECEPTIONIST`：`GET /dashboard/summary`（不含 `/analytics`）、`GET /appointment-slots{,/calendar}`（**时段只读，写操作返回 403**）及 `/appointments/**`（查询/快核/核销/确认/取消/导出）；对其余内容/商城/用户/AI/日志均返回 `403`；
   - `STORE_MANAGER`：`GET /dashboard/{summary,analytics}`（只读）、`products/**`、`orders/**` 及 `POST /media/upload`；对 `AdminProductsView` 中的关联文物溯源与分类筛选改读公开只读接口（`/api/v1/categories` 与 `/api/v1/artifacts`），确保直接访问 `/api/v1/admin/artifacts` 仍严格返回 `403`。
3. **多管理员防自锁与会话即时生效（`AdminUserController`）**：
   - 开放对非最后 1 个活跃管理员与其他员工账号的禁用/恢复及 `PATCH /api/v1/admin/users/{id}/roles`；
   - 硬约束防自锁：① 管理员**禁止自我禁用**与**禁止移除自身的 `ADMIN` 角色**（HTTP `409 Conflict`）；② 系统处于 `ACTIVE` 状态且具有 `ADMIN` 角色的账号仅剩最后 1 名时，**禁止对其禁用或降权移除 `ADMIN`**（HTTP `409 Conflict`）；
   - 禁用账号或变更其他用户的角色集合后，同一事务内立即吊销该用户在 `auth_sessions` 中全部活跃会话（`revoked_at = now`），既有 JWT 在下一次请求立刻失效返回 `401`。
4. **前端工作台按岗位体验裁剪**：
   - 前端路由守卫（`meta.roles`）、`AdminShell` 侧边栏分组、`AdminCommandPalette` 指令列表与后台各专页入口统一由 `adminRbac` 工具裁剪；前端守卫仅作体验隔离，安全裁决完全由后端鉴权层承担。

## 影响与边界

- 需注意测试与存量单页应用切换账号后刷新 NavCounts 缓存；变更目标用户角色后其原浏览器标签页会在下次请求被自动踢回登录态并清退。
