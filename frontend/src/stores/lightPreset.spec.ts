import { describe, expect, it, vi } from 'vitest'
import { audioSystem } from '../lib/audioSystem'
import { LIGHT_PRESETS, parseLightPreset, useLightPreset } from './lightPreset'

describe('lightPreset store', () => {
  it('exposes the three curatorial lighting presets in order', () => {
    expect(LIGHT_PRESETS.map((item) => item.id)).toEqual(['daylight', 'spotlight', 'raking'])
  })

  it('migrates legacy storage values cleanly without breaking existing users', () => {
    expect(parseLightPreset('luoshui')).toBe('daylight')
    expect(parseLightPreset('celestial')).toBe('spotlight')
    expect(parseLightPreset('spotlight')).toBe('spotlight')
    expect(parseLightPreset('kintsugi')).toBe('raking')
    expect(parseLightPreset('raking')).toBe('raking')
    expect(parseLightPreset('daylight')).toBe('daylight')
    expect(parseLightPreset('unknown')).toBe('spotlight')
    expect(parseLightPreset(null)).toBe('spotlight')
  })

  it('syncs document dataset and audio theme shelf when switching presets', () => {
    const spy = vi.spyOn(audioSystem, 'setLightPresetAcoustic')
    const store = useLightPreset()

    store.setPreset('raking')
    expect(document.documentElement.dataset.lightPreset).toBe('raking')
    expect(spy).toHaveBeenCalledWith('raking')

    store.setPreset('daylight')
    expect(document.documentElement.dataset.lightPreset).toBe('daylight')
    expect(spy).toHaveBeenCalledWith('daylight')

    store.setPreset('spotlight')
    spy.mockRestore()
  })
})
