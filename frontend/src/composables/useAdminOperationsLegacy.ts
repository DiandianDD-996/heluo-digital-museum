import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Ref } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import { apiGet, apiRequest, type ContentPage } from '../lib/api'
import { ALL_ADMIN_ROLES, hasAdminAccess, type AdminRoleCode } from '../lib/adminRbac'
import { useUnsavedChanges } from './useUnsavedChanges'

export type LegacyAdminTab = 'users' | 'slots' | 'appointments' | 'products' | 'orders' | 'exhibits' | 'logs'
export type GuideRuntimeMode = 'NORMAL' | 'DETERMINISTIC' | 'PAUSED'

export interface LegacyUser {
  id: number
  username: string
  nickname: string
  email: string
  status: string
  roles: string[]
}

export interface LegacyAppointment {
  id: number
  appointmentNo?: string
  verificationCode?: string
  status: string
  contactName: string
  contactPhone: string
  visitDate: string
  startTime: string
  endTime: string
  visitorCount: number
}

export interface LegacyProduct {
  id: number
  name: string
  sku: string
  slug: string
  summary: string
  description: string
  price: string
  stockQuantity: number
  lockedStock: number
  coverImageUrl: string
  status: string
  deleted: boolean
}

export interface LegacyOrder {
  id: number
  orderNo: string
  status: string
  payableAmount: string
  notificationEmail: string
  createdAt: string
}

export interface LegacyExhibit {
  id: number
  title: string
  slug: string
  artifactTitle: string
  status: string
  deleted: boolean
  artifactPublished: boolean
  displayNo: string
  sourceCredit: string
  sourceUrl: string
  licenseLabel: string
  collectionLocation: string
}

export interface LegacySlot {
  id: number
  visitDate: string
  startTime: string
  endTime: string
  capacity: number
  reservedPeople: number
  status: string
}

export interface LegacyArtifact {
  id: number
  title: string
  status: string
  deleted: boolean
}

export interface LegacyOperationLog {
  id: number
  actorUsername: string
  module: string
  action: string
  targetType: string
  targetId: string
  createdAt: string
}

export interface LegacyDashboardSummary {
  userCount: number
  appointmentCount: number
  orderCount: number
  salesAmount: string
  pendingAppointmentCount?: number
  checkedInTodayCount?: number
  lowStockProducts?: Array<{ id: number; sku: string; slug: string; name: string; stockQuantity: number; availableStock: number }>
  upcoming7dSlots?: Array<{ visitDate: string; capacity: number; reservedPeople: number }>
  orderStatusCounts?: Record<string, number>
}

export interface LegacyGuideOverview {
  enabled: boolean
  modelEnabled: boolean
  usedToday: number
  dailyLimit: number
  inFlight: number
  degradationCount: number
  redlineBlockCount: number
  runtimeMode: GuideRuntimeMode
  paused: boolean
  filePaused: boolean
}

const STANDALONE_META: Record<LegacyAdminTab, { title: string; description: string }> = {
  users: { title: '观众账号', description: '查询观众注册账号、调整状态或发送密码重置邮件。' },
  slots: { title: '排班与时段', description: '管理未来开放日期、入馆时段场次与承载容量。' },
  appointments: { title: '预约与核销', description: '审核观众预约、处理取消，并在现场凭 10 位核验码完成入馆核销。' },
  products: { title: '文创商品', description: '维护文创库存、定价、上下架状态与商品档案。' },
  orders: { title: '商城订单', description: '核对商城交易状态、通知邮箱，并完成已支付订单履约。' },
  exhibits: { title: '3D 数字展项', description: '管理 3D 模型与 WebGL 光学展项的关联文物、溯源及公开状态。' },
  logs: { title: '审计日志', description: '追溯管理员在内容、预约、商城与 AI 治理模块的关键操作轨迹。' },
}

export const LEGACY_OPERATION_TABS: Array<{ value: LegacyAdminTab; label: string }> = [
  { value: 'users', label: '用户' },
  { value: 'slots', label: '预约时段' },
  { value: 'appointments', label: '预约' },
  { value: 'products', label: '商品' },
  { value: 'orders', label: '订单' },
  { value: 'exhibits', label: '3D 展项' },
  { value: 'logs', label: '操作日志' },
]

const ADMIN_V2_WORKSPACES: ReadonlyArray<{ to: string; label: string; roles: readonly AdminRoleCode[] }> = [
  { to: '/admin', label: '运营看板', roles: ALL_ADMIN_ROLES },
  { to: '/admin/artifacts', label: '内容与馆藏', roles: ['ADMIN', 'CURATOR'] },
  { to: '/admin/exhibits', label: '3D 展项', roles: ['ADMIN', 'CURATOR'] },
  { to: '/admin/slots', label: '排班日历', roles: ['ADMIN', 'RECEPTIONIST'] },
  { to: '/admin/appointments', label: '预约核销', roles: ['ADMIN', 'RECEPTIONIST'] },
  { to: '/admin/products', label: '文创商品', roles: ['ADMIN', 'STORE_MANAGER'] },
  { to: '/admin/orders', label: '商城订单', roles: ['ADMIN', 'STORE_MANAGER'] },
  { to: '/admin/users', label: '账号与权限', roles: ['ADMIN'] },
]

export function useAdminOperationsLegacy(options: {
  lockedTab: Ref<LegacyAdminTab | undefined>
  auth: {
    isAdmin: boolean
    token: string
    user?: { roles?: readonly string[] } | null
    initialize: () => Promise<void>
  }
  route: RouteLocationNormalizedLoaded
  router: Router
  createFormElement: Ref<HTMLFormElement | null>
  editFormElement: Ref<HTMLFormElement | HTMLFormElement[] | null>
}) {
  const { lockedTab, auth, route, router, createFormElement, editFormElement } = options

  const tab = ref<LegacyAdminTab>(lockedTab.value ?? 'users')
  const isStandalone = computed(() => Boolean(lockedTab.value))
  const shellTitle = computed(() => isStandalone.value ? STANDALONE_META[tab.value].title : '运营管理')
  const shellDescription = computed(() => isStandalone.value
    ? STANDALONE_META[tab.value].description
    : '管理用户、预约、商品、订单、数字展项与操作记录。')

  const workspaceShortcuts = computed(() =>
    ADMIN_V2_WORKSPACES.filter(item => hasAdminAccess(auth, item.roles)),
  )

  const listState = reactive(Object.fromEntries(LEGACY_OPERATION_TABS.map(item => [item.value,
    { page: 1, totalPages: 1, total: 0, keyword: '', status: '', loading: false, error: '', sequence: 0 },
  ])) as Record<LegacyAdminTab, {
    page: number
    totalPages: number
    total: number
    keyword: string
    status: string
    loading: boolean
    error: string
    sequence: number
  }>)

  const loading = computed(() => listState[tab.value].loading)
  const error = ref('')
  const message = ref('')
  const page = computed({
    get: () => listState[tab.value].page,
    set: (value) => { listState[tab.value].page = value },
  })
  const totalPages = computed(() => listState[tab.value].totalPages)
  const keyword = computed({
    get: () => listState[tab.value].keyword,
    set: (value) => { listState[tab.value].keyword = value },
  })
  const statusFilter = computed({
    get: () => listState[tab.value].status,
    set: (value) => { listState[tab.value].status = value },
  })

  const drawerMode = ref<'closed' | 'create' | 'edit-product'>('closed')
  const editingProductId = ref<number | null>(null)
  const editingProduct = ref<LegacyProduct | null>(null)
  const editProductBaseline = ref('')
  const pendingActions = ref<string[]>([])
  const confirmationPending = ref(false)
  const confirmation = ref<{ title: string; message: string; confirmLabel: string; run: () => void | Promise<void> } | null>(null)
  const summary = ref<LegacyDashboardSummary | null>(null)
  const guideOverview = ref<LegacyGuideOverview | null>(null)
  const checkInCodes = reactive<Record<number, string>>({})

  const users = ref<LegacyUser[]>([])
  const slots = ref<LegacySlot[]>([])
  const appointments = ref<LegacyAppointment[]>([])
  const products = ref<LegacyProduct[]>([])
  const orders = ref<LegacyOrder[]>([])
  const exhibits = ref<LegacyExhibit[]>([])
  const artifacts = ref<LegacyArtifact[]>([])
  const logs = ref<LegacyOperationLog[]>([])

  const userForm = reactive({ username: '', password: '', nickname: '', email: '', phone: '' })
  const slotForm = reactive({ visitDate: '', startTime: '09:00', endTime: '11:00', capacity: 30, status: 'OPEN' })
  const createProductForm = reactive({ sku: '', name: '', slug: '', summary: '', description: '', price: '', stockQuantity: 0, coverImageUrl: '' })
  const editProductForm = reactive({ sku: '', name: '', slug: '', summary: '', description: '', price: '', stockQuantity: 0, coverImageUrl: '' })
  const exhibitForm = reactive({
    artifactId: undefined as number | undefined,
    title: '',
    slug: '',
    summary: '',
    description: '',
    modelUrl: '',
    modelSourceRef: '',
    modelFormat: 'GLB',
    modelSizeBytes: 1,
    mobileModelUrl: '',
    mobileModelSizeBytes: null as number | null,
    coverImageUrl: '',
    coverAssetRef: '',
    displayNo: '',
    sourceCredit: '',
    sourceUrl: '',
    licenseLabel: '',
    collectionLocation: '',
  })

  const canCreateOnTab = computed(() => ['users', 'slots', 'products', 'exhibits'].includes(tab.value))
  const createCtaLabel = computed(() => ({
    users: '+ 新建用户',
    slots: '+ 新建时段',
    products: '+ 新建商品',
    exhibits: '+ 新建 3D 展项',
  } as Partial<Record<LegacyAdminTab, string>>)[tab.value] ?? '')

  const drawerTitle = computed(() => {
    if (drawerMode.value === 'edit-product') return `编辑商品 · ${editingProduct.value?.name ?? ''}`
    return ({
      users: '创建普通用户',
      slots: '创建预约时段',
      products: '创建商品草稿',
      exhibits: '创建 3D 展项草稿',
    } as Partial<Record<LegacyAdminTab, string>>)[tab.value] ?? '新建记录'
  })

  const drawerKicker = computed(() => {
    if (drawerMode.value === 'edit-product') return 'EDIT STORE ITEM'
    return ({
      users: 'CREATE USER',
      slots: 'VISIT SLOT',
      products: 'STORE ITEM',
      exhibits: 'DIGITAL EXHIBIT',
    } as Partial<Record<LegacyAdminTab, string>>)[tab.value] ?? 'OPERATIONS'
  })

  const normalizedKeyword = computed(() => keyword.value.trim().toLowerCase())
  function matchesQuery(...fields: Array<string | number | null | undefined>) {
    if (!normalizedKeyword.value) return true
    return fields.some(field => String(field ?? '').toLowerCase().includes(normalizedKeyword.value))
  }

  const filteredSlots = computed(() => slots.value.filter(item => matchesQuery(item.visitDate, item.startTime, item.endTime, item.status)))
  const filteredAppointments = computed(() => appointments.value.filter(item => matchesQuery(item.contactName, item.contactPhone, item.visitDate, item.status, item.appointmentNo, item.verificationCode)))
  const filteredProducts = computed(() => products.value.filter(item => matchesQuery(item.name, item.sku, item.slug, item.summary)))
  const filteredOrders = computed(() => orders.value.filter(item => matchesQuery(item.orderNo, item.notificationEmail, item.payableAmount, item.status)))
  const filteredExhibits = computed(() => exhibits.value.filter(item => matchesQuery(item.title, item.slug, item.artifactTitle, item.displayNo)))
  const filteredLogs = computed(() => logs.value.filter(item => matchesQuery(item.actorUsername, item.module, item.action, item.targetType, item.targetId)))

  const activeItems = computed(() => ({
    users: users.value,
    slots: filteredSlots.value,
    appointments: filteredAppointments.value,
    products: filteredProducts.value,
    orders: filteredOrders.value,
    exhibits: filteredExhibits.value,
    logs: filteredLogs.value,
  })[tab.value])

  const searchPlaceholder = computed(() => ({
    users: '搜索用户名、昵称或邮箱',
    slots: '筛选日期或时段',
    appointments: '筛选预约人、手机号或日期',
    products: '筛选商品名称、SKU 或标识',
    orders: '筛选订单号或通知邮箱',
    exhibits: '筛选展项名称或关联文物',
    logs: '筛选操作人、模块或动作',
  })[tab.value])

  const pendingAppointmentCount = computed(() => appointments.value.filter(item => item.status === 'PENDING').length)
  const lowStockProductCount = computed(() => products.value.filter(item => item.stockQuantity - item.lockedStock < 20).length)
  const paidOrderCount = computed(() => orders.value.filter(item => item.status === 'PAID').length)

  function signalWidth(count: number, total: number) {
    if (count <= 0) return '0%'
    return `${Math.max(12, Math.min(100, Math.round((count / Math.max(1, total)) * 100)))}%`
  }

  const defaults = { users: { ...userForm }, slots: { ...slotForm }, products: { ...createProductForm }, exhibits: { ...exhibitForm } }
  const activeDraft = computed(() => ({
    create: ({ users: userForm, slots: slotForm, products: createProductForm, exhibits: exhibitForm } as Partial<Record<LegacyAdminTab, unknown>>)[tab.value] ?? null,
    edit: tab.value === 'products' && editingProductId.value !== null ? editProductForm : null,
  }))

  const unsaved = useUnsavedChanges({
    value: () => activeDraft.value,
    dirty: () => {
      const initial = (defaults as Partial<Record<LegacyAdminTab, unknown>>)[tab.value] ?? null
      return JSON.stringify(activeDraft.value.create) !== JSON.stringify(initial)
        || (tab.value === 'products' && editingProductId.value !== null && JSON.stringify(editProductForm) !== editProductBaseline.value)
    },
    save: saveActiveDraft,
    discard: resetActiveDraft,
    blocked: () => pendingActions.value.length > 0,
  })

  let loadSequence = 0
  let loadController: AbortController | undefined

  function queryString(target: LegacyAdminTab) {
    const state = listState[target]
    const query = new URLSearchParams({ page: String(state.page), size: '20' })
    if (target === 'users' && state.keyword.trim()) query.set('keyword', state.keyword.trim())
    if (['appointments', 'products', 'orders'].includes(target) && state.status) query.set('status', state.status)
    if (target === 'products') query.set('deleted', 'all')
    if (target === 'exhibits') query.set('deleted', 'false')
    return query.toString()
  }

  async function load() {
    const target = tab.value
    const query = queryString(target)
    const state = listState[target]
    const sequence = ++loadSequence
    state.sequence = sequence
    state.loading = true
    state.error = ''
    loadController?.abort()
    const controller = new AbortController()
    loadController = controller
    try {
      await auth.initialize()
      if (sequence !== loadSequence) return
      if (!auth.isAdmin) { await router.replace('/login'); return }
      const token = auth.token
      const reqOptions = { signal: controller.signal }
      const endpoint = target === 'slots' ? 'appointment-slots' : target === 'logs' ? 'operation-logs' : target
      const [data, overview, artifactData, guideData] = await Promise.all([
        apiGet<ContentPage<LegacyUser | LegacySlot | LegacyAppointment | LegacyProduct | LegacyOrder | LegacyExhibit | LegacyOperationLog>>(`/admin/${endpoint}?${query}`, token, reqOptions),
        apiGet<LegacyDashboardSummary>('/admin/dashboard/summary', token, reqOptions),
        target === 'exhibits' ? apiGet<ContentPage<LegacyArtifact>>('/admin/artifacts?page=1&size=100&deleted=false', token, reqOptions) : Promise.resolve(null),
        apiGet<LegacyGuideOverview>('/admin/guide/overview', token, reqOptions).catch(() => null),
      ])
      if (sequence !== loadSequence) return
      if (state.page > Math.max(1, data.totalPages)) { state.page = Math.max(1, data.totalPages); await load(); return }
      if (target === 'users') users.value = data.items as LegacyUser[]
      else if (target === 'slots') slots.value = data.items as LegacySlot[]
      else if (target === 'appointments') {
        const apptItems = data.items as LegacyAppointment[]
        appointments.value = apptItems
        for (const appt of apptItems) {
          if (appt.verificationCode && !checkInCodes[appt.id]) {
            checkInCodes[appt.id] = appt.verificationCode
          }
        }
      } else if (target === 'products') products.value = data.items as LegacyProduct[]
      else if (target === 'orders') orders.value = data.items as LegacyOrder[]
      else if (target === 'exhibits') exhibits.value = data.items as LegacyExhibit[]
      else logs.value = data.items as LegacyOperationLog[]
      if (artifactData) artifacts.value = artifactData.items
      state.totalPages = Math.max(1, data.totalPages)
      state.total = data.total
      summary.value = overview
      if (guideData && typeof guideData.runtimeMode === 'string') {
        guideOverview.value = guideData
      }
    } catch (reason) {
      if (sequence === loadSequence) state.error = reason instanceof Error ? reason.message : '后台运营数据加载失败。'
    } finally { if (state.sequence === sequence) state.loading = false }
  }

  async function checkInAppointment(item: LegacyAppointment) {
    const code = (checkInCodes[item.id] || item.verificationCode || '').trim()
    if (!/^[0-9A-Fa-f]{10}$/.test(code)) {
      error.value = '请输入 10 位十六进制入馆核验码。'
      return
    }
    await action(`/admin/appointments/${item.id}/check-in`, 'POST', { verificationCode: code }, '入馆核销已完成。', true)
  }

  async function switchGuideMode(mode: GuideRuntimeMode) {
    if (guideOverview.value?.runtimeMode === mode) return
    const labels: Record<GuideRuntimeMode, string> = {
      NORMAL: '洛笙已切换至智能模型模式。',
      DETERMINISTIC: '洛笙已切换至馆藏确定性回答模式。',
      PAUSED: '洛笙已暂停对外对话响应。',
    }
    await action('/admin/guide/runtime-mode', 'POST', { mode }, labels[mode], true)
  }

  async function invalidateGuideCache() {
    await action('/admin/guide/cache/invalidate', 'POST', undefined, '洛笙馆藏知识缓存已刷新。', true)
  }

  function mutationKey(path: string, method: string) {
    const resource = path.match(/^\/admin\/(users|appointments|products|orders|exhibits)\/(\d+)/)
    return resource ? `${resource[1]}:${resource[2]}` : `${method}:${path}`
  }

  function requiresConfirmation(path: string, method: string, body?: unknown) {
    const disableUser = method === 'PATCH' && /^\/admin\/users\/\d+\/status$/.test(path) && (body as { status?: string } | undefined)?.status === 'DISABLED'
    return method === 'DELETE' || disableUser || /\/withdraw$|\/cancel$|\/complete$|\/off-shelf$/.test(path)
  }

  function describeAction(path: string, method: string): string {
    const match = path.match(/^\/admin\/(users|appointments|products|orders|exhibits)\/(\d+)/)
    const id = Number(match?.[2])
    const resource = match?.[1]
    let name = `记录 #${id}`
    if (resource === 'users') { const item = users.value.find(value => value.id === id); if (item) name = `${item.nickname}（@${item.username}）` }
    if (resource === 'appointments') { const item = appointments.value.find(value => value.id === id); if (item) name = `${item.contactName} · ${item.visitDate} ${item.startTime}` }
    if (resource === 'products') name = products.value.find(value => value.id === id)?.name ?? name
    if (resource === 'orders') name = orders.value.find(value => value.id === id)?.orderNo ?? name
    if (resource === 'exhibits') name = exhibits.value.find(value => value.id === id)?.title ?? name
    const consequence = method === 'DELETE' ? '将进入回收站，前台不再展示'
      : path.endsWith('/status') ? '将无法登录，现有会话也会失效'
      : path.endsWith('/cancel') ? '的预约将取消，并释放已占用的名额'
      : path.endsWith('/complete') ? '将标记为已完成，不能再从当前列表处理'
      : '将从前台撤下，已保存的内容会保留'
    return `${name}${consequence}。`
  }

  async function action(path: string, method: 'POST' | 'PATCH' | 'DELETE' = 'POST', body?: unknown, success = '操作已完成。', confirmed = false): Promise<boolean> {
    const key = mutationKey(path, method)
    if (pendingActions.value.includes(key)) return false
    if (!confirmed && requiresConfirmation(path, method, body)) {
      confirmation.value = { title: '确认这项后台操作？', message: describeAction(path, method), confirmLabel: '确认操作', run: () => action(path, method, body, success, true).then(() => undefined) }
      return false
    }
    pendingActions.value = [...pendingActions.value, key]
    error.value = ''
    message.value = ''
    try { await apiRequest(path, method, body, auth.token); message.value = success; await load(); return true }
    catch (reason) { error.value = reason instanceof Error ? reason.message : '操作失败。'; return false }
    finally { pendingActions.value = pendingActions.value.filter((item) => item !== key) }
  }

  function isPending(path: string, method: 'POST' | 'PATCH' | 'DELETE' = 'POST') {
    return pendingActions.value.includes(mutationKey(path, method))
  }

  function openCreateDrawer() {
    if (!canCreateOnTab.value) return
    void unsaved.attempt(() => {
      resetActiveDraft()
      error.value = ''
      drawerMode.value = 'create'
    })
  }

  function closeDrawer() {
    if (drawerMode.value === 'closed' || pendingActions.value.length > 0) return
    void unsaved.attempt(() => {
      resetActiveDraft()
    })
  }

  function switchTab(next: LegacyAdminTab) {
    if (next === tab.value) return
    void unsaved.attempt(async () => {
      resetActiveDraft()
      tab.value = next
      error.value = ''
      message.value = ''
      unsaved.markClean()
      await load()
    })
  }

  function refreshList() { page.value = 1; void load() }
  function clearFilters() { keyword.value = ''; statusFilter.value = ''; refreshList() }
  function goToPage(next: number) {
    if (loading.value || next < 1 || next > totalPages.value || next === page.value) return
    void unsaved.attempt(async () => { page.value = next; await load() })
  }

  function validateCreateForm(): boolean {
    if (createFormElement.value && !createFormElement.value.reportValidity()) {
      error.value = '请补全必填项后保存。'
      return false
    }
    return true
  }

  async function createUser(): Promise<boolean> {
    if (!validateCreateForm()) return false
    if (!await action('/admin/users', 'POST', { ...userForm }, '普通用户账号已创建。')) return false
    Object.assign(userForm, defaults.users)
    drawerMode.value = 'closed'
    unsaved.markClean()
    return true
  }

  async function createSlot(): Promise<boolean> {
    if (!validateCreateForm()) return false
    if (!await action('/admin/appointment-slots', 'POST', { ...slotForm, capacity: Number(slotForm.capacity) }, '预约时段已创建。')) return false
    Object.assign(slotForm, defaults.slots)
    drawerMode.value = 'closed'
    unsaved.markClean()
    return true
  }

  async function createProduct(): Promise<boolean> {
    if (!validateCreateForm()) return false
    if (!await action('/admin/products', 'POST', { ...createProductForm, price: Number(createProductForm.price), stockQuantity: Number(createProductForm.stockQuantity) }, '商品草稿已创建。')) return false
    Object.assign(createProductForm, defaults.products)
    drawerMode.value = 'closed'
    unsaved.markClean()
    return true
  }

  function beginProductEdit(item: LegacyProduct) {
    void unsaved.attempt(() => {
      editingProductId.value = item.id
      editingProduct.value = item
      error.value = ''
      Object.assign(editProductForm, { sku: item.sku, name: item.name, slug: item.slug, summary: item.summary ?? '', description: item.description ?? '', price: item.price, stockQuantity: item.stockQuantity, coverImageUrl: item.coverImageUrl ?? '' })
      editProductBaseline.value = JSON.stringify(editProductForm)
      drawerMode.value = 'edit-product'
      unsaved.markClean()
    })
  }

  async function saveProduct(item: LegacyProduct): Promise<boolean> {
    const element = Array.isArray(editFormElement.value) ? editFormElement.value[0] : editFormElement.value
    if (element && !element.reportValidity()) return false
    if (!await action(`/admin/products/${item.id}`, 'PATCH', { ...editProductForm, price: Number(editProductForm.price), stockQuantity: Number(editProductForm.stockQuantity) }, '商品信息已更新。')) return false
    editingProductId.value = null
    editingProduct.value = null
    drawerMode.value = 'closed'
    unsaved.markClean()
    return true
  }

  async function createExhibit(): Promise<boolean> {
    if (!validateCreateForm()) return false
    if (!artifacts.value.some(artifact => artifact.id === exhibitForm.artifactId && !artifact.deleted)) {
      error.value = '请选择关联文物后再创建展项。'
      createFormElement.value?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus()
      return false
    }
    const mobileModelUrl = exhibitForm.mobileModelUrl.trim() || null
    const mobileModelSizeBytes = exhibitForm.mobileModelSizeBytes ? Number(exhibitForm.mobileModelSizeBytes) : null
    if (!await action('/admin/exhibits', 'POST', { ...exhibitForm, artifactId: Number(exhibitForm.artifactId), modelSizeBytes: Number(exhibitForm.modelSizeBytes), mobileModelUrl, mobileModelSizeBytes }, '3D 展项草稿已创建。')) return false
    Object.assign(exhibitForm, defaults.exhibits)
    drawerMode.value = 'closed'
    unsaved.markClean()
    return true
  }

  function cancelProductEdit() {
    closeDrawer()
  }

  function resetActiveDraft() {
    if (tab.value === 'users') Object.assign(userForm, defaults.users)
    if (tab.value === 'slots') Object.assign(slotForm, defaults.slots)
    if (tab.value === 'products') { Object.assign(createProductForm, defaults.products); editingProductId.value = null; editingProduct.value = null }
    if (tab.value === 'exhibits') Object.assign(exhibitForm, defaults.exhibits)
    drawerMode.value = 'closed'
    unsaved.markClean()
  }

  async function saveActiveDraft(): Promise<boolean> {
    if (tab.value === 'users') return createUser()
    if (tab.value === 'slots') return createSlot()
    if (tab.value === 'exhibits') return createExhibit()
    if (tab.value === 'products') {
      if (JSON.stringify(createProductForm) !== JSON.stringify(defaults.products) && !await createProduct()) return false
      if (editingProduct.value && JSON.stringify(editProductForm) !== editProductBaseline.value && !await saveProduct(editingProduct.value)) return false
    }
    return true
  }

  async function confirmAction() {
    const current = confirmation.value
    if (!current || confirmationPending.value) return
    confirmationPending.value = true
    try { await current.run(); confirmation.value = null }
    finally { confirmationPending.value = false }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && drawerMode.value !== 'closed' && !confirmation.value && !unsaved.open.value) {
      closeDrawer()
    }
  }

  watch(lockedTab, (next) => {
    if (!next || next === tab.value) return
    resetActiveDraft()
    tab.value = next
    error.value = ''
    message.value = ''
    unsaved.markClean()
    void load()
  })

  watch(() => route.query.date, (dateParam) => {
    if (tab.value === 'slots' && typeof dateParam === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      keyword.value = dateParam
    }
  }, { immediate: true })

  onMounted(() => {
    void load()
    window.addEventListener('keydown', onKeydown)
  })

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    ++loadSequence
    loadController?.abort()
  })

  return {
    tab,
    isStandalone,
    shellTitle,
    shellDescription,
    workspaceShortcuts,
    listState,
    loading,
    error,
    message,
    page,
    totalPages,
    keyword,
    statusFilter,
    drawerMode,
    editingProduct,
    pendingActions,
    confirmationPending,
    confirmation,
    summary,
    guideOverview,
    checkInCodes,
    users,
    appointments,
    products,
    orders,
    filteredSlots,
    filteredAppointments,
    filteredProducts,
    filteredOrders,
    filteredExhibits,
    filteredLogs,
    artifacts,
    userForm,
    slotForm,
    createProductForm,
    editProductForm,
    exhibitForm,
    canCreateOnTab,
    createCtaLabel,
    drawerTitle,
    drawerKicker,
    activeItems,
    searchPlaceholder,
    pendingAppointmentCount,
    lowStockProductCount,
    paidOrderCount,
    signalWidth,
    unsaved,
    load,
    checkInAppointment,
    switchGuideMode,
    invalidateGuideCache,
    action,
    isPending,
    openCreateDrawer,
    closeDrawer,
    switchTab,
    refreshList,
    clearFilters,
    goToPage,
    createUser,
    createSlot,
    createProduct,
    beginProductEdit,
    saveProduct,
    createExhibit,
    cancelProductEdit,
    confirmAction,
  }
}
