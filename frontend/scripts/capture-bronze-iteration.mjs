/**
 * Multi-angle real-browser visual QA capture script for the 10-round
 * Bronze Ding geometry & metallic PBR self-iteration.
 *
 * Usage:
 *   node frontend/scripts/capture-bronze-iteration.mjs --round r0 --url http://127.0.0.1:4193/exhibits/heluo-bronze-ding-3d
 *   node frontend/scripts/capture-bronze-iteration.mjs --round r1 --url http://127.0.0.1:4193/exhibits/heluo-bronze-ding-3d --model /media/models/heluo-bronze-ding-v6.0.glb
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

function getArg(name, fallback = '') {
  const idx = process.argv.indexOf(`--${name}`)
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback
}

const round = getArg('round', 'r0')
const targetUrl = getArg('url', 'http://127.0.0.1:4192/exhibits/heluo-bronze-ding-3d')
const overrideModel = getArg('model', '')
const outRoot = resolve(process.cwd(), 'artifacts/bronze-ding-10-rounds', round)
mkdirSync(outRoot, { recursive: true })

async function waitFrames(page, count = 6) {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(() => r()))
    }
  }, count)
}

async function setTheme(page, theme) {
  await page.evaluate((t) => {
    localStorage.setItem('heluo-theme', t)
    document.documentElement.dataset.theme = t
    window.dispatchEvent(new CustomEvent('heluo:theme-change', { detail: { theme: t } }))
  }, theme)
  await waitFrames(page, 8)
}

async function clickPreset(page, presetId) {
  const btn = page.locator(`[data-light-option="${presetId}"]`).first()
  if (await btn.count()) {
    await btn.click()
    await waitFrames(page, 12)
  }
}

async function dismissHelperOverlays(page) {
  const closeBtns = page.locator('button[aria-label*="关闭"], button[aria-label*="收起"], button[aria-label*="Dismiss"], button[aria-label*="Close"]')
  const count = await closeBtns.count()
  for (let i = 0; i < count; i++) {
    const b = closeBtns.nth(i)
    if (await b.isVisible().catch(() => false)) {
      await b.click().catch(() => {})
    }
  }
  await waitFrames(page, 4)
}

async function dragOrbit(page, dx, dy, steps = 16) {
  const canvas = page.locator('canvas').first()
  const box = await canvas.boundingBox()
  if (!box) return
  const sx = box.x + box.width * 0.5
  const sy = box.y + box.height * 0.5
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx + dx, sy + dy, { steps })
  await page.mouse.up()
  await waitFrames(page, 12)
}

async function zoomSteps(page, count, direction = 'in') {
  const selector = direction === 'in'
    ? 'button[aria-label*="放大"], button:has-text("+"), button:has-text("＋")'
    : 'button[aria-label*="缩小"], button:has-text("-"), button:has-text("−")'
  const btn = page.locator('.exhibit-dock').locator(selector).first()
  for (let i = 0; i < count; i++) {
    if (await btn.count()) {
      await btn.click()
      await waitFrames(page, 5)
    }
  }
  await waitFrames(page, 10)
}

async function resetFrontView(page) {
  const frontBtn = page.locator('.exhibit-dock button', { hasText: '正面' }).first()
  if (await frontBtn.count()) {
    await frontBtn.click()
    await page.waitForTimeout(680)
    await waitFrames(page, 10)
  }
}

const chromePath = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((p) => existsSync(p))

const browser = await chromium.launch({
  headless: true,
  ...(chromePath ? { executablePath: chromePath } : {}),
  args: [
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ],
})

const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
})

const page = await context.newPage()
const consoleErrors = []
const failedRequests = []
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => consoleErrors.push(String(err)))
page.on('response', (res) => {
  if (res.status() >= 400 && !res.url().includes('favicon')) {
    failedRequests.push(`${res.status()} ${res.url()}`)
  }
})

// Optionally redirect model_url in API payload for rapid iteration without rebuilding backend JAR
if (overrideModel) {
  await page.route('**/api/v1/exhibits/*', async (route) => {
    const res = await route.fetch()
    const json = await res.json()
    if (json?.data?.modelUrl) {
      json.data.modelUrl = overrideModel
    }
    await route.fulfill({ status: res.status(), headers: res.headers(), body: JSON.stringify(json) })
  })
}

await page.addInitScript(() => {
  localStorage.setItem('heluo-theme', 'dark')
})

await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 })
await page.waitForSelector('.exhibit-scene, [data-three-ready="true"], button', { timeout: 20000 })
await page.waitForTimeout(600)

// Click enter 3D if poster is active
const enterBtn = page.locator('button', { hasText: /进入互动|3D|进入 3D/ }).first()
if (await enterBtn.isVisible().catch(() => false)) {
  await enterBtn.click()
}

await page.waitForSelector('[data-three-ready="true"]', { timeout: 60000 })
await page.waitForTimeout(900)
await waitFrames(page, 12)

const telemetry = await page.evaluate(() => {
  const host = document.querySelector('[data-three-ready="true"]')
  const canvas = host?.querySelector('canvas')
  let glRenderer = 'unknown'
  try {
    const probe = document.createElement('canvas')
    const gl = probe.getContext('webgl2') || probe.getContext('webgl')
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
    glRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl?.getParameter(gl.RENDERER))
  } catch {}
  return {
    glRenderer,
    quality: host?.dataset.quality,
    toneMapping: host?.dataset.toneMapping,
    lightPreset: host?.dataset.lightPreset,
    environmentSource: host?.dataset.environmentSource,
    renderDrawCalls: Number(host?.dataset.renderDrawCalls || 0),
    renderSubmitMs: Number(host?.dataset.renderSubmitMs || 0),
    renderGeometries: Number(host?.dataset.renderGeometries || 0),
    renderTextures: Number(host?.dataset.renderTextures || 0),
    canvasWidth: canvas?.width || 0,
    canvasHeight: canvas?.height || 0,
  }
})

// 1. Dark Spotlight Front (matching user's reference shot)
await setTheme(page, 'dark')
await clickPreset(page, 'spotlight')
await resetFrontView(page)
await page.screenshot({ path: resolve(outRoot, '01-dark-spotlight-front.png') })

// Dismiss overlays for clean close-up inspections
await dismissHelperOverlays(page)

// 2. Dark Spotlight Motif Close-up (center taotie relief & flange)
await zoomSteps(page, 4, 'in')
await dragOrbit(page, 0, -28, 10)
await page.screenshot({ path: resolve(outRoot, '02-dark-motif-closeup.png') })

// 3. Dark Raking Light 45-degree Close-up (relief grazing highlights & metal specular ribbon)
await clickPreset(page, 'raking')
await resetFrontView(page)
await dragOrbit(page, -145, -18, 18)
await zoomSteps(page, 3, 'in')
await page.screenshot({ path: resolve(outRoot, '03-dark-raking-45deg.png') })

// 4. Light Theme Daylight Front
await setTheme(page, 'light')
await clickPreset(page, 'daylight')
await resetFrontView(page)
await page.screenshot({ path: resolve(outRoot, '04-light-daylight-front.png') })

// 5. Dark Spotlight Ear & Rim Elevated 3/4 Close-up
await setTheme(page, 'dark')
await clickPreset(page, 'spotlight')
await resetFrontView(page)
await dragOrbit(page, 110, 140, 18)
await zoomSteps(page, 3, 'in')
await page.screenshot({ path: resolve(outRoot, '05-dark-rim-ear-top.png') })

const report = {
  round,
  timestamp: new Date().toISOString(),
  targetUrl,
  overrideModel: overrideModel || '(server default)',
  telemetry,
  consoleErrors,
  failedRequests,
}
writeFileSync(resolve(outRoot, 'capture-report.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))

await browser.close()
if (consoleErrors.length > 0 || failedRequests.length > 0) {
  process.exitCode = 1
}
