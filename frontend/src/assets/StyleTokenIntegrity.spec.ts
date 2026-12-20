/// <reference types="node" />

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function collectStyleAndVueFiles(dir: string): string[] {
  const entries = readdirSync(dir)
  const files: string[] = []
  for (const entry of entries) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) {
      files.push(...collectStyleAndVueFiles(full))
    } else if (entry.endsWith('.css') || entry.endsWith('.vue')) {
      files.push(full)
    }
  }
  return files
}

describe('Style token integrity & P0 shell layout guardrails (Track 1)', () => {
  it('has zero undefined CSS custom properties without fallback across src/**/*.{css,vue}', () => {
    const srcRoot = resolve(process.cwd(), 'src')
    const allFiles = collectStyleAndVueFiles(srcRoot)

    const tokenSources = [
      resolve(srcRoot, 'styles/01-tokens.css'),
      resolve(srcRoot, 'assets/luosheng-palette.css'),
      ...readdirSync(resolve(srcRoot, 'styles/admin'))
        .filter(name => name.endsWith('.css'))
        .map(name => resolve(srcRoot, 'styles/admin', name)),
    ]

    const globalDefinitions = new Set<string>()
    for (const filePath of tokenSources) {
      const content = readFileSync(filePath, 'utf8')
      for (const match of content.matchAll(/(?:^|[{;\n])\s*(--[a-zA-Z0-9_-]+)\s*:/gm)) {
        globalDefinitions.add(match[1]!)
      }
    }

    const undefinedUsages: string[] = []
    for (const filePath of allFiles) {
      const content = readFileSync(filePath, 'utf8')
      const localDefinitions = new Set(globalDefinitions)
      for (const match of content.matchAll(/(?:^|[{;\n])\s*(--[a-zA-Z0-9_-]+)\s*:/gm)) {
        localDefinitions.add(match[1]!)
      }

      const lines = content.split(/\r?\n/)
      lines.forEach((line, index) => {
        for (const match of line.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g)) {
          const token = match[1]!
          if (!localDefinitions.has(token)) {
            const rel = filePath.replace(`${srcRoot}\\`, '').replace(`${srcRoot}/`, '')
            undefinedUsages.push(`${rel}:${index + 1} -> ${token}`)
          }
        }
      })
    }

    expect(undefinedUsages).toEqual([])
  })

  it('isolates the shell yunlei pattern onto its own layer to prevent multi-gradient stretching', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/styles/05-shell.css'), 'utf8')
    expect(shell).toMatch(/\.app-shell\s*\{[^}]*background-image:\s*var\(--pattern-yunlei\);[^}]*background-repeat:\s*repeat;[^}]*background-size:\s*72px 72px;/s)
    expect(shell).toContain('.app-shell::before')
  })

  it('guards 1024px desktop header compactness and conditional floating guide clearance', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/styles/05-shell.css'), 'utf8')
    const home = readFileSync(resolve(process.cwd(), 'src/styles/routes/home.css'), 'utf8')
    const app = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
    const components = readFileSync(resolve(process.cwd(), 'src/styles/04-components.css'), 'utf8')

    expect(shell).toContain('@media (max-width: 1220px) and (min-width: 961px)')
    expect(shell).toContain('@media (max-width: 1120px) and (min-width: 961px)')
    expect(app).toContain('has-floating-guide')
    expect(shell).toContain('html.has-floating-guide .site-footer__bottom')
    expect(home).toContain(':global(html.has-floating-guide) .home-cover__ruler')
    expect(home).toContain('@media (max-width: 960px) and (min-width: 761px)')
    expect(components).toMatch(/\.museum-search-field__control\s*\{[^}]*min-height:\s*46px;\s*height:\s*auto;/s)
  })

  it('enforces >= 12px typography floor, accessible dark badges, 16px mobile inputs, and body font in admin headers (Track 2)', () => {
    const srcRoot = resolve(process.cwd(), 'src')
    const allFiles = collectStyleAndVueFiles(srcRoot)
    const lt12Re = /font-size:\s*(?:([0-9]|1[01])(?:\.[0-9]+)?px|0\.(?:[0-6]\d*|7(?:[0-4]\d*)?)rem)\b/
    const smallFonts: string[] = []
    for (const filePath of allFiles) {
      const content = readFileSync(filePath, 'utf8')
      content.split(/\r?\n/).forEach((line, index) => {
        if (lt12Re.test(line)) {
          const rel = filePath.replace(`${srcRoot}\\`, '').replace(`${srcRoot}/`, '')
          smallFonts.push(`${rel}:${index + 1} -> ${line.trim()}`)
        }
      })
    }
    expect(smallFonts).toEqual([])

    const baseCss = readFileSync(resolve(srcRoot, 'styles/02-reset-base.css'), 'utf8')
    expect(baseCss).not.toMatch(/html\s*\{[^}]*scroll-behavior:\s*smooth;/s)
    expect(baseCss).toContain('border: 1px solid var(--border-control);')
    expect(baseCss).toContain('font-size: max(16px, 1rem);')
    expect(baseCss).toMatch(/\.tabular-nums\s*\{\s*font-variant-numeric:\s*tabular-nums;\s*\}/)

    const themePreload = readFileSync(resolve(process.cwd(), 'boot/theme-preload.js'), 'utf8')
    const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    const themeStore = readFileSync(resolve(srcRoot, 'stores/theme.ts'), 'utf8')
    expect(indexHtml).toContain('data-theme="dark"')
    expect(indexHtml).toContain('content="#0c1015"')
    expect(themePreload).toContain("theme === 'dark' ? '#0c1015' : '#f9f6f0'")
    expect(themeStore).toContain("theme === 'dark' ? '#0c1015' : '#f9f6f0'")

    const adminDir = resolve(srcRoot, 'styles/admin')
    for (const file of readdirSync(adminDir).filter(name => name.endsWith('.css'))) {
      const css = readFileSync(resolve(adminDir, file), 'utf8')
      expect(css).not.toContain('var(--font-display)')
    }

    const adminTokensCss = readFileSync(resolve(adminDir, 'tokens-and-shell.css'), 'utf8')
    expect(adminTokensCss).toContain('.admin-workspace :is(h1, h2, h3, .font-display)')

    const subsetBytes = statSync(resolve(srcRoot, 'assets/fonts/heluo-display-semibold-subset.woff2')).size
    expect(subsetBytes).toBeGreaterThan(75_000)
    expect(subsetBytes).toBeLessThanOrEqual(120_000)
  })
})
