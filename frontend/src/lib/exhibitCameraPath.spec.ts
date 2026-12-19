import { describe, expect, it } from 'vitest'
import sourcePath from './exhibit-data/heluoDingObservationPath.json'
import {
  parseExhibitObservationPath,
  observedExhibitView,
  sampleExhibitObservationPath,
} from './exhibitCameraPath'

describe('exhibit observation camera path', () => {
  it('treats both sides of the azimuth seam as back but excludes oblique and overhead angles', () => {
    for (const sign of [-1, 1]) {
      expect(observedExhibitView(sign * (Math.PI + .15), Math.PI / 2)).toBe('back')
      expect(observedExhibitView(sign * (Math.PI - .17), Math.PI / 2)).toBeUndefined()
      expect(observedExhibitView(sign * Math.PI, 1.1)).toBeUndefined()
      expect(observedExhibitView(sign * Math.PI, .1)).toBe('top')
    }
    expect(observedExhibitView(-Math.PI / 2, Math.PI / 2)).toBe('left')
    expect(observedExhibitView(Math.PI / 2, Math.PI / 2)).toBe('right')
  })
  it('accepts the Blender-exported side, reveal, and back poses', () => {
    expect(parseExhibitObservationPath(sourcePath)?.frames.map((pose) => pose.id)).toEqual([
      'side',
      'reveal',
      'back',
    ])
  })

  it('holds the authored endpoint poses and eases through the reveal stop', () => {
    const path = parseExhibitObservationPath(sourcePath)
    expect(path).not.toBeNull()
    if (!path) return
    expect(sampleExhibitObservationPath(path, 0).camera).toEqual(path.frames[0].camera)
    expect(sampleExhibitObservationPath(path, path.durationMs).camera).toEqual(path.frames[2].camera)
    expect(sampleExhibitObservationPath(path, path.frames[1].timeMs).camera).toEqual(path.frames[1].camera)
    expect(sampleExhibitObservationPath(path, -100).camera).toEqual(path.frames[0].camera)
    expect(sampleExhibitObservationPath(path, path.durationMs + 100).camera).toEqual(path.frames[2].camera)
  })

  it('rejects unknown axes, non-finite coordinates, reordered poses, and invalid durations', () => {
    expect(parseExhibitObservationPath({ ...sourcePath, coordinateSystem: 'blender-z-up' })).toBeNull()

    const nonFinite = structuredClone(sourcePath)
    nonFinite.frames[1].camera[0] = Number.NaN
    expect(parseExhibitObservationPath(nonFinite)).toBeNull()

    const reordered = structuredClone(sourcePath)
    ;[reordered.frames[0], reordered.frames[1]] = [reordered.frames[1], reordered.frames[0]]
    expect(parseExhibitObservationPath(reordered)).toBeNull()

    expect(parseExhibitObservationPath({ ...sourcePath, durationMs: 61_000 })).toBeNull()
    expect(parseExhibitObservationPath({ ...sourcePath, sourceMaster: 'unrelated.blend' })).toBeNull()
    expect(parseExhibitObservationPath({ ...sourcePath, fps: Number.POSITIVE_INFINITY })).toBeNull()
    expect(parseExhibitObservationPath({ ...sourcePath, fps: 50 })).toBeNull()
    const outOfBounds = structuredClone(sourcePath)
    outOfBounds.frames[1].camera[0] = 200
    expect(parseExhibitObservationPath(outOfBounds)).toBeNull()
  })
})
