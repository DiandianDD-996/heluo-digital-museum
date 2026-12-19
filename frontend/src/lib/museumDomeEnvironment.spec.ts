import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import {
  DOME_PRESET_CONFIGS,
  bakeProceduralMuseumDomeEnvironment,
  buildMuseumDomeScene,
  loadMuseumEnvironmentWithFallback,
} from './museumDomeEnvironment'

describe('museumDomeEnvironment', () => {
  it('constructs a museum dome containing absorptive shell, overhead ring, strips, and bounce plate for each preset', () => {
    for (const preset of ['daylight', 'spotlight', 'raking'] as const) {
      for (const theme of ['light', 'dark'] as const) {
        const dome = buildMuseumDomeScene(THREE, preset, theme)
        const names: string[] = []
        dome.scene.traverse((obj) => { if (obj.name) names.push(obj.name) })
        expect(names).toContain('dome-absorptive-shell')
        expect(names).toContain('dome-overhead-softbox-ring')
        expect(names).toContain('dome-key-strip')
        expect(names).toContain('dome-cool-strip')
        expect(names).toContain('dome-rim-strip')
        expect(names).toContain('dome-bottom-bounce')
        expect(dome.config.environmentIntensity).toBe(DOME_PRESET_CONFIGS[preset][theme].environmentIntensity)
        dome.dispose()
      }
    }
  })

  it('drops key strip height lower in raking mode to graze reliefs', () => {
    const spotlight = buildMuseumDomeScene(THREE, 'spotlight', 'dark')
    const raking = buildMuseumDomeScene(THREE, 'raking', 'dark')
    const spotKey = spotlight.scene.getObjectByName('dome-key-strip')!
    const rakeKey = raking.scene.getObjectByName('dome-key-strip')!
    expect(rakeKey.position.y).toBeLessThan(spotKey.position.y)
    spotlight.dispose()
    raking.dispose()
  })

  it('bakes via PMREMGenerator and disposes both the render target and generator cleanly', () => {
    const targetDispose = vi.fn()
    const texture = new THREE.Texture()
    const fromSceneSpy = vi.spyOn(THREE.PMREMGenerator.prototype, 'fromScene').mockReturnValue({
      texture,
      dispose: targetDispose,
    } as unknown as THREE.WebGLRenderTarget)
    const pmremDisposeSpy = vi.spyOn(THREE.PMREMGenerator.prototype, 'dispose').mockImplementation(() => {})

    const result = bakeProceduralMuseumDomeEnvironment(THREE, {} as THREE.WebGLRenderer, 'spotlight', 'dark')
    expect(result.source).toBe('procedural')
    expect(result.texture).toBe(texture)
    expect(fromSceneSpy).toHaveBeenCalledOnce()
    expect(pmremDisposeSpy).toHaveBeenCalledOnce()

    result.dispose()
    result.dispose()
    expect(targetDispose).toHaveBeenCalledOnce()

    fromSceneSpy.mockRestore()
    pmremDisposeSpy.mockRestore()
    texture.dispose()
  })

  it('falls back seamlessly to procedural dome when hdrUrl is omitted or fails to load', async () => {
    const targetDispose = vi.fn()
    const texture = new THREE.Texture()
    const fromSceneSpy = vi.spyOn(THREE.PMREMGenerator.prototype, 'fromScene').mockReturnValue({
      texture,
      dispose: targetDispose,
    } as unknown as THREE.WebGLRenderTarget)
    const pmremDisposeSpy = vi.spyOn(THREE.PMREMGenerator.prototype, 'dispose').mockImplementation(() => {})

    const direct = await loadMuseumEnvironmentWithFallback(THREE, {} as THREE.WebGLRenderer, {
      preset: 'daylight',
      theme: 'light',
    })
    expect(direct.source).toBe('procedural')
    direct.dispose()

    const fallback = await loadMuseumEnvironmentWithFallback(THREE, {} as THREE.WebGLRenderer, {
      preset: 'raking',
      theme: 'dark',
      hdrUrl: '/nonexistent/does-not-exist.hdr',
    })
    expect(fallback.source).toBe('procedural')
    fallback.dispose()

    fromSceneSpy.mockRestore()
    pmremDisposeSpy.mockRestore()
    texture.dispose()
  })
})
