import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

async function sampleModel(page: Page) {
  const canvas = page.locator('.three-canvas canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('No 3D canvas')
  const png = await page.screenshot({ clip: {
    x: box.x + box.width * .36, y: box.y + box.height * .37,
    width: box.width * .28, height: box.height * .26,
  } })
  return page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const target = document.createElement('canvas')
    target.width = target.height = 48
    const ctx = target.getContext('2d')!
    ctx.drawImage(image, 0, 0, 48, 48)
    const pixels = ctx.getImageData(0, 0, 48, 48).data
    return Array.from(pixels.filter((_, i) => i % 4 === 1))
  }, png.toString('base64'))
}

function checkPixels(side: number[], back: number[]) {
  for (const values of [side, back]) {
    expect(values).toHaveLength(48 * 48)
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(25)
  }
  expect(side.filter((v, i) => Math.abs(v - back[i]!) > 8).length).toBeGreaterThan(side.length * .15)
}

test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    ...(existsSync(localChrome) ? { executablePath: localChrome } : {}),
    args: ['--enable-unsafe-swiftshader'],
  },
})

test.describe('青铜鼎发现体验：完整桌面流程', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('首页策展入口、主动镜头、键盘接管、双视角与观展手账', async ({ page }, testInfo) => {
    const pageErrors: string[] = []
    const glbResponses: Array<{ url: string; bytes: number }> = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('response', async (response) => {
      if (!/\.glb(?:\?|$)/i.test(response.url())) return
      const contentLength = Number(response.headers()['content-length'])
      glbResponses.push({ url: new URL(response.url()).pathname, bytes: contentLength || 0 })
    })
    await page.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'zh-CN')
      localStorage.setItem('heluo.theme', 'dark')
      localStorage.removeItem('heluo.curatorial.bookmarks.v1')
      localStorage.removeItem('museum-audio-darkroom-invite-dismissed')
    })

    await page.goto('/')
    const initialThreeResources = await page.evaluate(() => performance.getEntriesByType('resource')
      .map((entry) => entry.name)
      .filter((name) => /ThreeExhibitViewer|GLTFLoader|\.glb(?:\?|$)/i.test(name)))
    expect(initialThreeResources).toEqual([])
    const homeExhibitLink = page.locator('a.home-inline-link[href^="/exhibits/heluo-bronze-ding-3d"]')
    await expect(homeExhibitLink).toBeVisible()
    await homeExhibitLink.click()
    await expect(page).toHaveURL(/\/exhibits\/heluo-bronze-ding-3d\?focus=/)
    await expect(page.locator('.viewer-poster-start')).toBeVisible()
    expect(glbResponses).toHaveLength(0)
    const activation = await page.evaluate(() => performance.now())
    await page.locator('.viewer-poster-start').click()
    await expect(page.locator('.exhibit-viewer-wrap')).toHaveAttribute('data-viewer-state', 'ready', { timeout: 45_000 })

    const viewer = page.locator('.three-canvas')
    await expect(viewer).toHaveAttribute('role', 'region')
    await expect(viewer).toHaveAttribute('tabindex', '0')
    await expect(viewer).toHaveAttribute('aria-describedby', 'three-viewer-keyboard-help')
    await expect(viewer).toHaveAttribute('aria-label', /方向键旋转/)
    await expect(page.locator('#three-viewer-keyboard-help')).toContainText('Page Up')
    await expect(page.getByText('器腹上可见连续凸起纹带')).toBeVisible()
    await expect(page.getByText(/商代安阳期|块范分型|Shang Anyang|piece-mold register/)).toHaveCount(0)
    await expect(page.locator('.bronze-observation-invite__status')).toContainText('侧面能数到几只足')

    const frameReadyAt = Number(await viewer.getAttribute('data-three-ready-at'))
    expect(Number.isFinite(frameReadyAt)).toBe(true)
    expect(frameReadyAt).toBeGreaterThan(0)
    expect(glbResponses.length).toBeGreaterThan(0)
    expect(glbResponses.some((item) => item.bytes > 800_000)).toBe(true)
    const desktopMetrics = await page.evaluate(() => ({
      width: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      theme: document.documentElement.dataset.theme,
      locale: document.documentElement.lang,
      frameReadyAt: document.querySelector<HTMLElement>('.three-canvas')?.dataset.threeReadyAt,
    }))
    expect(desktopMetrics.documentWidth).toBe(desktopMetrics.width)
    expect(desktopMetrics.theme).toBe('dark')
    await page.screenshot({ path: testInfo.outputPath('bronze-ding-desktop-1440.png') })

    const startPath = page.getByTestId('start-observation-path')
    await expect(startPath).toContainText('开始观察')
    await startPath.press('Enter')
    const observationStatus = page.locator('.bronze-observation-invite__status')
    await expect(observationStatus).toContainText('从侧面')
    await page.waitForTimeout(750)
    const side = await sampleModel(page)
    await page.screenshot({ path: testInfo.outputPath('side-1440.png') })
    await viewer.focus()
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
    await expect(observationStatus).toContainText('第三只足露出来了')
    await expect(page.locator('.view-switcher [data-view="back"]')).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: testInfo.outputPath('back-1440.png') })
    checkPixels(side, await sampleModel(page))

    for (const input of ['key', 'mouse', 'wheel']) {
      await startPath.click()
      await expect(observationStatus).toContainText('从侧面转向背面')
      await page.waitForTimeout(850)
      if (input === 'key') await viewer.press('ArrowLeft')
      else {
        await page.mouse.move(720, 470)
        if (input === 'mouse') {
          await page.mouse.down()
          await page.mouse.move(790, 470, { steps: 4 })
          await page.mouse.up()
        } else await page.mouse.wheel(0, 80)
      }
      await expect(observationStatus).toContainText('镜头已停')
    }
    await startPath.click()
    await expect(observationStatus).toContainText('从侧面转向背面')
    await expect(observationStatus).toContainText('第三只足露出来了', { timeout: 12_000 })
    await expect(page.locator('.view-switcher [data-view="back"]')).toHaveAttribute('aria-pressed', 'true')
    const plates = page.getByTestId('bronze-observation-plates')
    await page.getByTestId('compare-observation').press('Space')
    await expect(plates.getByRole('heading')).toBeFocused()
    await expect(plates.getByRole('heading', { name: '两处视角，一次观察' })).toBeVisible()
    await expect(plates).toContainText('当前数字重制模型')
    await expect(plates.getByTestId('observation-plate-side').locator('img')).toHaveAttribute('src', /bronze-ding-side\.webp$/)
    await expect(plates.getByTestId('observation-plate-back').locator('img')).toHaveAttribute('src', /bronze-ding-back\.webp$/)
    await page.getByTestId('observation-plate-side').click()
    await expect(page.locator('.view-switcher [data-view="left"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(viewer).toBeFocused()
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    await page.getByTestId('compare-observation').click()
    await expect(page.getByTestId('observation-plate-back')).toBeInViewport()
    await page.getByTestId('observation-plate-back').click()
    await expect(page.locator('.view-switcher [data-view="back"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(observationStatus).toContainText('第三只足露出来了')
    await page.getByTestId('compare-observation').click()

    const journalButton = page.getByTestId('bronze-observation-journal')
    await journalButton.press('Enter')
    const journal = page.getByRole('dialog', { name: '河洛观展手账' })
    await expect(journal).toBeVisible()
    await expect(journal).toContainText('河洛青铜鼎')
    await expect(journal.locator('[data-testid="bookmark-note-input"]')).toHaveValue('侧面与背面：对照可见的鼎足，以及侧面视角中被器身遮挡的一足。')
    await page.keyboard.press('Escape')
    await expect(journal).toHaveCount(0)
    await expect(journalButton).toBeFocused()

    await writeFile(testInfo.outputPath('bronze-ding-desktop-runtime.json'), JSON.stringify({ ...desktopMetrics, glbResponses, initialThreeResources, activationToFrameMs: frameReadyAt - activation, interruptedBy: ['ArrowLeft', 'mouse', 'wheel'], finalView: 'back' }, null, 2))
    expect(pageErrors).toEqual([])
  })
})

test.describe('青铜鼎发现体验：390px 触控旋转接管', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'no-preference',
  })

  test('390px 低动效切换、触摸画布接管与移动模型加载', async ({ page }, testInfo) => {
    const pageErrors: string[] = []
    const glbBytes: number[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('response', (response) => {
      if (!/\.glb(?:\?|$)/i.test(response.url())) return
      const bytes = Number(response.headers()['content-length'])
      if (bytes > 0) glbBytes.push(bytes)
    })
    await page.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'en-US')
      localStorage.setItem('heluo.theme', 'light')
    })

    await page.goto('/')
    await page.locator('a.home-inline-link[href^="/exhibits/heluo-bronze-ding-3d"]').tap()
    await expect(page).toHaveURL(/\/exhibits\/heluo-bronze-ding-3d\?focus=/)
    expect(glbBytes).toHaveLength(0)
    const activation = await page.evaluate(() => performance.now())
    await page.locator('.viewer-poster-start').tap()
    await expect(page.locator('.exhibit-viewer-wrap')).toHaveAttribute('data-viewer-state', 'ready', { timeout: 45_000 })

    const canvas = page.locator('.three-canvas canvas')
    await expect(canvas).toHaveCount(1)
    expect(await canvas.evaluate((element) => getComputedStyle(element).touchAction)).toBe('pan-y')
    expect(glbBytes.some((bytes) => bytes < 1_000_000)).toBe(true)
    const dimensions = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }))
    expect(dimensions).toEqual({ width: 390, documentWidth: 390 })

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByTestId('start-observation-path').tap()
    const observationStatus = page.locator('.bronze-observation-invite__status')
    await expect(observationStatus).toContainText('Count the legs')
    const side = await sampleModel(page)
    await page.screenshot({ path: testInfo.outputPath('side-390.png') })
    await page.getByTestId('start-observation-path').tap()
    await expect(observationStatus).toContainText('hidden third leg')
    checkPixels(side, await sampleModel(page))
    await expect(page.locator('.view-switcher [data-view="back"]')).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({ path: testInfo.outputPath('bronze-ding-mobile-390-reduced-motion.png') })

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.getByTestId('start-observation-path').tap()
    await expect(observationStatus).toContainText('Watch for')
    const box = await canvas.boundingBox()
    expect(box).not.toBeNull()
    await page.touchscreen.tap(box!.x + box!.width / 2, box!.y + box!.height / 2)
    await expect(observationStatus).toContainText('Camera stopped.')
    const mobileRuntime = await page.evaluate(() => ({
      frameReadyAt: Number(document.querySelector<HTMLElement>('.three-canvas')?.dataset.threeReadyAt),
      touchAction: getComputedStyle(document.querySelector('.three-canvas canvas')!).touchAction,
      locale: document.documentElement.lang,
      theme: document.documentElement.dataset.theme,
    }))
    expect(mobileRuntime.frameReadyAt).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Side', exact: true }).tap()
    await page.waitForTimeout(750)
    for (const button of await page.getByTestId('bronze-observation-invite').getByRole('button').all()) {
      const bounds = await button.boundingBox()
      expect(Math.min(bounds!.width, bounds!.height)).toBeGreaterThanOrEqual(44)
    }
    const beforeZoom = await sampleModel(page)
    const session = await page.context().newCDPSession(page)
    for (const spread of [35, 43, 52, 60]) {
      await session.send('Input.dispatchTouchEvent', {
        type: spread === 35 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x: 195 - spread, y: 418, id: 1 }, { x: 195 + spread, y: 418, id: 2 }],
      })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    checkPixels(beforeZoom, await sampleModel(page))
    expect(await page.evaluate(() => visualViewport?.scale)).toBe(1)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 190, y: 530 }] })
    for (const y of [490, 450, 410, 360, 300]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 190, y }] })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50)
    await session.detach()
    await writeFile(testInfo.outputPath('bronze-ding-mobile-runtime.json'), JSON.stringify({ ...dimensions, ...mobileRuntime, activationToFrameMs: mobileRuntime.frameReadyAt - activation, glbBytes, reducedMotion: 'direct-to-back', input: 'touch-canvas' }, null, 2))
    expect(pageErrors).toEqual([])
  })
})

test('省流量首屏、GLB 加载失败、重试与中途丢失上下文', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', {
    configurable: true, value: { saveData: true, effectiveType: '2g' },
  }))
  const glb = /\.glb(?:\?|$)/i
  const responses: string[] = []
  page.on('request', request => { if (glb.test(request.url())) responses.push(request.url()) })
  await page.route(glb, route => route.abort('failed'))
  await page.goto('/exhibits/heluo-bronze-ding-3d')
  const start = page.locator('.viewer-poster-start')
  await expect(start).toBeVisible()
  expect(responses).toEqual([])
  await start.click()
  await expect(page.locator('.three-fallback')).toBeVisible()
  expect(responses.some(url => url.includes('mobile'))).toBe(true)
  await expect(page.getByTestId('observation-plate-side')).toHaveJSProperty('tagName', 'FIGURE')
  await page.unroute(glb)
  await page.locator('.three-fallback button').click()
  const action = page.getByTestId('start-observation-path')
  await expect(action).toBeVisible({ timeout: 45_000 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await action.click()
  await action.click()
  await page.locator('.three-canvas canvas').evaluate(el => {
    const gl = (el as HTMLCanvasElement).getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  })
  await expect(page.locator('.three-fallback')).toBeVisible()
  await expect(page.locator('.three-canvas canvas')).toHaveCount(0)
  await expect(page.getByTestId('observation-plate-back')).toHaveJSProperty('tagName', 'FIGURE')
  await page.locator('.three-fallback button').click()
  await expect(action).toContainText('开始观察', { timeout: 45_000 })
  await page.locator('.bronze-observation-invite__close').press('Enter')
  await expect(page.locator('.three-canvas')).toBeFocused()
})

test.describe('青铜鼎发现体验：320px 英文静态回退', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })

  test('禁用 WebGL 后仍能从首页阅读双视角图版并加入手账', async ({ page }, testInfo) => {
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    await page.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'en-US')
      localStorage.setItem('heluo.theme', 'light')
      localStorage.removeItem('heluo.curatorial.bookmarks.v1')
      Object.defineProperty(window, 'WebGLRenderingContext', { configurable: true, value: undefined })
    })

    await page.setViewportSize({ width: 320, height: 740 })
    await page.goto('/')
    const homeExhibitLink = page.locator('a.home-inline-link[href^="/exhibits/heluo-bronze-ding-3d"]')
    await expect(homeExhibitLink).toBeVisible()
    await homeExhibitLink.tap()
    await expect(page).toHaveURL(/\/exhibits\/heluo-bronze-ding-3d\?focus=/)
    const activateThreeD = page.locator('.viewer-poster-start')
    await expect(activateThreeD).toBeVisible({ timeout: 12_000 })
    await activateThreeD.click()
    await expect(page.locator('.three-fallback[role="alert"]')).toBeVisible()

    const plates = page.getByTestId('bronze-observation-plates')
    await plates.scrollIntoViewIfNeeded()
    await expect(plates.getByRole('heading', { name: 'Two views, one observation' })).toBeVisible()
    await expect(plates).toContainText('Digital reconstruction')
    await expect(plates.getByTestId('observation-plate-side').locator('img')).toHaveAttribute('src', /bronze-ding-side\.webp$/)
    await expect(plates.getByTestId('observation-plate-back').locator('img')).toHaveAttribute('src', /bronze-ding-back\.webp$/)
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.bronze-observation-plaque img')].every((img) => img.complete && img.naturalWidth > 0))).toBe(true)

    const dimensions = await page.evaluate(() => ({
      width: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      modelCanvasCount: document.querySelectorAll('.three-canvas canvas').length,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    }))
    expect(dimensions.width).toBe(320)
    expect(dimensions.documentWidth).toBe(320)
    expect(dimensions.modelCanvasCount).toBe(0)
    expect(dimensions.reducedMotion).toBe(true)
    await expect(page.locator('.skip-link')).not.toBeFocused()
    await page.screenshot({ path: testInfo.outputPath('bronze-ding-mobile-fallback-320.png') })

    await page.getByTestId('bronze-observation-journal').click()
    const journal = page.getByRole('dialog', { name: 'Curatorial Folio' })
    await expect(journal).toBeVisible()
    await expect(journal).toContainText('Heluo Bronze Ding')
    await page.keyboard.press('Escape')
    await expect(journal).toHaveCount(0)
    await testInfo.attach('bronze-ding-mobile-runtime.json', {
      contentType: 'application/json',
      body: JSON.stringify({ ...dimensions, webgl: 'disabled', locale: 'en-US', theme: 'light', result: 'static plates and folio available' }, null, 2),
    })
    expect(pageErrors).toEqual([])
  })
})
