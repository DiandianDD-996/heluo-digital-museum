import type { CanvasTexture } from 'three'

export interface PlinthTextureSet {
  bumpMap: CanvasTexture
  roughnessMap: CanvasTexture
  contactAoMap: CanvasTexture
  dispose: () => void
}

export interface PlinthTextureOptions {
  /** Offscreen canvas resolution (plan specifies 256×256). */
  size?: number
  /** Deterministic PRNG seed so textures remain identical across renders. */
  seed?: number
  /** Tripod contact lobes in normalized plane coordinates (angleRad, radiusNorm). */
  tripodLobes?: ReadonlyArray<{ angleRad: number; radiusNorm: number; spread?: number; strength?: number }>
}

/** Deterministic Mulberry32 PRNG — avoids Math.random flicker and keeps unit tests reproducible. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createCanvas2D(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = canvas.getContext('2d')
  } catch {
    ctx = null
  }
  return { canvas, ctx }
}

/**
 * Generates seamless tileable basalt / dark-limestone grain height & roughness values.
 * Returns normalized 0..1 buffers suitable for both Canvas2D upload and headless inspection.
 */
export function generateBasaltNoiseFields(size = 256, seed = 19620281): {
  bump: Uint8ClampedArray
  roughness: Uint8ClampedArray
} {
  const rand = createSeededRandom(seed)
  const cellCount = 16
  const lattice = new Float32Array(cellCount * cellCount)
  for (let i = 0; i < lattice.length; i += 1) lattice[i] = rand()

  const samplePeriodic = (u: number, v: number, freq: number): number => {
    const x = ((u * freq) % cellCount + cellCount) % cellCount
    const y = ((v * freq) % cellCount + cellCount) % cellCount
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const x1 = (x0 + 1) % cellCount
    const y1 = (y0 + 1) % cellCount
    const fx = x - x0
    const fy = y - y0
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    const n00 = lattice[y0 * cellCount + x0] ?? 0.5
    const n10 = lattice[y0 * cellCount + x1] ?? 0.5
    const n01 = lattice[y1 * cellCount + x0] ?? 0.5
    const n11 = lattice[y1 * cellCount + x1] ?? 0.5
    const top = n00 + (n10 - n00) * sx
    const bottom = n01 + (n11 - n01) * sx
    return top + (bottom - top) * sy
  }

  const pixelCount = size * size
  const bump = new Uint8ClampedArray(pixelCount * 4)
  const roughness = new Uint8ClampedArray(pixelCount * 4)

  for (let y = 0; y < size; y += 1) {
    const v = y / size
    for (let x = 0; x < size; x += 1) {
      const u = x / size
      // Three-octave periodic mineral strata + fine basalt speckle (subtle so vessel leads)
      const coarse = samplePeriodic(u, v, 2)
      const medium = samplePeriodic(u + 0.37, v + 0.19, 6)
      const fine = rand()
      // Faint horizontal honed-slate brushing
      const brush = samplePeriodic(u * 0.25, v * 1.5, 4)

      const heightNorm = Math.min(1, Math.max(0, coarse * 0.36 + medium * 0.28 + brush * 0.14 + fine * 0.22))
      const bumpVal = Math.round(92 + heightNorm * 72) // restrained tactile grain

      // Roughness kept strictly matte (0.82 .. 0.96 -> 209 .. 245) so bronze holds contrast
      const roughNorm = Math.min(1, Math.max(0, 0.82 + (1 - heightNorm) * 0.14 + (rand() - 0.5) * 0.03))
      const roughVal = Math.round(roughNorm * 255)

      const idx = (y * size + x) * 4
      bump[idx] = bumpVal
      bump[idx + 1] = bumpVal
      bump[idx + 2] = bumpVal
      bump[idx + 3] = 255

      roughness[idx] = roughVal
      roughness[idx + 1] = roughVal
      roughness[idx + 2] = roughVal
      roughness[idx + 3] = 255
    }
  }
  return { bump, roughness }
}

/**
 * Generates a soft radial + tripod-foot composite contact AO alpha mask (256×256).
 * Color channels remain obsidian ink; alpha encodes grounded occlusion strength.
 */
export function generateContactAoField(
  size = 256,
  tripodLobes: ReadonlyArray<{ angleRad: number; radiusNorm: number; spread?: number; strength?: number }> = [
    // Aligned with bronze ding geometry: two front legs (left/right) and one rear-center leg
    { angleRad: -Math.PI / 2, radiusNorm: 0.32, spread: 0.16, strength: 0.68 },
    { angleRad: -Math.PI / 2 + (Math.PI * 2) / 3, radiusNorm: 0.32, spread: 0.16, strength: 0.68 },
    { angleRad: -Math.PI / 2 + (Math.PI * 4) / 3, radiusNorm: 0.32, spread: 0.16, strength: 0.68 },
  ],
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1)) * 2 - 1
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1
      const r = Math.hypot(nx, ny)
      // Broad ambient vessel shadow underneath the belly
      const radialFalloff = r < 0.92 ? Math.exp(-r * r * 3.1) * 0.44 : 0
      const edgeFade = r < 0.98 ? Math.max(0, Math.min(1, (0.98 - r) / 0.22)) : 0
      let occlusion = radialFalloff * edgeFade

      // Three crisp soft-edged tripod foot contact pools
      for (const lobe of tripodLobes) {
        const lx = Math.cos(lobe.angleRad) * (lobe.radiusNorm * 2)
        const ly = Math.sin(lobe.angleRad) * (lobe.radiusNorm * 2)
        const spread = lobe.spread ?? 0.14
        const strength = lobe.strength ?? 0.72
        const dx = nx - lx
        const dy = ny - ly
        const d2 = (dx * dx + dy * dy) / (spread * spread)
        occlusion = Math.max(occlusion, Math.exp(-d2) * strength * edgeFade)
      }

      const alpha = Math.round(Math.min(1, Math.max(0, occlusion)) * 255)
      const idx = (y * size + x) * 4
      // Deep cool-obsidian contact ink (matches Heluo Editorial 3.0 dark/light plinth neutrality)
      data[idx] = 8
      data[idx + 1] = 10
      data[idx + 2] = 13
      data[idx + 3] = alpha
    }
  }
  return data
}

function paintFieldOntoCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  size: number,
  pixels: Uint8ClampedArray,
) {
  if (!ctx || typeof ctx.putImageData !== 'function') return
  try {
    if (typeof ImageData !== 'undefined') {
      const clamped = new Uint8ClampedArray(pixels.length)
      clamped.set(pixels)
      ctx.putImageData(new ImageData(clamped, size, size), 0, 0)
    } else if (typeof ctx.createImageData === 'function') {
      const imgData = ctx.createImageData(size, size)
      imgData.data.set(pixels)
      ctx.putImageData(imgData, 0, 0)
    }
  } catch {
    // Graceful noop under headless canvas stubs without ImageData support
  }
  void canvas
}

/**
 * Builds deterministic basalt micro-texture `bumpMap`, `roughnessMap`, and
 * a single-quad tripod `contactAoMap` as Three.js CanvasTextures.
 * Call `dispose()` or register with `createDisposalScope()` to prevent GPU leaks.
 */
export function createPlinthMaterialTextures(
  THREE: typeof import('three'),
  options: PlinthTextureOptions = {},
): PlinthTextureSet {
  const size = options.size ?? 256
  const seed = options.seed ?? 19620281

  const { bump, roughness } = generateBasaltNoiseFields(size, seed)
  const aoPixels = generateContactAoField(size, options.tripodLobes)

  const bumpSurface = createCanvas2D(size)
  paintFieldOntoCanvas(bumpSurface.canvas, bumpSurface.ctx, size, bump)
  const bumpMap = new THREE.CanvasTexture(bumpSurface.canvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.repeat.set(2, 2)
  bumpMap.colorSpace = THREE.NoColorSpace
  bumpMap.needsUpdate = true

  const roughSurface = createCanvas2D(size)
  paintFieldOntoCanvas(roughSurface.canvas, roughSurface.ctx, size, roughness)
  const roughnessMap = new THREE.CanvasTexture(roughSurface.canvas)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(2, 2)
  roughnessMap.colorSpace = THREE.NoColorSpace
  roughnessMap.needsUpdate = true

  const aoSurface = createCanvas2D(size)
  paintFieldOntoCanvas(aoSurface.canvas, aoSurface.ctx, size, aoPixels)
  const contactAoMap = new THREE.CanvasTexture(aoSurface.canvas)
  contactAoMap.wrapS = THREE.ClampToEdgeWrapping
  contactAoMap.wrapT = THREE.ClampToEdgeWrapping
  contactAoMap.colorSpace = THREE.NoColorSpace
  contactAoMap.needsUpdate = true

  let disposed = false
  return {
    bumpMap,
    roughnessMap,
    contactAoMap,
    dispose: () => {
      if (disposed) return
      disposed = true
      bumpMap.dispose()
      roughnessMap.dispose()
      contactAoMap.dispose()
    },
  }
}
