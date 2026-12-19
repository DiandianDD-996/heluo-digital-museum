import type { Group, Light, Mesh, MeshBasicMaterial, Scene, Texture, WebGLRenderer, WebGLRenderTarget } from 'three'

export type CuratorialLightPreset = 'daylight' | 'spotlight' | 'raking'
export type DomeTheme = 'light' | 'dark'

export interface DomePresetConfig {
  /** Ambient museum dome background wall/ceiling luminance color (absorptive matte shell). */
  shellColor: number
  /** Upper ring softbox intensity/color. */
  ringColor: number
  ringOpacity: number
  /** Side vertical strip light (warm gallery key strip). */
  keyStripColor: number
  keyStripIntensity: number
  /** Cool opposite balancing strip to preserve bronze patina separation. */
  coolStripColor: number
  coolStripIntensity: number
  /** Subtle warm grazing rim strip behind the vessel. */
  rimStripColor: number
  rimStripIntensity: number
  /** Restrained bottom bounce disc so lower tripod recesses never collapse to pure black. */
  bounceColor: number
  bounceOpacity: number
  /** Recommended PMREM blur sigma for soft metallic reflection. */
  blurSigma: number
  /** Recommended scene.environmentIntensity multiplier paired with AgX tone mapping. */
  environmentIntensity: number
}

/**
 * Curated virtual museum dome parameters calibrated for THREE.AgXToneMapping.
 * Light galleries remain airy and crisp without washing out aged bronze patina;
 * darkrooms sculpt bronze taotie reliefs with strong ring/strip contrast.
 */
export const DOME_PRESET_CONFIGS: Record<CuratorialLightPreset, Record<DomeTheme, DomePresetConfig>> = {
  daylight: {
    light: {
      shellColor: 0x2a2f36,
      ringColor: 0xfffaf0,
      ringOpacity: 1.0,
      keyStripColor: 0xfff1dc,
      keyStripIntensity: 3.1,
      coolStripColor: 0xdceae7,
      coolStripIntensity: 2.2,
      rimStripColor: 0xffe8c2,
      rimStripIntensity: 2.0,
      bounceColor: 0x8d8980,
      bounceOpacity: 0.42,
      blurSigma: 0.04,
      environmentIntensity: 0.92,
    },
    dark: {
      shellColor: 0x161b22,
      ringColor: 0xf4eee4,
      ringOpacity: 0.92,
      keyStripColor: 0xffebd0,
      keyStripIntensity: 3.4,
      coolStripColor: 0xbed8d4,
      coolStripIntensity: 2.3,
      rimStripColor: 0xffdfad,
      rimStripIntensity: 2.6,
      bounceColor: 0x52575e,
      bounceOpacity: 0.34,
      blurSigma: 0.038,
      environmentIntensity: 0.98,
    },
  },
  spotlight: {
    light: {
      shellColor: 0x1b1f25,
      ringColor: 0xfff4e1,
      ringOpacity: 0.96,
      keyStripColor: 0xffe6c2,
      keyStripIntensity: 4.1,
      coolStripColor: 0xc2dfd8,
      coolStripIntensity: 1.8,
      rimStripColor: 0xffd592,
      rimStripIntensity: 3.2,
      bounceColor: 0x5a5750,
      bounceOpacity: 0.28,
      blurSigma: 0.035,
      environmentIntensity: 0.88,
    },
    dark: {
      shellColor: 0x0b0e13,
      ringColor: 0xffeeda,
      ringOpacity: 0.9,
      keyStripColor: 0xffdfb2,
      keyStripIntensity: 4.8,
      coolStripColor: 0x99c6bc,
      coolStripIntensity: 1.9,
      rimStripColor: 0xffcf85,
      rimStripIntensity: 4.0,
      bounceColor: 0x35393f,
      bounceOpacity: 0.24,
      blurSigma: 0.035,
      environmentIntensity: 1.06,
    },
  },
  raking: {
    light: {
      shellColor: 0x14171c,
      ringColor: 0xfff1dc,
      ringOpacity: 0.56,
      keyStripColor: 0xffdca8,
      keyStripIntensity: 5.2,
      coolStripColor: 0x90bdb4,
      coolStripIntensity: 1.15,
      rimStripColor: 0xffc975,
      rimStripIntensity: 4.4,
      bounceColor: 0x3c3a36,
      bounceOpacity: 0.2,
      blurSigma: 0.032,
      environmentIntensity: 0.82,
    },
    dark: {
      shellColor: 0x080a0e,
      ringColor: 0xffebd0,
      ringOpacity: 0.48,
      keyStripColor: 0xffd496,
      keyStripIntensity: 6.0,
      coolStripColor: 0x79b0a6,
      coolStripIntensity: 1.1,
      rimStripColor: 0xffc46b,
      rimStripIntensity: 5.2,
      bounceColor: 0x26292e,
      bounceOpacity: 0.16,
      blurSigma: 0.03,
      environmentIntensity: 0.94,
    },
  },
}

export interface MuseumDomeBakeResult {
  texture: Texture
  intensity: number
  source: 'procedural' | 'hdr'
  dispose: () => void
}

export interface MuseumDomeEnvironmentHandle {
  /** Current baked environment texture ready for `scene.environment`. */
  texture: Texture
  intensity: number
  source: 'procedural' | 'hdr'
  /** Dispose the entire environment handle and any cached render targets. */
  dispose: () => void
}

function disposeDomeScene(scene: Scene) {
  const geometries = new Set<unknown>()
  const materials = new Set<unknown>()
  scene.traverse((object) => {
    const mesh = object as Mesh
    if (mesh.geometry && !geometries.has(mesh.geometry)) {
      geometries.add(mesh.geometry)
      mesh.geometry.dispose()
    }
    const rawMat = mesh.material
    const list = rawMat ? (Array.isArray(rawMat) ? rawMat : [rawMat]) : []
    for (const mat of list) {
      if (!materials.has(mat)) {
        materials.add(mat)
        mat.dispose()
      }
    }
  })
  scene.clear()
}

function makeScaledBasicColor(
  THREE: typeof import('three'),
  hex: number,
  multiplier: number,
): import('three').Color {
  const color = new THREE.Color(hex)
  color.multiplyScalar(multiplier)
  return color
}

/**
 * Builds a pure-code virtual museum darkroom dome containing:
 * - An absorptive matte hemisphere/sphere shell (low albedo so specular highlights read clearly);
 * - An overhead annular ring softbox;
 * - Warm key and cool balancing vertical showcase light strips;
 * - A warm rear rim strip that traces bronze vessel silhouettes;
 * - A restrained ground bounce disc so tripod undersides preserve readable relief.
 */
export function buildMuseumDomeScene(
  THREE: typeof import('three'),
  preset: CuratorialLightPreset = 'spotlight',
  theme: DomeTheme = 'dark',
): { scene: Scene; config: DomePresetConfig; dispose: () => void } {
  const config = DOME_PRESET_CONFIGS[preset][theme]
  const domeScene = new THREE.Scene()
  domeScene.name = `heluo-museum-dome-${preset}-${theme}`

  // 1. Absorptive spherical enclosure
  const shellGeo = new THREE.SphereGeometry(14, 32, 20)
  const shellMat = new THREE.MeshBasicMaterial({
    color: config.shellColor,
    side: THREE.BackSide,
  })
  const shell = new THREE.Mesh(shellGeo, shellMat)
  shell.name = 'dome-absorptive-shell'
  domeScene.add(shell)

  // 2. Overhead annular ring softbox (museum vitrine crown diffuser)
  const ringGeo = new THREE.RingGeometry(2.6, 5.1, 48)
  const ringMat: MeshBasicMaterial = new THREE.MeshBasicMaterial({
    color: makeScaledBasicColor(THREE, config.ringColor, 1.8 * config.ringOpacity),
    side: THREE.DoubleSide,
  })
  const ring = new THREE.Mesh(ringGeo, ringMat)
  ring.name = 'dome-overhead-softbox-ring'
  ring.rotation.x = Math.PI / 2
  ring.position.set(0, 7.2, 0)
  domeScene.add(ring)

  // Subtle central ceiling baffle so overhead reflections break cleanly across rounded rims
  const baffleGeo = new THREE.CircleGeometry(2.45, 32)
  const baffleMat = new THREE.MeshBasicMaterial({
    color: config.shellColor,
    side: THREE.DoubleSide,
  })
  const baffle = new THREE.Mesh(baffleGeo, baffleMat)
  baffle.name = 'dome-overhead-baffle'
  baffle.rotation.x = Math.PI / 2
  baffle.position.set(0, 7.05, 0)
  domeScene.add(baffle)

  // Helper for angled vitrine strip emitters
  const strips: Group = new THREE.Group()
  strips.name = 'dome-showcase-strips'
  const addStrip = (
    name: string,
    width: number,
    height: number,
    pos: [number, number, number],
    hex: number,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(width, height)
    const mat = new THREE.MeshBasicMaterial({
      color: makeScaledBasicColor(THREE, hex, intensity),
      side: THREE.DoubleSide,
    })
    const strip = new THREE.Mesh(geo, mat)
    strip.name = name
    strip.position.set(...pos)
    strip.lookAt(0, 1.2, 0)
    strips.add(strip)
  }

  // 3. Key strip (drops lower in raking mode to graze incised motifs)
  const keyY = preset === 'raking' ? 1.85 : preset === 'spotlight' ? 4.4 : 5.2
  const keyX = preset === 'raking' ? 8.6 : 6.4
  const keyZ = preset === 'raking' ? 2.4 : 5.8
  addStrip('dome-key-strip', preset === 'raking' ? 1.1 : 2.1, preset === 'raking' ? 5.2 : 6.4, [keyX, keyY, keyZ], config.keyStripColor, config.keyStripIntensity)

  // 4. Cool patina-balancing fill strip on the opposite side
  const fillY = preset === 'raking' ? 3.2 : 4.2
  addStrip('dome-cool-strip', 2.8, 5.6, [-7.2, fillY, 3.8], config.coolStripColor, config.coolStripIntensity)

  // 5. Rear rim strip to separate ears/handles from dark backdrop
  addStrip('dome-rim-strip', preset === 'raking' ? 1.6 : 3.2, 3.8, [-1.4, 4.6, -8.4], config.rimStripColor, config.rimStripIntensity)

  // 6. Subtle vertical side accent strip for rounded vessel shoulders
  if (preset !== 'daylight') {
    addStrip('dome-accent-edge-strip', 0.8, 4.6, [5.6, 2.6, -6.2], config.rimStripColor, config.rimStripIntensity * 0.65)
  }
  domeScene.add(strips)

  // 7. Restrained ground bounce plate so lower leg undersides never drop to dead black
  const bounceGeo = new THREE.CircleGeometry(7.2, 32)
  const bounceMat = new THREE.MeshBasicMaterial({
    color: makeScaledBasicColor(THREE, config.bounceColor, Math.max(0.18, config.bounceOpacity * 1.4)),
    side: THREE.DoubleSide,
  })
  const bounce = new THREE.Mesh(bounceGeo, bounceMat)
  bounce.name = 'dome-bottom-bounce'
  bounce.rotation.x = -Math.PI / 2
  bounce.position.set(0, -4.8, 0)
  domeScene.add(bounce)

  // Keep type reference live for potential future directional fill verification
  const _lights: Light[] = []
  void _lights

  return {
    scene: domeScene,
    config,
    dispose: () => disposeDomeScene(domeScene),
  }
}

/**
 * Bakes a procedural museum dome PMREM environment map synchronously.
 * Cleans up both the temporary dome scene and the PMREMGenerator immediately.
 */
export function bakeProceduralMuseumDomeEnvironment(
  THREE: typeof import('three'),
  renderer: WebGLRenderer,
  preset: CuratorialLightPreset = 'spotlight',
  theme: DomeTheme = 'dark',
): MuseumDomeBakeResult {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const { scene: domeScene, config, dispose: disposeDome } = buildMuseumDomeScene(THREE, preset, theme)
  let renderTarget: WebGLRenderTarget | undefined
  try {
    renderTarget = pmrem.fromScene(domeScene, config.blurSigma)
  } finally {
    disposeDome()
    pmrem.dispose()
  }
  let released = false
  return {
    texture: renderTarget.texture,
    intensity: config.environmentIntensity,
    source: 'procedural',
    dispose: () => {
      if (released) return
      released = true
      renderTarget?.dispose()
    },
  }
}

/**
 * Optional HDR environment loader with graceful fallback to procedural museum dome.
 * Uses Three.js 0.185's HDRLoader (non-deprecated successor to RGBELoader).
 * Callers receive a procedural result immediately if `hdrUrl` is empty or fails to load.
 */
export async function loadMuseumEnvironmentWithFallback(
  THREE: typeof import('three'),
  renderer: WebGLRenderer,
  options: {
    preset?: CuratorialLightPreset
    theme?: DomeTheme
    hdrUrl?: string
    signal?: AbortSignal
  } = {},
): Promise<MuseumDomeBakeResult> {
  const preset = options.preset ?? 'spotlight'
  const theme = options.theme ?? 'dark'
  const hdrUrl = options.hdrUrl?.trim()

  if (hdrUrl) {
    try {
      const { HDRLoader } = await import('three/examples/jsm/loaders/HDRLoader.js')
      options.signal?.throwIfAborted()
      const loader = new HDRLoader()
      const hdrTexture = await loader.loadAsync(hdrUrl)
      if (options.signal?.aborted) {
        hdrTexture.dispose()
        throw new DOMException('Environment load aborted', 'AbortError')
      }
      const pmrem = new THREE.PMREMGenerator(renderer)
      let renderTarget: WebGLRenderTarget | undefined
      try {
        hdrTexture.mapping = THREE.EquirectangularReflectionMapping
        renderTarget = pmrem.fromEquirectangular(hdrTexture)
      } finally {
        hdrTexture.dispose()
        pmrem.dispose()
      }
      let released = false
      return {
        texture: renderTarget.texture,
        intensity: DOME_PRESET_CONFIGS[preset][theme].environmentIntensity,
        source: 'hdr',
        dispose: () => {
          if (released) return
          released = true
          renderTarget?.dispose()
        },
      }
    } catch (error) {
      if (options.signal?.aborted) throw error
      // Fallback transparently to the built-in procedural museum dome
    }
  }

  return bakeProceduralMuseumDomeEnvironment(THREE, renderer, preset, theme)
}
