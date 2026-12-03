import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'

const isVitest = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test'
const bootScriptPath = resolve(dirname(fileURLToPath(import.meta.url)), 'boot/theme-preload.js')

function mobileHomePreload(): Plugin {
  return {
    name: 'heluo-mobile-home-preload',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/boot-theme.js') return next()
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        res.end(readFileSync(bootScriptPath, 'utf8'))
      })
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle, chunk: entry }) {
        if (!bundle || !entry) return
        const home = Object.values(bundle).find(chunk => chunk.type === 'chunk'
          && chunk.facadeModuleId?.endsWith('/src/views/HomeView.vue'))
        if (!home || home.type !== 'chunk') return
        const scripts = new Set<string>([entry.fileName])
        const styles = new Set<string>()
        function visit(file: string) {
          if (scripts.has(file)) return
          const chunk = bundle?.[file]
          if (chunk?.type !== 'chunk') return
          scripts.add(file)
          chunk.viteMetadata?.importedCss.forEach(css => styles.add(css))
          chunk.imports.forEach(visit)
        }
        visit(home.fileName)
        scripts.delete(entry.fileName)
        const assets = [...[...scripts].map(file => [file, 'script']), ...[...styles].map(file => [file, 'style'])]
        const marker = '/* mobile-home-assets */ []'
        const bootTemplate = readFileSync(bootScriptPath, 'utf8')
        if (!bootTemplate.includes(marker)) throw new Error('Mobile homepage preload marker is missing')
        const source = bootTemplate.replace(marker, JSON.stringify(assets))
        const hash = createHash('sha256').update(source).digest('hex').slice(0, 8)
        const fileName = `assets/boot-theme-${hash}.js`
        bundle[fileName] = {
          type: 'asset',
          fileName,
          name: 'boot-theme.js',
          names: ['boot-theme.js'],
          originalFileName: 'boot/theme-preload.js',
          originalFileNames: ['boot/theme-preload.js'],
          needsCodeReference: false,
          source,
        }
        if (!html.includes('/boot-theme.js')) throw new Error('Boot script reference is missing in index.html')
        return html.replace('/boot-theme.js', `/${fileName}`)
      },
    },
  }
}

export default defineConfig({
  // JSDOM does not need Vite's production asset URL imports. Keeping the
  // transform disabled only in Vitest also lets view-level tests mount pages
  // that use root-relative public assets without asking Node to load them.
  plugins: [vue(isVitest ? { template: { transformAssetUrls: false } } : {}), mobileHomePreload()],
  server: {
    proxy: {
      '/api': process.env.MUSEUM_DEV_API_URL ?? 'http://localhost:8080',
      '/uploads': process.env.MUSEUM_DEV_API_URL ?? 'http://localhost:8080',
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['src/test/setup.ts'],
  },
})
