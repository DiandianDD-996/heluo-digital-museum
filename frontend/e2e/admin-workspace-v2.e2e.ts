import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { qualityEnvironment } from './environment'

const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    ...(existsSync(localChrome) ? { executablePath: localChrome } : {}),
    args: ['--enable-unsafe-swiftshader'],
  },
})

const VALID_TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

const unique = () => randomUUID().replaceAll('-', '').slice(0, 12)

async function api<T>(
  request: APIRequestContext,
  path: string,
  method = 'GET',
  data?: unknown,
  token?: string,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
  })
  expect(response.ok(), `${method} ${path} returned ${response.status()}`).toBeTruthy()
  return (await response.json()).data as T
}

async function loginViaUi(page: Page, credentials: { username: string; password: string }, expectedPath = '/admin') {
  await page.goto('/login?returnTo=%2Fadmin')
  await page.getByLabel('用户名', { exact: true }).fill(credentials.username)
  await page.locator('input[autocomplete="current-password"]').fill(credentials.password)
  await page.locator('.auth-panel form').getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`${expectedPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\?.*)?$`))
}

function shanghaiNowParts(offsetSeconds = 0) {
  const target = new Date(Date.now() + offsetSeconds * 1000)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(target)
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00'
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}:${get('second')}`,
  }
}

test('T3.1: 3D 微导览聚焦模式柔隐标尺并保证非导览态标尺 >=16px 安全间隙', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('heluo.locale', 'zh-CN')
    localStorage.setItem('heluo.theme', 'dark')
    localStorage.removeItem('museum-audio-darkroom-invite-dismissed')
  })

  await page.goto('/exhibits/heluo-bronze-ding-3d')
  await expect(page.getByTestId('start-micro-tour')).toBeVisible({ timeout: 25_000 })

  // 1. Non-tour state: open spatial guide + inspect pointcloud, ensure >=16px gap above .exhibit-dock and ruler
  await page.getByTestId('spatial-guide-toggle').click()
  const dimWidth = page.getByTestId('three-dim-width')
  await expect(dimWidth).toBeVisible()

  const clearance1440 = await page.evaluate(() => {
    const dim = document.querySelector('[data-testid="three-dim-width"]')?.getBoundingClientRect()
    const dock = document.querySelector('.exhibit-dock')?.getBoundingClientRect()
    const ruler = document.querySelector('.exhibit-scene__ruler')?.getBoundingClientRect()
    if (!dim || !dock || !ruler) return null
    return {
      dimAboveDockGap: dock.top - dim.bottom,
      dockAboveRulerGap: ruler.top - dock.bottom,
    }
  })
  expect(clearance1440).not.toBeNull()
  expect(clearance1440!.dimAboveDockGap).toBeGreaterThanOrEqual(16)
  expect(clearance1440!.dockAboveRulerGap).toBeGreaterThanOrEqual(16)

  // Switch to point-cloud mode, pause auto-advance first to avoid TOCTOU race, then land on stop 02 / 03
  await page.locator('.dock-mode-switch button').nth(1).click()
  await page.waitForTimeout(900)
  await page.getByTestId('start-micro-tour').click()
  const tourBar = page.getByTestId('micro-tour-bar')
  await expect(tourBar).toBeVisible()
  if ((await tourBar.getAttribute('data-tour-state')) === 'playing') {
    await page.getByTestId('micro-tour-play').click()
    await expect(tourBar).toHaveAttribute('data-tour-state', 'paused')
  }
  const stepIndicator = page.locator('.micro-tour-bar__step')
  const currentStep = (await stepIndicator.innerText()).trim()
  if (currentStep === '01 / 03') {
    await page.getByTestId('micro-tour-next').click()
  } else if (currentStep === '03 / 03') {
    await page.getByTestId('micro-tour-prev').click()
  }
  await expect(stepIndicator).toHaveText('02 / 03')
  await page.waitForTimeout(450)

  // Tour focus mode: spatial dims (Ø 200 mm / H 245 mm), darkroom audio invite, and acoustic ruler yield cleanly
  await expect(page.locator('.exhibit-scene')).toHaveClass(/is-tour-active/)
  await expect(page.getByTestId('three-dim-width')).toHaveCount(0)
  await expect(page.getByTestId('three-dim-height')).toHaveCount(0)
  await expect(page.getByTestId('darkroom-audio-invite')).toHaveCount(0)
  await expect(page.locator('.exhibit-scene__ruler')).toHaveAttribute('data-tour-focus-hidden', 'true')
  const focusLayout = await page.evaluate(() => {
    const ruler = document.querySelector('.exhibit-scene__ruler')
    const pins = document.querySelectorAll('.three-spatial-callout')
    return {
      rulerOpacity: ruler ? getComputedStyle(ruler).opacity : 'missing',
      calloutCount: pins.length,
    }
  })
  expect(focusLayout.rulerOpacity).toBe('0')
  expect(focusLayout.calloutCount).toBeLessThanOrEqual(1)

  const shotDir = resolve(process.cwd(), '../artifacts/sitewide-quality')
  mkdirSync(shotDir, { recursive: true })
  await page.screenshot({ path: resolve(shotDir, 'pointcloud-tour-focus-fixed.png') })

  // Closing micro-tour smoothly restores dims & ruler
  await page.locator('.micro-tour-bar__close').click()
  await expect(page.getByTestId('three-dim-width')).toBeVisible()
  await expect(page.locator('.exhibit-scene__ruler')).toHaveAttribute('data-tour-focus-hidden', 'false')

  // Verify 390x844 mobile viewport clearance as well
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => {
    return page.evaluate(() => {
      const doc = document.documentElement
      const dim = document.querySelector('[data-testid="three-dim-width"]')?.getBoundingClientRect()
      const dock = document.querySelector('.exhibit-dock')?.getBoundingClientRect()
      return {
        overflowX: doc.scrollWidth > doc.clientWidth,
        dimAboveDockGap: dim && dock ? dock.top - dim.bottom : 999,
      }
    })
  }, { timeout: 10_000 }).toEqual(expect.objectContaining({
    overflowX: false,
    dimAboveDockGap: expect.any(Number),
  }))
  await expect.poll(async () => {
    return page.evaluate(() => {
      const dim = document.querySelector('[data-testid="three-dim-width"]')?.getBoundingClientRect()
      const dock = document.querySelector('.exhibit-dock')?.getBoundingClientRect()
      return dim && dock ? dock.top - dim.bottom : 999
    })
  }, { timeout: 10_000 }).toBeGreaterThanOrEqual(16)
})

test('后台 2.0 全链路：看板口径与周期切换、月历与 V33 核销码快核、媒体上传回读、+10 补货与订单 BOM CSV', async ({ page, request }) => {
  await page.addInitScript(() => {
    localStorage.setItem('heluo.locale', 'zh-CN')
    localStorage.setItem('heluo.theme', 'light')
  })

  const adminLogin = await api<{ accessToken: string }>(request, '/auth/login', 'POST', qualityEnvironment.admin)
  const adminToken = adminLogin.accessToken

  // Avoid crossing Shanghai midnight during the 3-second active-slot wait
  const preCheck = shanghaiNowParts(0)
  if (preCheck.time >= '23:59:50') {
    await page.waitForTimeout(11_000)
  }
  const slotStart = shanghaiNowParts(3)
  const slotEnd = { date: slotStart.date, time: '23:59:58' }

  const activeSlot = await api<{ id: number }>(request, '/admin/appointment-slots', 'POST', {
    visitDate: slotStart.date,
    startTime: slotStart.time,
    endTime: slotEnd.time,
    capacity: 25,
    status: 'OPEN',
  }, adminToken)

  // Visitor books & admin confirms to receive persisted V33 verificationCode
  const id = unique()
  const memberCreds = {
    username: `v2_mem_${id}`,
    password: randomBytes(20).toString('base64url'),
    nickname: 'E2E观众',
    email: `v2-${id}@example.test`,
  }
  await api(request, '/auth/register', 'POST', memberCreds)
  const memberToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', memberCreds)).accessToken
  const booking = await api<{ id: number; appointmentNo: string; verificationCode: string }>(
    request,
    '/appointments',
    'POST',
    {
      slotId: activeSlot.id,
      visitorCount: 2,
      contactName: 'V33核验观众',
      contactPhone: '13800009999',
      contactEmail: memberCreds.email,
    },
    memberToken,
    { 'Idempotency-Key': `v2-book-${id}` },
  )
  expect(booking.verificationCode).toMatch(/^[0-9A-F]{10}$/)
  await api(request, `/admin/appointments/${booking.id}/confirm`, 'POST', undefined, adminToken)

  const searchMemberCreds = {
    username: `e2e_v2s_${id}`,
    password: 'SafePassword123',
    nickname: '字面量检索观众',
    email: `e2e-v2s-${id}@heluo.test`,
  }
  await api(request, '/auth/register', 'POST', searchMemberCreds)
  const searchMemberToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', searchMemberCreds)).accessToken
  await api(
    request,
    '/appointments',
    'POST',
    {
      slotId: activeSlot.id,
      visitorCount: 1,
      contactName: '馆友_100%!复核',
      contactPhone: '13800008888',
      contactEmail: searchMemberCreds.email,
    },
    searchMemberToken,
    { 'Idempotency-Key': `v2-book-search-${id}` },
  )

  // Create & pay an order so /admin/orders has data to export as UTF-8 BOM CSV
  const prod = await api<{ id: number }>(request, '/admin/products', 'POST', {
    sku: `E2E-ORD-${id}`,
    name: `核对文创_${id}`,
    slug: `e2e-ord-${id}`,
    summary: '订单导出测试',
    description: '测试描述',
    price: '45.00',
    stockQuantity: 10,
    coverImageUrl: '/media/products/river-map-notebook.webp',
  }, adminToken)
  await api(request, `/admin/products/${prod.id}/on-shelf`, 'POST', undefined, adminToken)
  const cartItems = await api<{ id: number }[]>(
    request,
    '/cart/items',
    'POST',
    { productId: prod.id, quantity: 1 },
    memberToken,
  )
  const order = await api<{ id: number }>(
    request,
    '/orders',
    'POST',
    { cartItemIds: [cartItems[0]!.id], notificationEmail: memberCreds.email },
    memberToken,
    { 'Idempotency-Key': `v2-ord-${id}` },
  )
  await api(request, `/orders/${order.id}/mock-payment`, 'POST', undefined, memberToken, {
    'Idempotency-Key': `v2-pay-${id}`,
  })

  // 1. Login as ADMIN -> verify dashboard UV wording & 7/30/90 switch & slot warning todo
  await loginViaUi(page, qualityEnvironment.admin, '/admin')
  await expect(page.getByTestId('dashboard-mode-banner')).toBeVisible()
  await expect(page.locator('body')).toContainText('累计日访客')
  await expect(page.locator('body')).toContainText('未来 30 天未放号开馆日')

  const [days7Resp] = await Promise.all([
    page.waitForResponse(resp => resp.url().includes('/api/v1/admin/dashboard/analytics?days=7')),
    page.getByTestId('dashboard-range-switch').locator('button').first().click(),
  ])
  expect(days7Resp.status()).toBe(200)

  // 2. Navigate to /admin/slots and check calendar loads cleanly
  await page.getByTestId('admin-nav-slots').click()
  await expect(page).toHaveURL(/\/admin\/slots$/)
  await expect(page.getByTestId('slots-day-panel')).toBeVisible()

  // 3. Navigate to /admin/appointments -> V33 indexed lookup & check-in by code once slot startAt arrives
  await page.getByTestId('admin-nav-appointments').click()
  await expect(page).toHaveURL(/\/admin\/appointments$/)
  await page.getByTestId('quick-checkin-input').fill(booking.verificationCode)
  await expect(async () => {
    await page.getByTestId('quick-checkin-lookup').click()
    await expect(page.getByTestId('quick-checkin-confirm')).toBeVisible({ timeout: 2500 })
  }).toPass({ timeout: 10_000, intervals: [800, 1200] })
  await page.getByTestId('quick-checkin-confirm').click()
  await expect(page.locator('body')).toContainText('已完成入馆核销')

  // Verify literal keyword searches (Chinese name, %, _) work against MySQL 8.4 without escape syntax errors
  for (const [term, matchedName, unexpectedName] of [
    ['V33核验观众', 'V33核验观众', '馆友_100%!复核'],
    ['%', '馆友_100%!复核', 'V33核验观众'],
    ['_', '馆友_100%!复核', 'V33核验观众'],
  ] as const) {
    await page.getByTestId('appt-search-input').fill(term)
    const [searchResp] = await Promise.all([
      page.waitForResponse(resp => resp.url().includes('/api/v1/admin/appointments?') && resp.url().includes('keyword=')),
      page.getByTestId('appt-search-btn').click(),
    ])
    expect(searchResp.status()).toBe(200)
    await expect(page.locator('.admin-list--operations')).toContainText(matchedName)
    await expect(page.locator('.admin-list--operations')).not.toContainText(unexpectedName)
  }
  await page.getByTestId('appt-search-input').fill('')
  await page.getByTestId('appt-search-btn').click()

  // 4. Ctrl+K Command Palette -> /admin/products -> upload PNG image via AdminMediaUploader & +10 inline restock
  await page.keyboard.press('Control+k')
  const paletteInput = page.getByTestId('admin-command-input')
  await expect(paletteInput).toBeVisible()
  await paletteInput.fill('文创商品')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/admin\/products$/)

  await page.getByTestId('admin-products-create').click()
  const productDrawer = page.getByTestId('admin-product-drawer')
  await expect(productDrawer).toBeVisible()

  await productDrawer.locator('input[type="file"]').setInputFiles({
    name: 'e2e-upload.png',
    mimeType: 'image/png',
    buffer: VALID_TINY_PNG,
  })
  await expect(productDrawer.locator('[role="status"]')).toContainText('e2e-upload.png')
  const thumb = productDrawer.locator('img.admin-media-uploader__thumb')
  await expect(thumb).toBeVisible()
  const thumbSrc = await thumb.getAttribute('src')
  expect(thumbSrc).toMatch(/^\/uploads\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/)
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)

  const newProdSlug = `e2e-up-${id}`
  await productDrawer.getByLabel('商品 SKU').fill(`E2E-UP-${id}`)
  await productDrawer.getByLabel('URL 标识（Slug）').fill(newProdSlug)
  await productDrawer.getByLabel('中文名称').fill(`上传商品_${id}`)
  await productDrawer.getByRole('button', { name: '创建商品草稿' }).click()
  await expect(productDrawer).toHaveCount(0)

  // Trigger inline +10 restock on our newly created product (listed near top)
  const row = page.locator('article', { hasText: `上传商品_${id}` }).first()
  await expect(row).toBeVisible()
  await row.locator('[data-testid^="product-restock-trigger-"]').click()
  await row.locator('[data-testid^="product-restock-plus10-"]').click()
  await expect(row).toContainText('总计 20')

  // 5. /admin/orders -> BOM CSV export
  await page.getByTestId('admin-nav-orders').click()
  await expect(page).toHaveURL(/\/admin\/orders$/)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('admin-orders-export').click(),
  ])
  const csvPath = await download.path()
  expect(csvPath).toBeTruthy()
  const csvBytes = readFileSync(csvPath!)
  expect(csvBytes[0]).toBe(0xEF)
  expect(csvBytes[1]).toBe(0xBB)
  expect(csvBytes[2]).toBe(0xBF)
})

test('四角色 RBAC 菜单隔离与前后端越权 403 矩阵闭环', async ({ browser, page, request }) => {
  const adminToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', qualityEnvironment.admin)).accessToken
  const suffix = unique()
  const pwd = randomBytes(18).toString('base64url')

  const curatorCreds = { username: `cur_${suffix}`, password: pwd, nickname: '策展专员' }
  const recepCreds = { username: `rec_${suffix}`, password: pwd, nickname: '前厅专员' }
  const storeCreds = { username: `sto_${suffix}`, password: pwd, nickname: '文创专员' }

  // Create CURATOR through /admin/users drawer UI, and create RECEPTIONIST & STORE_MANAGER via API
  await page.addInitScript(() => {
    localStorage.setItem('heluo.locale', 'zh-CN')
    localStorage.setItem('heluo.theme', 'light')
  })
  await loginViaUi(page, qualityEnvironment.admin, '/admin')
  await page.getByTestId('admin-nav-users').click()
  await expect(page).toHaveURL(/\/admin\/users$/)
  await page.getByTestId('admin-users-create').click()
  const userDrawer = page.getByTestId('admin-user-drawer')
  await expect(userDrawer).toBeVisible()
  await userDrawer.locator('input[pattern="[A-Za-z0-9_]{3,32}"]').fill(curatorCreds.username)
  await userDrawer.locator('input[type="password"]').fill(curatorCreds.password)
  await userDrawer.locator('input[maxlength="50"]').fill(curatorCreds.nickname)
  await userDrawer.getByTestId('create-role-CURATOR').check()
  await userDrawer.getByTestId('create-role-USER').uncheck()
  await userDrawer.getByRole('button', { name: '创建账号' }).click()
  await expect(page.locator('[data-testid="users-table"]')).toContainText(curatorCreds.username)

  await api(request, '/admin/users', 'POST', { ...recepCreds, roles: ['RECEPTIONIST'] }, adminToken)
  await api(request, '/admin/users', 'POST', { ...storeCreds, roles: ['STORE_MANAGER'] }, adminToken)

  // Verify RECEPTIONIST isolated browser context
  const recepContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  try {
    const rPage = await recepContext.newPage()
    await rPage.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'zh-CN')
      localStorage.setItem('heluo.theme', 'light')
    })
    await loginViaUi(rPage, recepCreds, '/admin')
    await expect(rPage.getByTestId('receptionist-summary-desk')).toBeVisible()
    const recepNav = await rPage.locator('.admin-nav-item').evaluateAll(els => els.map(e => e.getAttribute('data-testid')))
    expect(recepNav).toEqual(['admin-nav-dashboard', 'admin-nav-appointments', 'admin-nav-slots'])

    // Direct navigation to forbidden /admin/products bounces back to /admin
    await rPage.goto('/admin/products')
    await expect(rPage).toHaveURL(/\/admin$/)
  } finally {
    await recepContext.close()
  }

  // Verify STORE_MANAGER isolated browser context opens /admin/products cleanly without hitting /admin/artifacts
  const storeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  try {
    const sPage = await storeContext.newPage()
    const forbiddenUrls: string[] = []
    sPage.on('response', (resp) => {
      if (resp.status() === 403) forbiddenUrls.push(resp.url())
    })
    await sPage.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'zh-CN')
      localStorage.setItem('heluo.theme', 'light')
    })
    await loginViaUi(sPage, storeCreds, '/admin')
    const storeNav = await sPage.locator('.admin-nav-item').evaluateAll(els => els.map(e => e.getAttribute('data-testid')))
    expect(storeNav).toEqual(['admin-nav-dashboard', 'admin-nav-products', 'admin-nav-orders'])
    await sPage.getByTestId('admin-nav-products').click()
    await expect(sPage).toHaveURL(/\/admin\/products$/)
    await expect(sPage.getByTestId('admin-products-create')).toBeVisible()
    expect(forbiddenUrls).toEqual([])
  } finally {
    await storeContext.close()
  }

  // Direct API 403 enforcement checks across roles
  const curatorToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', curatorCreds)).accessToken
  const recepToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', recepCreds)).accessToken
  const storeToken = (await api<{ accessToken: string }>(request, '/auth/login', 'POST', storeCreds)).accessToken

  expect((await request.get('/api/v1/admin/orders', { headers: { Authorization: `Bearer ${curatorToken}` } })).status()).toBe(403)
  expect((await request.post('/api/v1/admin/appointment-slots/batch-generate', {
    headers: { Authorization: `Bearer ${recepToken}` },
    data: {},
  })).status()).toBe(403)
  expect((await request.get('/api/v1/admin/artifacts', { headers: { Authorization: `Bearer ${storeToken}` } })).status()).toBe(403)
})
