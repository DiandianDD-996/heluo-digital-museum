export type AdminRoleCode = 'ADMIN' | 'CURATOR' | 'RECEPTIONIST' | 'STORE_MANAGER'
export type StaffOrUserRoleCode = AdminRoleCode | 'USER'

export const ALL_ADMIN_ROLES: readonly AdminRoleCode[] = [
  'ADMIN',
  'CURATOR',
  'RECEPTIONIST',
  'STORE_MANAGER',
]

export const ASSIGNABLE_ROLE_OPTIONS: ReadonlyArray<{
  code: StaffOrUserRoleCode
  label: string
  hint: string
}> = [
  { code: 'USER', label: '普通观众 (USER)', hint: '公开浏览、预约参观与文创下单' },
  { code: 'CURATOR', label: '策展编辑 (CURATOR)', hint: '馆藏文物、文化专题、3D 展项与分类（看板只读）' },
  { code: 'RECEPTIONIST', label: '前厅核销员 (RECEPTIONIST)', hint: '预约审核、前厅扫码核销与只读排班查看' },
  { code: 'STORE_MANAGER', label: '文创运营 (STORE_MANAGER)', hint: '文创商品、库存调配与商城订单履约（看板只读）' },
  { code: 'ADMIN', label: '全权管理员 (ADMIN)', hint: '全部馆务模块、员工岗位分配与系统治理' },
]

export interface RbacAuthLike {
  isAdmin?: boolean
  user?: { roles?: readonly string[] } | null
}

/**
 * Checks whether the current account holds ADMIN or any of the allowed staff roles.
 * Also preserves compatibility with unit-test mocks that toggle `auth.isAdmin` without rewriting `user.roles`.
 */
export function hasAdminAccess(auth: RbacAuthLike | null | undefined, allowedRoles: readonly string[] = ALL_ADMIN_ROLES): boolean {
  if (!auth) return false
  if (auth.isAdmin) return true
  const roles = auth.user?.roles ?? []
  return roles.includes('ADMIN') || roles.some(role => allowedRoles.includes(role))
}

export function isStaffAccount(auth: RbacAuthLike | null | undefined): boolean {
  return hasAdminAccess(auth, ALL_ADMIN_ROLES)
}

export function roleDisplayLabel(code: string): string {
  const found = ASSIGNABLE_ROLE_OPTIONS.find(option => option.code === code)
  return found ? found.label : code
}
