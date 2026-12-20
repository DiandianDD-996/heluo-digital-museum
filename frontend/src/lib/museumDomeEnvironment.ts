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
      shellColor: 0x262b32,
      ringColor: 0xfffaf2,
      ringOpacity: 0.96,
      keyStripColor: 0xfff3e2,
      keyStripIntensity: 4.4,
      coolStripColor: 0xd8eae6,
      coolStripIntensity: 3.1,
      rimStripColor: 0xffebd0,
      rimStripIntensity: 3.4,
      bounceColor: 0x86827a,
      bounceOpacity: 0.38,
      blurSigma: 0.032,
      environmentIntensity: 0.94,
    },
    dark: {
      shellColor: 0x14181f,
      ringColor: 0xf6f0e6,
      ringOpacity: 0.88,
      keyStripColor: 0xffefd8,
      keyStripIntensity: 4.8,
      coolStripColor: 0xbcd8d4,
      coolStripIntensity: 3.2,
      rimStripColor: 0xffe4bc,
      rimStripIntensity: 3.9,
      bounceColor: 0x4c5158,
      bounceOpacity: 0.30,
      blurSigma: 0.030,
      environmentIntensity: 0.98,
    },
  },
  spotlight: {
    light: {
      shellColor: 0x181c22,
      ringColor: 0xfff6e8,
      ringOpacity: 0.94,
      keyStripColor: 0xffeece,
      keyStripIntensity: 6.4,
      coolStripColor: 0xc2ded8,
      coolStripIntensity: 3.1,
      rimStripColor: 0xffdfa8,
      rimStripIntensity: 5.4,
      bounceColor: 0x56534c,
      bounceOpacity: 0.26,
      blurSigma: 0.024,
      environmentIntensity: 0.96,
    },
    dark: {
      shellColor: 0x0a0d12,
      ringColor: 0xfff1de,
      ringOpacity: 0.88,
      keyStripColor: 0xffe8c6,
      keyStripIntensity: 7.4,
      coolStripColor: 0xa0cac2,
      coolStripIntensity: 3.2,
      rimStripColor: 0xffda9e,
      rimStripIntensity: 6.4,
      bounceColor: 0x34383e,
      bounceOpacity: 0.22,
      blurSigma: 0.022,
      environmentIntensity: 1.04,
    },
  },
  raking: {
    light: {
      shellColor: 0x111419,
      ringColor: 0xfff2de,
      ringOpacity: 0.52,
      keyStripColor: 0xffe3b8,
      keyStripIntensity: 7.8,
      coolStripColor: 0x92beb6,
      coolStripIntensity: 2.1,
      rimStripColor: 0xffd28c,
      rimStripIntensity: 6.6,
      bounceColor: 0x3a3834,
      bounceOpacity: 0.18,
      blurSigma: 0.020,
      environmentIntensity: 0.92,
    },
    dark: {
      shellColor: 0x07090d,
      ringColor: 0xffedd2,
      ringOpacity: 0.44,
      keyStripColor: 0xffdda8,
      keyStripIntensity: 8.8,
      coolStripColor: 0x7eb2a8,
      coolStripIntensity: 2.0,
      rimStripColor: 0xffcc80,
      rimStripIntensity: 7.6,
      bounceColor: 0x24272c,
      bounceOpacity: 0.15,
      blurSigma: 0.019,
      environmentIntensity: 0.98,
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

  // 2. Overhead annular ring softbox (calm diffused museum vitrine crown)
  const ringGeo = new THREE.RingGeometry(2.7, 5.0, 56)
  const ringMat: MeshBasicMaterial = new THREE.MeshBasicMaterial({
    color: makeScaledBasicColor(THREE, config.ringColor, 2.3 * config.ringOpacity),
    side: THREE.DoubleSide,
  })
  const ring = new THREE.Mesh(ringGeo, ringMat)
  ring.name = 'dome-overhead-softbox-ring'
  ring.rotation.x = Math.PI / 2
  ring.position.set(0, 7.2, 0)
  domeScene.add(ring)

  // Matte central ceiling baffle so overhead reflections break softly across rounded rims
  const baffleGeo = new THREE.CircleGeometry(2.6, 32)
  const baffleMat = new THREE.MeshBasicMaterial({
    color: config.shellColor,
    side: THREE.DoubleSide,
  })
  const baffle = new THREE.Mesh(baffleGeo, baffleMat)
  baffle.name = 'dome-overhead-baffle'
  baffle.rotation.x = Math.PI / 2
  baffle.position.set(0, 7.05, 0)
  domeScene.add(baffle)

  // Helper for angled museum softbox strip emitters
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

  // 3. Broad softbox key strip (wide & gentle so curved bronze reflects velvety sheen, never harsh pinpoints)
  const keyY = preset === 'raking' ? 1.9 : preset === 'spotlight' ? 4.4 : 5.2
  const keyX = preset === 'raking' ? 8.6 : 6.2
  const keyZ = preset === 'raking' ? 2.3 : 5.7
  addStrip('dome-key-strip', preset === 'raking' ? 1.2 : 2.3, preset === 'raking' ? 5.6 : 6.8, [keyX, keyY, keyZ], config.keyStripColor, config.keyStripIntensity)

  // 4. Cool celadon-jade balancing softbox on opposite side
  const fillY = preset === 'raking' ? 3.2 : 4.2
  addStrip('dome-cool-strip', 2.8, 6.0, [-7.2, fillY, 3.8], config.coolStripColor, config.coolStripIntensity)

  // 5. Rear grazing rim softbox to separate ears & silhouette quietly from backdrop
  addStrip('dome-rim-strip', preset === 'raking' ? 1.6 : 3.2, 4.2, [-1.2, 4.6, -8.3], config.rimStripColor, config.rimStripIntensity)

  // 6. Subtle side accent strip for rounded shoulders
  if (preset !== 'daylight') {
    addStrip('dome-accent-edge-strip', 1.0, 4.8, [5.8, 2.8, -6.0], config.rimStripColor, config.rimStripIntensity * 0.62)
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
