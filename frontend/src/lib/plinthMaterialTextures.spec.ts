import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import {
  createPlinthMaterialTextures,
  createSeededRandom,
  generateBasaltNoiseFields,
  generateContactAoField,
} from './plinthMaterialTextures'

describe('plinthMaterialTextures', () => {
  it('generates deterministic basalt noise and roughness fields bounded to matte museum range', () => {
    const r1 = createSeededRandom(42)
    const r2 = createSeededRandom(42)
    expect(r1()).toBe(r2())

    const first = generateBasaltNoiseFields(64, 19620281)
    const second = generateBasaltNoiseFields(64, 19620281)
    expect(first.bump).toEqual(second.bump)
    expect(first.roughness).toEqual(second.roughness)
    expect(first.bump.length).toBe(64 * 64 * 4)

    for (let i = 0; i < first.roughness.length; i += 4) {
      // Matte slate roughness >= ~0.80 (204)
      expect(first.roughness[i]).toBeGreaterThanOrEqual(200)
      expect(first.roughness[i + 3]).toBe(255)
    }
  })

  it('produces radial + tripod contact AO field with transparent edges and occluded foot pools', () => {
    const size = 64
    const field = generateContactAoField(size)
    expect(field.length).toBe(size * size * 4)
    // Corner pixel stays completely transparent
    expect(field[3]).toBe(0)
    // Center belly pixel has soft occlusion
    const centerIdx = ((size >> 1) * size + (size >> 1)) * 4
    expect(field[centerIdx + 3]).toBeGreaterThan(60)
    expect(field[centerIdx + 3]).toBeLessThan(200)
  })

  it('creates and disposes all three CanvasTextures cleanly', () => {
    const set = createPlinthMaterialTextures(THREE, { size: 32 })
    expect(set.bumpMap).toBeInstanceOf(THREE.CanvasTexture)
    expect(set.roughnessMap).toBeInstanceOf(THREE.CanvasTexture)
    expect(set.contactAoMap).toBeInstanceOf(THREE.CanvasTexture)
    expect(set.bumpMap.wrapS).toBe(THREE.RepeatWrapping)
    expect(set.contactAoMap.wrapS).toBe(THREE.ClampToEdgeWrapping)

    const dBump = vi.spyOn(set.bumpMap, 'dispose')
    const dRough = vi.spyOn(set.roughnessMap, 'dispose')
    const dAo = vi.spyOn(set.contactAoMap, 'dispose')

    set.dispose()
    set.dispose()
    expect(dBump).toHaveBeenCalledOnce()
    expect(dRough).toHaveBeenCalledOnce()
    expect(dAo).toHaveBeenCalledOnce()
  })
})
