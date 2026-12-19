import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'

const localChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const auditDir = resolve(process.cwd(), '../artifacts/av-visual-audit/round-3')

test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    ...(existsSync(localChrome) ? { executablePath: localChrome } : {}),
    args: ['--enable-unsafe-swiftshader'],
  },
})

test.describe('全量视听跃升（P0+P1+P2）：桌面端全链路实机验收', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('首页锚点、3D AgX三档打光与全景纹饰点云、策展字幕、石板离线法线与文物推镜', async ({ page }) => {
    await mkdir(auditDir, { recursive: true })
    const pageErrors: string[] = []
    const stoneMapResponses: Array<{ url: string; status: number }> = []
    const r5MusicResponses: Array<{ url: string; status: number }> = []

    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      const url = res.url()
      if (/\/media\/exhibits\/stone\/river-map-stone-(normal|relief-ao)\.webp/i.test(url)) {
        stoneMapResponses.push({ url: new URL(url).pathname, status: res.status() })
      }
      if (/\/media\/audio\/music-r5\/[a-z]+-r5\.m4a/i.test(url)) {
        r5MusicResponses.push({ url: new URL(url).pathname, status: res.status() })
      }
    })

    await page.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'zh-CN')
      localStorage.setItem('heluo.theme', 'dark')
      localStorage.removeItem('museum-audio-enabled')
      localStorage.removeItem('museum-audio-room-tone')
      localStorage.removeItem('heluo.lightPreset')
    })

    // 1. 首页默认静音 + LCP 后天窗丁达尔光束 + 合法手势开启声景锚点
    await page.goto('/')
    await expect(page.locator('#home-title')).toBeVisible()
    await expect(page.getByTestId('home-tyndall-beam')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(900)
    await page.screenshot({ path: resolve(auditDir, '01-home-dark-1440.png') })

    // 切换浅色主题并等待过渡完成后实拍首页
    await page.locator('.theme-toggle').click()
    await page.waitForTimeout(850)
    await page.screenshot({ path: resolve(auditDir, '02-home-light-1440.png') })

    // 切回深色并通过声律尺合法手势开启声景
    await page.locator('.theme-toggle').click()
    await page.waitForTimeout(850)
    const rulerTrigger = page.getByTestId('acoustic-ruler-trigger')
    await expect(rulerTrigger).toBeVisible()
    await rulerTrigger.click()
    await expect.poll(() => r5MusicResponses.some((r) => r.url.endsWith('/home-r5.m4a') && (r.status === 200 || r.status === 206)), { timeout: 10_000 }).toBe(true)

    // 打开顶部声音面板验证新增「展厅底噪」独立开关
    await page.locator('.audio-toggle').click()
    const roomToneCheckbox = page.locator('#audio-room-tone-checkbox')
    await expect(roomToneCheckbox).toBeVisible()
    await expect(roomToneCheckbox).toBeChecked()
    await roomToneCheckbox.click()
    await expect(roomToneCheckbox).not.toBeChecked()
    await roomToneCheckbox.click()
    await expect(roomToneCheckbox).toBeChecked()
    await page.keyboard.press('Escape')

    // 2. 青铜鼎展厅：海报态微循环视频 -> 进入互动 3D (AgX) -> 3档打光 -> 正面全景纹饰点云 -> 策展字幕条 -> 高清对照图版
    await page.goto('/exhibits/heluo-bronze-ding-3d?focus=motif')
    await expect(page.locator('.viewer-poster-start')).toBeVisible()
    await expect(page.getByTestId('bronze-poster-loop')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(700)
    await page.screenshot({ path: resolve(auditDir, '03-bronze-poster-dark-1440.png') })

    await page.locator('.viewer-poster-start').click()
    await expect(page.locator('.exhibit-viewer-wrap')).toHaveAttribute('data-viewer-state', 'ready', { timeout: 45_000 })
    // 切到正面全景视角以检视整体鼎身、三足与底座 Contact AO
    await page.locator('.view-switcher [data-view="front"]').click()
    await page.waitForTimeout(1000)

    const lightGroup = page.getByTestId('curatorial-light-presets')
    await expect(lightGroup).toBeVisible()
    await page.screenshot({ path: resolve(auditDir, '04-bronze-dark-spotlight-1440.png') })

    await lightGroup.locator('[data-light-option="raking"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-light-preset', 'raking')
    await expect(page.locator('.three-canvas')).toHaveAttribute('data-light-preset', 'raking')
    await page.waitForTimeout(450)
    await page.screenshot({ path: resolve(auditDir, '05-bronze-dark-raking-1440.png') })

    await lightGroup.locator('[data-light-option="daylight"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-light-preset', 'daylight')
    await page.waitForTimeout(450)
    await page.screenshot({ path: resolve(auditDir, '06-bronze-dark-daylight-1440.png') })

    // 浅色主题青铜鼎全景实拍（检验提亮后的 AgX 曝光与三足 Contact AO）
    await page.locator('.theme-toggle').click()
    await page.waitForTimeout(850)
    await page.screenshot({ path: resolve(auditDir, '07-bronze-light-daylight-1440.png') })
    await lightGroup.locator('[data-light-option="spotlight"]').click()
    await page.waitForTimeout(450)
    await page.screenshot({ path: resolve(auditDir, '08-bronze-light-spotlight-1440.png') })

    // 切回深色测试正面全景真实纹饰点云 + 22K错金曲率亮线
    await page.locator('.theme-toggle').click()
    await page.waitForTimeout(850)
    await page.evaluate(() => window.scrollTo(0, 0))
    const pointsBtn = page.locator('.dock-mode-switch button').nth(1)
    await pointsBtn.click()
    await expect(page.locator('.exhibit-scene')).toHaveAttribute('data-display-mode', 'points', { timeout: 25_000 })
    // 等待点云 1.8s 聚拢过渡完全落定
    await page.waitForTimeout(2300)
    await page.screenshot({ path: resolve(auditDir, '09-bronze-pointcloud-full-1440.png') })

    // 返回实体并开启策展字幕导览条，验证 caption-only 暂停与继续状态机
    await page.locator('.dock-mode-switch button').nth(0).click()
    await expect(page.locator('.exhibit-scene')).toHaveAttribute('data-display-mode', 'solid')
    await page.waitForTimeout(1000)
    await page.getByTestId('toggle-narration-guide').click()
    const narrationBar = page.getByTestId('narration-caption-bar')
    await expect(narrationBar).toBeVisible()
    await expect(page.getByTestId('narration-caption-text')).toContainText(/侧面|青铜鼎/)
    await expect(page.getByTestId('narration-toggle-btn')).toContainText('暂停')
    await page.waitForTimeout(300)
    await page.screenshot({ path: resolve(auditDir, '10-bronze-narration-bar-1440.png') })

    await page.getByTestId('narration-toggle-btn').click()
    await expect(narrationBar).toHaveAttribute('data-narration-state', 'paused')
    await expect(page.getByTestId('narration-toggle-btn')).toContainText('继续')
    await page.getByTestId('narration-toggle-btn').click()
    await expect(narrationBar).toHaveAttribute('data-narration-state', 'caption-only')
    await page.getByTestId('narration-close-btn').click()
    await expect(narrationBar).toHaveCount(0)

    // 下滑拍摄高清对照图版
    const plates = page.getByTestId('bronze-observation-plates')
    await plates.scrollIntoViewIfNeeded()
    await page.waitForTimeout(450)
    await page.screenshot({ path: resolve(auditDir, '11-bronze-plates-1440.png') })

    // 3. 图纹石板展厅：离线法线/AO贴图 + 乌金墨拓 + 2.4x 放大镜 + 石板字幕
    await page.goto('/exhibits/river-map-stone-raking')
    await expect(page.locator('.exhibit-viewer-wrap')).toHaveAttribute('data-viewer-state', 'ready', { timeout: 30_000 })
    await page.waitForTimeout(700)
    expect(stoneMapResponses.length).toBeGreaterThanOrEqual(2)
    expect(stoneMapResponses.every((item) => item.status === 200)).toBe(true)
    await page.screenshot({ path: resolve(auditDir, '12-stone-raking-baked-1440.png') })

    // 切换乌金墨拓模式
    await page.locator('.dock-mode-switch button').nth(1).click()
    await expect(page.locator('.exhibit-scene')).toHaveAttribute('data-display-mode', 'points')
    await page.waitForTimeout(550)
    await page.screenshot({ path: resolve(auditDir, '13-stone-rubbing-baked-1440.png') })

    // 开启石板策展字幕并核验不遮挡底部光学罗盘条
    await page.getByTestId('toggle-narration-guide').click()
    await expect(page.getByTestId('narration-caption-bar')).toBeVisible()
    await expect(page.getByTestId('narration-caption-text')).toContainText(/石板|斜掠|原创/)
    await page.waitForTimeout(300)
    await page.screenshot({ path: resolve(auditDir, '13b-stone-narration-clear-1440.png') })
    await page.getByTestId('narration-close-btn').click()

    // 4. 重点文物详情页：黄铜放大镜 + 文物内联策展字幕 + 长文 Scrollytelling 焦框
    await page.goto('/artifacts/heluo-bronze-ding')
    await expect(page.locator('.detail-header')).toBeVisible()
    await expect(page.locator('.loupe-stage__img')).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.loupe-stage__img')
      return Boolean(img && img.complete && img.naturalWidth > 0)
    })).toBe(true)
    await expect(page.getByTestId('narration-caption-bar')).toBeVisible()
    await page.getByTestId('narration-toggle-btn').click()
    await expect(page.getByTestId('narration-caption-text')).toContainText(/克利夫兰|数字青铜鼎/)
    // 悬停触发 2.5x 黄铜游标微距镜
    const stageBox = await page.getByTestId('artifact-loupe-stage').boundingBox()
    if (stageBox) {
      await page.mouse.move(stageBox.x + stageBox.width * 0.52, stageBox.y + stageBox.height * 0.46)
      await page.waitForTimeout(250)
    }
    await page.screenshot({ path: resolve(auditDir, '14-artifact-detail-loupe-1440.png') })

    const lens = page.getByTestId('detail-scrollytelling-lens')
    if (await lens.count() > 0) {
      await lens.scrollIntoViewIfNeeded()
      await page.waitForTimeout(350)
      const secondHeading = page.locator('.detail-content h2').nth(1)
      if (await secondHeading.count() > 0) {
        await secondHeading.scrollIntoViewIfNeeded()
        await page.waitForTimeout(450)
      }
      await page.screenshot({ path: resolve(auditDir, '15-artifact-scrollytelling-1440.png') })
    }

    expect(pageErrors).toEqual([])
  })
})

test.describe('全量视听跃升：390px 移动端与减弱动效护栏', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  })

  test('移动端零溢出、跳过桌面微循环视频与丁达尔光束、降级正常', async ({ page }) => {
    await mkdir(auditDir, { recursive: true })
    const pageErrors: string[] = []
    const videoRequests: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('request', (req) => {
      if (/bronze-ding-poster-loop\.mp4/i.test(req.url())) videoRequests.push(req.url())
    })

    await page.addInitScript(() => {
      localStorage.setItem('heluo.locale', 'zh-CN')
      localStorage.setItem('heluo.theme', 'light')
    })

    await page.goto('/')
    await expect(page.locator('#home-title')).toBeVisible()
    await expect(page.getByTestId('home-tyndall-beam')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.screenshot({ path: resolve(auditDir, '16-home-light-mobile-390.png') })

    await page.goto('/exhibits/heluo-bronze-ding-3d')
    await expect(page.locator('.viewer-poster-start')).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.three-fallback--activation > img')
      return Boolean(img && img.complete && img.naturalWidth > 0)
    })).toBe(true)
    await expect(page.getByTestId('bronze-poster-loop')).toHaveCount(0)
    expect(videoRequests).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.screenshot({ path: resolve(auditDir, '17-bronze-poster-mobile-390.png') })

    await page.locator('.viewer-poster-start').tap()
    await expect(page.locator('.exhibit-viewer-wrap')).toHaveAttribute('data-viewer-state', 'ready', { timeout: 45_000 })
    await page.waitForTimeout(600)
    await page.screenshot({ path: resolve(auditDir, '18-bronze-3d-mobile-390.png') })

    await page.goto('/artifacts/heluo-bronze-ding')
    await expect(page.locator('.detail-header')).toBeVisible()
    await expect(page.locator('.loupe-stage__img')).toBeVisible()
    await expect.poll(() => page.evaluate(() => {
      const img = document.querySelector<HTMLImageElement>('.loupe-stage__img')
      return Boolean(img && img.complete && img.naturalWidth > 0)
    })).toBe(true)
    await expect(page.getByTestId('narration-caption-bar')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.screenshot({ path: resolve(auditDir, '19-artifact-mobile-390.png') })

    expect(pageErrors).toEqual([])
  })
})
