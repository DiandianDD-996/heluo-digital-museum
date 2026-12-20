import { describe, expect, it } from 'vitest'
import { resolveScrollytellingFocalPoint } from './scrollytellingFocalMap'

describe('scrollytellingFocalMap', () => {
  it('returns curated focal steps for key artifacts and clamps out-of-range indices', () => {
    const first = resolveScrollytellingFocalPoint('heluo-bronze-ding', 0)
    expect(first.scale).toBe(1)
    expect(first.captionZh).toContain('全器轮廓')

    const motif = resolveScrollytellingFocalPoint('heluo-bronze-ding', 2)
    expect(motif.scale).toBeGreaterThan(1.3)
    expect(motif.captionEn).toContain('Taotie')

    const clampedHigh = resolveScrollytellingFocalPoint('heluo-bronze-ding', 99)
    expect(clampedHigh.originY).toBe(78)

    const clampedLow = resolveScrollytellingFocalPoint('heluo-bronze-ding', -3)
    expect(clampedLow).toEqual(first)
  })

  it('falls back gracefully for arbitrary article or artifact slugs', () => {
    const fallback = resolveScrollytellingFocalPoint('some-future-feature-article', 1)
    expect(fallback.scale).toBeGreaterThan(1)
    expect(fallback.captionZh.length).toBeGreaterThan(0)
    expect(fallback.captionEn.length).toBeGreaterThan(0)
  })
})
