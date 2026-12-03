import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

const apiGet = vi.hoisted(() => vi.fn())
const apiRequest = vi.hoisted(() => vi.fn())
const authState = vi.hoisted(() => ({
  token: 'staff-token',
  loggedIn: true,
  isAdmin: false,
  isStaff: true,
  user: { id: 9, username: 'staff', nickname: '职员', roles: ['CURATOR'] as string[] },
  initialize: vi.fn(async () => {}),
}))

vi.mock('../lib/api', () => ({ apiGet, apiRequest }))
vi.mock('../stores/auth', () => ({ useAuthStore: () => authState }))
vi.mock('../stores/theme', () => ({ useTheme: () => ({ isDark: { value: false }, toggle: vi.fn() }) }))
vi.mock('../composables/useAdminNavCounts', () => ({
  refreshAdminNavCounts: vi.fn(async () => {}),
  setAdminNavCounts: vi.fn(),
  useAdminNavCounts: () => ({
    counts: { pendingAppointments: 2, paidOrders: 1, lowStockProducts: 3, draftContents: 0, missingEnContents: 0 },
    refresh: vi.fn(async () => {}),
    updateFrom: vi.fn(),
  }),
}))

import AdminShell from '../components/AdminShell.vue'
import AdminCommandPalette from '../components/AdminCommandPalette.vue'
import AdminProductsView from '../views/AdminProductsView.vue'
import AdminUsersView from '../views/AdminUsersView.vue'
import { hasAdminAccess, isStaffAccount } from './adminRbac'

describe('adminRbac and staff workspace isolation', () => {
  beforeEach(() => {
    apiGet.mockReset()
    apiRequest.mockReset().mockResolvedValue({})
    authState.isAdmin = false
    authState.isStaff = true
    authState.user = { id: 9, username: 'staff', nickname: '职员', roles: ['CURATOR'] }
  })

  it('evaluates role permissions cleanly for all 4 roles and legacy isAdmin mocks', () => {
    expect(hasAdminAccess({ user: { roles: ['CURATOR'] } }, ['ADMIN', 'CURATOR'])).toBe(true)
    expect(hasAdminAccess({ user: { roles: ['CURATOR'] } }, ['ADMIN', 'STORE_MANAGER'])).toBe(false)
    expect(hasAdminAccess({ user: { roles: ['RECEPTIONIST'] } }, ['ADMIN', 'RECEPTIONIST'])).toBe(true)
    expect(hasAdminAccess({ user: { roles: ['USER'] } }, ['ADMIN', 'CURATOR'])).toBe(false)
    expect(isStaffAccount({ user: { roles: ['STORE_MANAGER'] } })).toBe(true)
    expect(isStaffAccount({ user: { roles: ['USER'] } })).toBe(false)
    expect(hasAdminAccess({ isAdmin: true, user: { roles: ['USER'] } }, ['ADMIN'])).toBe(true)
  })

  it('prunes AdminShell sidebar and AdminCommandPalette entries by staff role', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin', component: { template: '<div/>' } },
        { path: '/admin/appointments', component: { template: '<div/>' } },
        { path: '/admin/slots', component: { template: '<div/>' } },
        { path: '/admin/artifacts', component: { template: '<div/>' } },
        { path: '/admin/products', component: { template: '<div/>' } },
        { path: '/admin/users', component: { template: '<div/>' } },
      ],
    })
    await router.push('/admin/appointments')
    await router.isReady()

    authState.user = { id: 10, username: 'frontdesk', nickname: '前厅', roles: ['RECEPTIONIST'] }
    const shell = mount(AdminShell, {
      props: { title: '预约与核销', description: '前厅核销', section: 'appointments' },
      global: { plugins: [router] },
    })
    const navIds = shell.findAll('.admin-nav-item').map(el => el.attributes('data-testid'))
    expect(navIds).toEqual(['admin-nav-dashboard', 'admin-nav-appointments', 'admin-nav-slots'])

    const palette = mount(AdminCommandPalette, {
      props: { open: true },
      global: { plugins: [router] },
    })
    const cmdText = palette.text()
    expect(cmdText).toContain('预约与现场核销')
    expect(cmdText).not.toContain('文创商品')
    expect(cmdText).not.toContain('账号与权限')
    expect(cmdText).not.toContain('批量开放排班')

    shell.unmount()
    palette.unmount()
  })

  it('loads public categories and artifacts for STORE_MANAGER without hitting curator admin APIs', async () => {
    authState.user = { id: 11, username: 'store_mgr', nickname: '文创', roles: ['STORE_MANAGER'] }
    apiGet.mockImplementation(async (path: string) => {
      if (path.startsWith('/admin/products')) return { items: [], total: 0, totalPages: 1 }
      if (path === '/categories') return [{ code: 'BRONZE', name: '青铜器' }]
      if (path.startsWith('/artifacts')) return { items: [{ slug: 'ding', title: '青铜鼎' }] }
      throw new Error(`Unexpected path: ${path}`)
    })

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin/products', component: AdminProductsView },
        { path: '/login', component: { template: '<div/>' } },
      ],
    })
    await router.push('/admin/products')
    await router.isReady()

    const wrapper = mount(AdminProductsView, {
      global: {
        plugins: [router],
        stubs: { AdminShell: { template: '<div><slot name="header-actions"/><slot/></div>' } },
      },
    })
    await flushPromises()

    expect(apiGet).toHaveBeenCalledWith('/categories', 'staff-token', expect.any(Object))
    expect(apiGet).toHaveBeenCalledWith('/artifacts?page=1&size=100', 'staff-token', expect.any(Object))
    expect(apiGet).not.toHaveBeenCalledWith('/admin/categories', expect.anything(), expect.anything())
    wrapper.unmount()
  })

  it('allows ADMIN in AdminUsersView to assign roles and create staff accounts', async () => {
    authState.isAdmin = true
    authState.user = { id: 1, username: 'chief', nickname: '主管理员', roles: ['ADMIN'] }
    apiGet.mockResolvedValue({
      items: [
        { id: 1, username: 'chief', nickname: '主管理员', email: '', phone: '', status: 'ACTIVE', roles: ['ADMIN'], createdAt: '2026-11-28T08:00:00Z' },
        { id: 2, username: 'xiao_li', nickname: '小李', email: '', phone: '', status: 'ACTIVE', roles: ['USER'], createdAt: '2026-11-28T08:00:00Z' },
      ],
      total: 2,
      totalPages: 1,
    })

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/admin/users', component: AdminUsersView },
        { path: '/admin/logs', component: { template: '<div/>' } },
        { path: '/login', component: { template: '<div/>' } },
      ],
    })
    await router.push('/admin/users')
    await router.isReady()

    const wrapper = mount(AdminUsersView, {
      global: {
        plugins: [router],
        stubs: { AdminShell: { template: '<div><slot name="header-actions"/><slot/></div>' } },
      },
    })
    await flushPromises()

    // Self row has role button but NOT disable button
    const articles = wrapper.findAll('[data-testid="users-table"] article')
    expect(articles[0].text()).not.toContain('禁用')
    expect(articles[1].text()).toContain('禁用')

    await wrapper.get('[data-testid="user-roles-btn-xiao_li"]').trigger('click')
    await wrapper.get('[data-testid="edit-role-CURATOR"]').trigger('change')
    await wrapper.get('[data-testid="save-roles-btn"]').trigger('click')
    await flushPromises()

    expect(apiRequest).toHaveBeenCalledWith(
      '/admin/users/2/roles',
      'PATCH',
      { roles: ['USER', 'CURATOR'] },
      'staff-token',
    )
    wrapper.unmount()
  })
})
