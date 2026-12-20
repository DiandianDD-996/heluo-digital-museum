<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BufferGeometry, Group, Material, Mesh, PerspectiveCamera, Points, ShaderMaterial, Texture, Vector3 } from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js'
import { interpolateExhibitOrbitOffset, selectExhibitCameraDistanceScale, selectExhibitCanvasTouchAction, selectExhibitRenderProfile } from '../lib/exhibitInteraction'
import { buildSurfaceSamplingExtras, createWorldSamplingSurfaces, sampleSurfacePointWithExtras } from '../lib/pointCloudGeometry'
import { bakeProceduralMuseumDomeEnvironment, loadMuseumEnvironmentWithFallback, type CuratorialLightPreset } from '../lib/museumDomeEnvironment'
import { createPlinthMaterialTextures } from '../lib/plinthMaterialTextures'
import { createDisposalScope, runInTimeSlices, yieldToMainThread } from '../lib/exhibitLifecycle'
import { POINT_COUNTS, createPointCloudPerformanceMonitor, selectPointCloudMaterialTuning, selectPointCloudPalette, selectPointCloudPointSize, selectPointCloudQuality, type PointCloudQuality, type PointCloudTheme } from '../lib/pointCloudQuality'
import { applyDeadZone, exponentialStep, readPointerMotionCapabilities, resolveExhibitPointerPolicy, selectEffectiveMotionTier, selectPointerMotionTier, type MotionTier } from '../lib/pointerMotion'
import observationPathSource from '../lib/exhibit-data/heluoDingObservationPath.json'
import { observedExhibitView, parseExhibitObservationPath, sampleExhibitObservationPath } from '../lib/exhibitCameraPath'
import { useLocale } from '../stores/locale'

type DisplayMode = 'solid' | 'points'
type ViewName = 'front' | 'left' | 'right' | 'back' | 'top'
type FocusPart = 'ear' | 'feet' | 'motif'
type ViewerRuntimeState = 'loading-runtime' | 'loading-model' | 'compiling-first-frame' | 'ready' | 'error'
type PointCloudState = 'idle' | 'loading' | 'ready' | 'error'
type OpacityMaterial = Material & { opacity: number; transparent: boolean; depthWrite: boolean }
type PointCloudAnimationState = 'solid' | 'points-idle' | 'mode-transition' | 'fallback'
type PointCloudTransition = { fromMix: number; toMix: number; fromGather: number; toGather: number; gatherArc: number; start: number; duration: number }
type ObservationTransition = {
  fromCamera: Vector3
  fromTarget: Vector3
  fromFov: number
  start: number
  alignDuration: number
  firedKeyframes: Set<0 | 1 | 2>
}
const observationPath = parseExhibitObservationPath(observationPathSource)

const THREE_FIRST_FRAME_MARK = 'heluo-three-first-frame-ready'
const THREE_FIRST_FRAME_EVENT = 'heluo:three-first-frame-ready'

const props = withDefaults(defineProps<{
  modelUrl: string
  coverImageUrl: string
  alt: string
  enablePointCloud?: boolean
  initialMode?: DisplayMode
  showSpatialGuide?: boolean
  tourFocusMode?: boolean
  activePart?: FocusPart | null
  lightPreset?: CuratorialLightPreset
  /** Smoothed audio low-band energy [0, 1]; modulates dust light-pool breathing by <= 8%. */
  audioEnergy?: number
  /** Optional external HDR environment URL; falls back silently to procedural museum dome. */
  environmentHdrUrl?: string
}>(), {
  enablePointCloud: true,
  initialMode: 'solid',
  showSpatialGuide: false,
  tourFocusMode: false,
  activePart: null,
  lightPreset: 'spotlight',
  audioEnergy: 0,
  environmentHdrUrl: undefined,
})
const emit = defineEmits<{
  (event: 'mode-change', value: DisplayMode): void
  (event: 'view-change', value: ViewName): void
  (event: 'part-focus', value: FocusPart): void
  (event: 'quality-change', value: PointCloudQuality): void
  (event: 'state-change', value: ViewerRuntimeState): void
  (event: 'point-cloud-state', value: PointCloudState): void
  (event: 'user-interact'): void
  (event: 'observation-path-state', value: 'playing' | 'complete' | 'interrupted'): void
  (event: 'observation-direction', value: 'side' | 'back' | null): void
  (event: 'observation-keyframe', payload: { id: 'side' | 'reveal' | 'back'; index: 0 | 1 | 2 }): void
  (event: 'spatial-telemetry', payload: { azimuthRad: number; distanceNorm: number; angularSpeed: number }): void
}>()

interface ProjectedPin {
  id: FocusPart
  x: number
  y: number
  elbowX: number
  elbowY: number
  endX: number
  alignRight: boolean
  occluded: boolean
  labelZh: string
  labelEn: string
  subZh: string
  subEn: string
}

const projectedPins = ref<ProjectedPin[]>([])
const projectedDims = ref<{ hx: number; hy: number; wx: number; wy: number; visible: boolean }>({
  hx: 0, hy: 0, wx: 0, wy: 0, visible: false,
})
const stageSize = ref<{ w: number; h: number }>({ w: 800, h: 600 })
let syncSpatialCageVisibility: ((visible: boolean) => void) | undefined
let updateSpatialProjection: (() => void) | undefined
let invalidateSpatialProjection: (() => void) | undefined

watch(() => [props.showSpatialGuide, props.tourFocusMode, props.activePart] as const, ([guide, focusMode]) => {
  const showCageAndDims = Boolean(guide && !focusMode)
  syncSpatialCageVisibility?.(showCageAndDims)
  invalidateSpatialProjection?.()
  if (!guide && !focusMode) {
    projectedPins.value = []
    projectedDims.value = { hx: 0, hy: 0, wx: 0, wy: 0, visible: false }
    return
  }
  if (!showCageAndDims) {
    projectedDims.value = { hx: 0, hy: 0, wx: 0, wy: 0, visible: false }
  }
  updateSpatialProjection?.()
})
const { locale } = useLocale()
const viewerCopy = computed(() => locale.value === 'zh-CN' ? {
  unsupported: '当前浏览器不支持 WebGL，已为你保留展项封面和说明。', loadFailed: '3D 模型暂时无法加载，已切换为展项封面和文字说明。你可以稍后重试。', unavailable: '互动 3D 展项暂时不可用，已切换为展项封面和文字说明。你可以稍后重试。',
  aria: '的可旋转 3D 模型。聚焦后可用方向键旋转，Page Up 和 Page Down 调整距离。', keyboardHelp: '键盘操作：聚焦此展项后，使用方向键旋转；使用 Page Up 和 Page Down 调整观看距离。', loading: '正在构建数字展项…', retry: '重试加载', contextLost: '3D 显示连接已中断，展项封面和说明仍可查看。请重试加载。',
} : {
  unsupported: 'This browser does not support WebGL. The exhibit cover and notes remain available.', loadFailed: 'The 3D model could not be loaded. The exhibit cover and notes are shown instead. Please try again later.', unavailable: 'The interactive 3D exhibit is temporarily unavailable. The cover and notes are shown instead. Please try again later.',
  aria: ' — rotatable 3D model. Focus here and use the arrow keys to rotate, or Page Up and Page Down to adjust distance.', keyboardHelp: 'Keyboard controls: focus this exhibit, then use the arrow keys to rotate and Page Up or Page Down to adjust viewing distance.', loading: 'Building the digital exhibit…', retry: 'Try again', contextLost: 'The 3D display connection was interrupted. The exhibit cover and notes remain available. Please retry.',
})

const container = ref<HTMLDivElement | null>(null)
const loading = ref(true)
const loadingProgress = ref(0)
const error = ref('')
let cleanup: (() => void) | undefined
let controlsRef: OrbitControls | undefined
let cameraRef: PerspectiveCamera | undefined
let targetRef: Vector3 | undefined
let cameraTransition: { from: Vector3; to: Vector3; fromTarget: Vector3; toTarget: Vector3; start: number; duration: number } | undefined
let observationTransition: ObservationTransition | undefined
let restoreDampingAfterObservation = false
let lastReportedView: ViewName | undefined
let pointerInteractionRef: { pause: (duration?: number) => void } | undefined
let changeMode: (mode: DisplayMode) => void = () => undefined
let applyLightPresetRef: ((preset: CuratorialLightPreset) => void) | undefined
let activeLightPreset: CuratorialLightPreset = props.lightPreset
let quality: PointCloudQuality = 'medium'
let activeMode: DisplayMode = props.initialMode
let initializationVersion = 0

const LIGHT_PRESET_RIG: Record<
  CuratorialLightPreset,
  {
    light: { exposure: number; env: number; hemi: number; key: number; keyColor: number; keyPos: [number, number, number]; keyAngle: number; fill: number; fillColor: number; rim: number; rimColor: number; rimPos: [number, number, number]; front: number }
    dark: { exposure: number; env: number; hemi: number; key: number; keyColor: number; keyPos: [number, number, number]; keyAngle: number; fill: number; fillColor: number; rim: number; rimColor: number; rimPos: [number, number, number]; front: number }
  }
> = {
  daylight: {
    light: { exposure: 1.14, env: 1.06, hemi: 1.62, key: 122, keyColor: 0xfff8ee, keyPos: [2.8, 8.2, 4.2], keyAngle: 0.56, fill: 7.2, fillColor: 0xd8ece6, rim: 7.8, rimColor: 0xffecc8, rimPos: [-0.4, 4.2, -4.6], front: 9.2 },
    dark: { exposure: 1.10, env: 1.02, hemi: 1.18, key: 126, keyColor: 0xfff3e2, keyPos: [2.8, 8.0, 4.1], keyAngle: 0.54, fill: 6.6, fillColor: 0xc2dfd8, rim: 9.2, rimColor: 0xffe3b4, rimPos: [-0.5, 4.2, -4.5], front: 7.6 },
  },
  spotlight: {
    light: { exposure: 1.11, env: 1.0, hemi: 1.24, key: 136, keyColor: 0xfff2de, keyPos: [2.5, 7.6, 3.7], keyAngle: 0.48, fill: 5.8, fillColor: 0xc6e2da, rim: 9.6, rimColor: 0xffdfa8, rimPos: [-0.6, 4.0, -4.3], front: 7.6 },
    dark: { exposure: 1.08, env: 1.04, hemi: 0.90, key: 144, keyColor: 0xffedd4, keyPos: [2.4, 7.5, 3.6], keyAngle: 0.46, fill: 5.6, fillColor: 0xadd6ce, rim: 12.6, rimColor: 0xffd99c, rimPos: [-0.8, 4.0, -4.2], front: 6.8 },
  },
  raking: {
    light: { exposure: 1.06, env: 0.90, hemi: 0.80, key: 136, keyColor: 0xffe8c4, keyPos: [6.4, 2.35, 2.0], keyAngle: 0.44, fill: 3.6, fillColor: 0xa4cfc6, rim: 12.6, rimColor: 0xffd188, rimPos: [-3.3, 2.7, -4.0], front: 3.8 },
    dark: { exposure: 1.04, env: 0.92, hemi: 0.54, key: 146, keyColor: 0xffe4b8, keyPos: [6.5, 2.2, 1.9], keyAngle: 0.42, fill: 3.3, fillColor: 0x8ec0b6, rim: 14.8, rimColor: 0xffcb7c, rimPos: [-3.5, 2.6, -3.9], front: 3.1 },
  },
}

const SPATIAL_TELEMETRY_INTERVAL_MS = 67 // <= 15 Hz
const OBSERVATION_KEYFRAME_IDS: readonly ['side', 'reveal', 'back'] = ['side', 'reveal', 'back']

const clamp = (value: number) => Math.min(Math.max(value, 0), 1)
const easeOut = (value: number) => 1 - Math.pow(1 - clamp(value), 3)
const smootherStep = (value: number) => {
  const progress = clamp(value)
  return progress * progress * progress * (progress * (progress * 6 - 15) + 10)
}
const POINT_CLOUD_INTRO_DURATION = 1800
const POINT_CLOUD_INTRO_GATHER_ARC = .78
const views: Record<ViewName, [number, number, number]> = {
  front: [0, .5, 9.7], left: [-6.15, .8, 6.4], right: [6.15, .8, 6.4], back: [0, .5, -9.7], top: [0, 9.45, .8],
}
const partPresets: Record<FocusPart, { position: [number, number, number]; targetOffset: [number, number, number]; view: ViewName }> = {
  ear: { position: [0.45, 5.2, 3.8], targetOffset: [0, 0.9, 0], view: 'top' },
  feet: { position: [0, -0.25, -7.2], targetOffset: [0, -0.45, 0], view: 'back' },
  motif: { position: [0, 0.45, 5.6], targetOffset: [0, 0.25, 0], view: 'front' },
}

function selectQuality(): PointCloudQuality {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return selectPointCloudQuality({
    width: window.innerWidth,
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    cores: nav.hardwareConcurrency,
    memoryGiB: nav.deviceMemory,
  })
}

function isSoftwareWebGLRenderer(): boolean {
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return false
  try {
    const probe = document.createElement('canvas')
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl')
    if (!gl) return false
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    const rendererName = String(
      (debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? '',
    )
    probe.width = 0
    probe.height = 0
    return /swiftshader|llvmpipe|software|microsoft basic render|warp|lavapipe/i.test(rendererName)
  } catch {
    return false
  }
}

function disposeMaterial(material: Material, disposed: Set<unknown>) {
  if (disposed.has(material)) return
  disposed.add(material)
  Object.values(material).forEach((value) => {
    if (value && typeof value === 'object' && 'isTexture' in value && 'dispose' in value && !disposed.has(value)) {
      disposed.add(value)
      ;(value as { dispose: () => void }).dispose()
    }
  })
  material.dispose()
}

function disposeScene(scene: import('three').Object3D, disposed = new Set<unknown>()) {
  scene.traverse((object) => {
    const item = object as import('three').Object3D & { geometry?: { dispose?: () => void }; material?: Material | Material[]; shadow?: { dispose: () => void } }
    if (item.geometry && !disposed.has(item.geometry)) { disposed.add(item.geometry); item.geometry.dispose?.() }
    if (item.shadow && !disposed.has(item.shadow)) { disposed.add(item.shadow); item.shadow.dispose() }
    const materials = item.material ? (Array.isArray(item.material) ? item.material : [item.material]) : []
    materials.forEach((material) => disposeMaterial(material, disposed))
  })
}

function transitionCamera(nextPosition: Vector3, nextTarget: Vector3, options: { animated?: boolean } = {}) {
  if (!cameraRef || !controlsRef) return
  if (options.animated !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    cameraTransition = {
      from: cameraRef.position.clone(),
      to: nextPosition,
      fromTarget: controlsRef.target.clone(),
      toTarget: nextTarget,
      start: performance.now(),
      duration: 540,
    }
  } else {
    cameraTransition = undefined
    cameraRef.position.copy(nextPosition)
    controlsRef.target.copy(nextTarget)
  }
  controlsRef.update()
}
function cancelCameraMotion(notify = true) {
  cameraTransition = undefined
  const wasObserving = observationTransition !== undefined
  observationTransition = undefined
  if (restoreDampingAfterObservation && controlsRef) controlsRef.enableDamping = true
  restoreDampingAfterObservation = false
  if (wasObserving && notify) emit('observation-path-state', 'interrupted')
}
function setView(name: ViewName, options: { animated?: boolean } = {}) {
  if (!cameraRef || !controlsRef || !targetRef) return
  cancelCameraMotion()
  pointerInteractionRef?.pause(560)
  const [x, y, z] = views[name]
  const distanceScale = selectExhibitCameraDistanceScale({ width: window.innerWidth })
  const nextTarget = targetRef.clone()
  const nextPosition = cameraRef.position.clone().set(nextTarget.x + x * distanceScale, nextTarget.y + y * distanceScale, nextTarget.z + z * distanceScale)
  transitionCamera(nextPosition, nextTarget, options)
  lastReportedView = name
  emit('view-change', name)
}
function focusPart(part: FocusPart, options: { animated?: boolean } = {}) {
  if (!cameraRef || !controlsRef || !targetRef) return
  cancelCameraMotion()
  pointerInteractionRef?.pause(560)
  const preset = partPresets[part]
  const distanceScale = selectExhibitCameraDistanceScale({ width: window.innerWidth })
  const [tx, ty, tz] = preset.targetOffset
  const [px, py, pz] = preset.position
  const nextTarget = targetRef.clone().set(targetRef.x + tx, targetRef.y + ty, targetRef.z + tz)
  const nextPosition = cameraRef.position.clone().set(nextTarget.x + px * distanceScale, nextTarget.y + py * distanceScale, nextTarget.z + pz * distanceScale)
  if (controlsRef.autoRotate) {
    controlsRef.autoRotate = false
    syncAutoRotateState()
  }
  transitionCamera(nextPosition, nextTarget, options)
  lastReportedView = preset.view
  emit('part-focus', part)
  emit('view-change', preset.view)
}
function syncAutoRotateState() {
  if (container.value) container.value.dataset.autoRotate = String(Boolean(controlsRef?.autoRotate))
}
function rotate() {
  if (!controlsRef) return
  cancelCameraMotion()
  pointerInteractionRef?.pause(360)
  controlsRef.autoRotate = !controlsRef.autoRotate
  syncAutoRotateState()
}
function zoomBy(factor: number) {
  if (!cameraRef || !controlsRef) return
  cancelCameraMotion()
  pointerInteractionRef?.pause(320)
  cameraRef.position.copy(controlsRef.target.clone().add(cameraRef.position.clone().sub(controlsRef.target).multiplyScalar(factor)))
  controlsRef.update()
}
function zoomIn() { zoomBy(.83) }
function zoomOut() { zoomBy(1.17) }
function resetView() {
  if (controlsRef) controlsRef.autoRotate = false
  syncAutoRotateState()
  setView('front', { animated: true })
}
function playObservationPath() {
  if (!cameraRef || !controlsRef) return
  cancelCameraMotion()
  controlsRef.autoRotate = false
  syncAutoRotateState()
  pointerInteractionRef?.pause(7000)
  if (!observationPath || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    emit('observation-keyframe', { id: 'back', index: 2 })
    setObservationView('back', false)
    emit('observation-path-state', 'complete')
    return
  }
  cameraTransition = undefined
  observationTransition = {
    fromCamera: cameraRef.position.clone(),
    fromTarget: controlsRef.target.clone(),
    fromFov: cameraRef.fov,
    start: performance.now(),
    alignDuration: 420,
    firedKeyframes: new Set<0 | 1 | 2>(),
  }
  restoreDampingAfterObservation = controlsRef.enableDamping
  controlsRef.enableDamping = false
  emit('observation-path-state', 'playing')
}
function cancelObservationPath() { cancelCameraMotion() }
function setObservationView(poseId: 'side' | 'back', animated = true) {
  if (!cameraRef || !controlsRef || !targetRef) return
  cancelCameraMotion()
  controlsRef.autoRotate = false
  syncAutoRotateState()
  pointerInteractionRef?.pause(560)
  const view: ViewName = poseId === 'side' ? 'left' : 'back'
  const pose = observationPath?.frames.find((frame) => frame.id === poseId)
  if (!pose) return setView(view, { animated })
  const distanceScale = selectExhibitCameraDistanceScale({ width: window.innerWidth })
  const nextTarget = targetRef.clone().set(...pose.target)
  const nextPosition = cameraRef.position.clone().set(
    pose.target[0] + (pose.camera[0] - pose.target[0]) * distanceScale,
    pose.target[1] + (pose.camera[1] - pose.target[1]) * distanceScale,
    pose.target[2] + (pose.camera[2] - pose.target[2]) * distanceScale,
  )
  transitionCamera(nextPosition, nextTarget, { animated })
  lastReportedView = view
  emit('view-change', view)
}
function setMode(mode: DisplayMode) { cancelCameraMotion(); changeMode(mode) }
function setLightPreset(preset: CuratorialLightPreset) {
  if (preset !== 'daylight' && preset !== 'spotlight' && preset !== 'raking') return
  activeLightPreset = preset
  applyLightPresetRef?.(preset)
}
watch(() => props.lightPreset, (next) => {
  if (next && next !== activeLightPreset) setLightPreset(next)
})
defineExpose({ rotate, zoomIn, zoomOut, resetView, setView, focusPart, setMode, playObservationPath, cancelObservationPath, setObservationView, setLightPreset })

async function initialize() {
  const version = ++initializationVersion
  cleanup?.()
  const resources = createDisposalScope()
  let disposed = false
  let host: HTMLDivElement | undefined
  const disposeRuntime = () => {
    if (disposed) return
    disposed = true
    resources.dispose()
    if (cleanup === disposeRuntime) {
      cameraTransition = undefined
      observationTransition = undefined
      restoreDampingAfterObservation = false
      lastReportedView = undefined
      pointerInteractionRef = undefined
      controlsRef = undefined
      cameraRef = undefined
      targetRef = undefined
      syncSpatialCageVisibility = undefined
      updateSpatialProjection = undefined
      invalidateSpatialProjection = undefined
      applyLightPresetRef = undefined
      changeMode = () => undefined
      cleanup = undefined
    }
    if (host) {
      for (const name of ['threeReady', 'threeReadyAt', 'autoRotate', 'themeFog', 'renderFpsWindow']) delete host.dataset[name]
      host.dataset.renderState = 'stopped'
    }
  }
  cleanup = disposeRuntime
  const fail = (message: string) => {
    if (disposed || version !== initializationVersion) return
    disposeRuntime()
    error.value = message
    loading.value = false
    emit('point-cloud-state', 'idle')
    emit('state-change', 'error')
  }
  loading.value = true
  loadingProgress.value = 0
  error.value = ''
  activeMode = props.initialMode
  emit('state-change', 'loading-runtime')
  emit('point-cloud-state', 'idle')
  await nextTick()
  if (disposed || version !== initializationVersion) return
  host = container.value ?? undefined
  performance.clearMarks(THREE_FIRST_FRAME_MARK)
  container.value?.removeAttribute('data-three-ready')
  container.value?.removeAttribute('data-three-ready-at')
  container.value?.removeAttribute('data-auto-rotate')
  if (!container.value || !window.WebGLRenderingContext) {
    fail(viewerCopy.value.unsupported)
    return
  }

  try {
    const [THREE, loaderModule, controlsModule, meshoptModule] = await Promise.all([
      import('three'),
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/controls/OrbitControls.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ])
    if (version !== initializationVersion || !container.value) return
    const softwareRenderer = isSoftwareWebGLRenderer()
    quality = softwareRenderer ? 'mobile' : selectQuality()
    host!.dataset.quality = quality
    host!.dataset.pointCloudState = 'idle'
    host!.dataset.renderSubmissions = '0'
    emit('quality-change', quality)
    const renderProfile = selectExhibitRenderProfile({ mobile: quality === 'mobile' || softwareRenderer })

    const scene = new THREE.Scene()
    const releasedResources = new Set<unknown>()
    resources.add(() => disposeScene(scene, releasedResources))
    // The confirmed moon-jade layout supplies the room as a DOM background.
    // Keep WebGL transparent so the real model sits naturally in that space.
    scene.background = null
    const sceneFog = new THREE.FogExp2('#0d1014', .006)
    let sceneTheme: PointCloudTheme = 'dark'
    let syncCloudPalette: (() => void) | undefined
    let syncStageTheme: (() => void) | undefined
    let rebuildThemeEnvironment: (() => void) | undefined
    const syncSceneTheme = () => {
      const nextTheme: PointCloudTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
      const themeChanged = nextTheme !== sceneTheme
      sceneTheme = nextTheme
      sceneFog.color.set(sceneTheme === 'dark' ? '#0d1014' : '#f4f3ef')
      if (themeChanged) rebuildThemeEnvironment?.()
      syncCloudPalette?.()
      syncStageTheme?.()
      if (container.value) container.value.dataset.themeFog = sceneTheme
    }
    scene.fog = sceneFog
    syncSceneTheme()
    window.addEventListener('heluo:theme-change', syncSceneTheme)
    resources.add(() => window.removeEventListener('heluo:theme-change', syncSceneTheme))
    const camera = new THREE.PerspectiveCamera(37, 1, .1, 80)
    cameraRef = camera
    const renderer = new THREE.WebGLRenderer({ antialias: renderProfile.antialias, alpha: true, powerPreference: 'high-performance' })
    resources.add(() => renderer.domElement.remove())
    resources.add(() => renderer.forceContextLoss())
    resources.add(() => renderer.dispose())
    resources.add(() => renderer.renderLists.dispose())
    const onContextLost = (event: Event) => { event.preventDefault(); fail(viewerCopy.value.contextLost) }
    renderer.domElement.addEventListener('webglcontextlost', onContextLost)
    resources.add(() => renderer.domElement.removeEventListener('webglcontextlost', onContextLost))
    renderer.setPixelRatio(softwareRenderer ? 1 : Math.min(window.devicePixelRatio, quality === 'mobile' ? 1.25 : 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    // AgX preserves specular roll-off on burnished bronze and prevents taotie grooves
    // from clipping into flat highlights or crushing into muddy silhouettes.
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = LIGHT_PRESET_RIG[activeLightPreset][sceneTheme].exposure
    renderer.shadowMap.enabled = renderProfile.shadows
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.value.appendChild(renderer.domElement)
    host!.dataset.toneMapping = 'agx'
    host!.dataset.lightPreset = activeLightPreset

    // Pure-code procedural museum darkroom dome PMREM (0 B external asset).
    // If an external HDR URL is provided, upgrade asynchronously with silent fallback.
    let activeEnvHandle: { texture: Texture; intensity: number; source: 'procedural' | 'hdr'; dispose: () => void } | undefined
    const envAbortController = new AbortController()
    resources.add(() => envAbortController.abort())
    const swapEnvironment = (next: { texture: Texture; intensity: number; source: 'procedural' | 'hdr'; dispose: () => void }) => {
      if (disposed || version !== initializationVersion) {
        next.dispose()
        return
      }
      const prev = activeEnvHandle
      activeEnvHandle = next
      scene.environment = next.texture
      scene.environmentIntensity = next.intensity
      if (host) host.dataset.environmentSource = next.source
      prev?.dispose()
    }
    resources.add(() => {
      // Keep `aColor` sampling safe against repeated `load` calls, and release dust/cloud cleanly.
      const prevEnv = activeEnvHandle
      activeEnvHandle = undefined
      prevEnv?.dispose()
      scene.environment = null
    })
    swapEnvironment(bakeProceduralMuseumDomeEnvironment(THREE, renderer, activeLightPreset, sceneTheme))
    rebuildThemeEnvironment = () => {
      if (activeEnvHandle?.source === 'hdr') return
      try {
        swapEnvironment(bakeProceduralMuseumDomeEnvironment(THREE, renderer, activeLightPreset, sceneTheme))
      } catch {
        // Keep current environment if PMREM re-bake is unavailable
      }
    }
    if (props.environmentHdrUrl) {
      void loadMuseumEnvironmentWithFallback(THREE, renderer, {
        preset: activeLightPreset,
        theme: sceneTheme,
        hdrUrl: props.environmentHdrUrl,
        signal: envAbortController.signal,
      }).then((env) => {
        if (env.source === 'hdr') swapEnvironment(env)
        else env.dispose()
      }).catch(() => undefined)
    }

    const controls = new controlsModule.OrbitControls(camera, renderer.domElement)
    resources.add(() => controls.dispose())
    controlsRef = controls
    const keyboardTarget = container.value
    syncAutoRotateState()
    renderer.domElement.dataset.cursor = 'native'
    renderer.domElement.setAttribute('aria-hidden', 'true')
    const canvasTouchAction = selectExhibitCanvasTouchAction({
      width: window.innerWidth,
      coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    })
    renderer.domElement.style.touchAction = canvasTouchAction
    if (canvasTouchAction === 'pan-y') {
      controls.touches.ONE = THREE.TOUCH.ROTATE
      controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE
    }
    controls.enableDamping = true
    controls.dampingFactor = .065
    controls.enablePan = false
    controls.minDistance = 3.2
    controls.maxDistance = window.innerWidth <= 760 ? 13.5 : 12.5
    controls.minPolarAngle = .08
    controls.maxPolarAngle = 1.62
    controls.minAzimuthAngle = -Infinity
    controls.maxAzimuthAngle = Infinity
    const target = new THREE.Vector3(0, 1.05, 0)
    targetRef = target
    controls.target.copy(target)
    let reportedDirection: 'side' | 'back' | null = null
    const reportObservedView = () => {
      const observed = observedExhibitView(controls.getAzimuthalAngle(), controls.getPolarAngle())
      const direction = observed === 'left' ? 'side' : observed === 'back' ? 'back' : null
      if (reportedDirection !== direction) {
        reportedDirection = direction
        emit('observation-direction', direction)
      }
      if (!cameraTransition && observed && observed !== lastReportedView) {
        lastReportedView = observed
        emit('view-change', observed)
      }
    }
    const initialPointerCapabilities = readPointerMotionCapabilities()
    // Visibility is transient and is handled by the render pause below. Keeping it in
    // the base tier would make a viewer initialized in a background tab static forever.
    const motionTier: MotionTier = selectPointerMotionTier({ ...initialPointerCapabilities, hidden: false })
    const pointerNdc = new THREE.Vector2()
    const pointerWorld = new THREE.Vector2()
    const pointerPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const pointerIntersection = new THREE.Vector3()
    const raycaster = new THREE.Raycaster()
    const appliedCameraOffset = new THREE.Vector3()
    const appliedTargetOffset = new THREE.Vector3()
    let pointerInside = false
    let controlsActive = false
    let pointerX = 0
    let pointerY = 0
    let pointerStrength = 0
    let targetPointerX = 0
    let targetPointerY = 0
    let targetPointerStrength = 0
    let pointerResumeAt = 0
    let lastPointerMove = 0
    let lastPointerClientX = 0
    let lastPointerClientY = 0

    const removeAppliedPointerOffset = (commit = false) => {
      if (!commit) {
        camera.position.sub(appliedCameraOffset)
        controls.target.sub(appliedTargetOffset)
      }
      appliedCameraOffset.set(0, 0, 0)
      appliedTargetOffset.set(0, 0, 0)
    }
    const pausePointerInteraction = (duration = 320) => {
      removeAppliedPointerOffset(true)
      targetPointerX = 0
      targetPointerY = 0
      targetPointerStrength = 0
      pointerX = 0
      pointerY = 0
      pointerStrength = 0
      pointerResumeAt = performance.now() + duration
    }
    pointerInteractionRef = { pause: pausePointerInteraction }

    const onControlsStart = () => {
      cancelCameraMotion()
      controlsActive = true
      pausePointerInteraction(320)
      emit('user-interact')
    }
    const onControlsEnd = () => {
      controlsActive = false
      pointerResumeAt = performance.now() + 320
    }
    const onCanvasPointerMove = (event: PointerEvent) => {
      const effectiveMotionTier = selectEffectiveMotionTier(motionTier, document.documentElement.dataset.motionTier)
      if (effectiveMotionTier === 'static' || event.pointerType && event.pointerType !== 'mouse') return
      const rect = renderer.domElement.getBoundingClientRect()
      const normalizedX = Math.min(Math.max((event.clientX - rect.left) / Math.max(rect.width, 1), 0), 1)
      const normalizedY = Math.min(Math.max((event.clientY - rect.top) / Math.max(rect.height, 1), 0), 1)
      const now = event.timeStamp || performance.now()
      const elapsed = lastPointerMove ? Math.max(now - lastPointerMove, 1) : 16.67
      const speed = Math.hypot(event.clientX - lastPointerClientX, event.clientY - lastPointerClientY) / elapsed * 1000
      pointerNdc.set(normalizedX * 2 - 1, -(normalizedY * 2 - 1))
      targetPointerX = applyDeadZone(pointerNdc.x)
      targetPointerY = applyDeadZone(pointerNdc.y)
      targetPointerStrength = Math.min(speed / 1200, 1)
      lastPointerMove = now
      lastPointerClientX = event.clientX
      lastPointerClientY = event.clientY
      pointerInside = true
    }
    const onCanvasPointerLeave = () => {
      pointerInside = false
      targetPointerX = 0
      targetPointerY = 0
      targetPointerStrength = 0
    }
    const interruptObservationForCanvasInput = () => cancelCameraMotion()
    // OrbitControls binds plain arrows to pan, which this exhibit disables.
    const onViewerKey = (event: KeyboardEvent) => {
      const { key } = event
      if (event.altKey || event.metaKey || event.ctrlKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(key)) return
      event.preventDefault()
      cancelCameraMotion()
      pausePointerInteraction(320)
      controls.autoRotate = false
      syncAutoRotateState()
      emit('user-interact')
      if (key === 'PageUp' || key === 'PageDown') return zoomBy(key === 'PageUp' ? .9 : 1 / .9)
      const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
      const step = Math.PI / 18
      if (key === 'ArrowLeft') orbit.theta -= step
      if (key === 'ArrowRight') orbit.theta += step
      if (key === 'ArrowUp') orbit.phi -= step
      if (key === 'ArrowDown') orbit.phi += step
      orbit.phi = THREE.MathUtils.clamp(orbit.phi, controls.minPolarAngle, controls.maxPolarAngle)
      camera.position.setFromSpherical(orbit).add(controls.target)
      controls.update()
      reportObservedView()
    }
    controls.addEventListener('start', onControlsStart)
    resources.add(() => controls.removeEventListener('start', onControlsStart))
    controls.addEventListener('end', onControlsEnd)
    resources.add(() => controls.removeEventListener('end', onControlsEnd))
    const reducedMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onReducedMotionPreferenceChange = (event: MediaQueryListEvent) => {
      if (event.matches) cancelCameraMotion()
    }
    reducedMotionPreference.addEventListener('change', onReducedMotionPreferenceChange)
    resources.add(() => reducedMotionPreference.removeEventListener('change', onReducedMotionPreferenceChange))
    renderer.domElement.addEventListener('pointermove', onCanvasPointerMove, { passive: true })
    resources.add(() => renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove))
    renderer.domElement.addEventListener('pointerleave', onCanvasPointerLeave, { passive: true })
    resources.add(() => renderer.domElement.removeEventListener('pointerleave', onCanvasPointerLeave))
    for (const eventName of ['pointerdown', 'wheel', 'touchstart'] as const) {
      renderer.domElement.addEventListener(eventName, interruptObservationForCanvasInput, { capture: true, passive: true })
      resources.add(() => renderer.domElement.removeEventListener(eventName, interruptObservationForCanvasInput, true))
    }
    keyboardTarget.addEventListener('keydown', onViewerKey)
    resources.add(() => keyboardTarget.removeEventListener('keydown', onViewerKey))
    setView('front', { animated: false })
    renderer.domElement.addEventListener('dblclick', resetView)
    resources.add(() => renderer.domElement.removeEventListener('dblclick', resetView))

    const floorMaterial = new THREE.MeshStandardMaterial({ color: '#d7d0c4', roughness: 1, metalness: 0, opacity: .1, transparent: true })
    const floor = new THREE.Mesh(new THREE.CircleGeometry(8, renderProfile.floorSegments), floorMaterial)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = renderProfile.shadows
    scene.add(floor)
    // Matte dark-slate / basalt plinth layers with deterministic 256×256 mineral
    // micro-texture and a single-quad tripod contact AO decal (+1 Draw Call) so
    // the vessel stays physically grounded even when real-time shadows are off.
    const plinthTextures = createPlinthMaterialTextures(THREE, { size: 256 })
    resources.add(() => plinthTextures.dispose())
    const baseMaterial = new THREE.MeshStandardMaterial({
      color: '#6e685f',
      roughness: 0.96,
      roughnessMap: plinthTextures.roughnessMap,
      bumpMap: plinthTextures.bumpMap,
      bumpScale: 0.012,
      metalness: 0.01,
      envMapIntensity: 0.16,
    })
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.28, .32, renderProfile.baseSegments), baseMaterial)
    base.position.y = .21
    base.receiveShadow = renderProfile.shadows
    scene.add(base)
    const topMaterial = new THREE.MeshStandardMaterial({
      color: '#847d72',
      roughness: 0.94,
      roughnessMap: plinthTextures.roughnessMap,
      bumpMap: plinthTextures.bumpMap,
      bumpScale: 0.010,
      metalness: 0.01,
      envMapIntensity: 0.18,
    })
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.88, 1.96, .19, renderProfile.baseSegments), topMaterial)
    top.position.y = .44
    top.receiveShadow = renderProfile.shadows
    scene.add(top)
    // Single-quad tripod Contact AO overlay resting flush on the plinth top (y = 0.536)
    const contactAoMaterial = new THREE.MeshBasicMaterial({
      map: plinthTextures.contactAoMap,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    const contactAoPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.35, 3.35), contactAoMaterial)
    contactAoPlane.name = 'plinth-contact-ao'
    contactAoPlane.rotation.x = -Math.PI / 2
    contactAoPlane.position.y = 0.536
    scene.add(contactAoPlane)
    const pedestalTrimMaterial = new THREE.MeshStandardMaterial({ color: '#9c8563', roughness: .56, metalness: .42, envMapIntensity: 0.65 })
    const pedestalTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1.8, .009, 8, renderProfile.trimSegments),
      pedestalTrimMaterial,
    )
    pedestalTrim.rotation.x = Math.PI / 2
    pedestalTrim.position.y = .545
    scene.add(pedestalTrim)
    const floorRingMaterials: import('three').MeshBasicMaterial[] = []
    ;[2.38, 3.55, 4.65].forEach((radius, index) => {
      const material = new THREE.MeshBasicMaterial({ color: '#8d887e', transparent: true, opacity: .08 - index * .02 })
      floorRingMaterials.push(material)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, index === 0 ? .012 : .005, 6, renderProfile.ringSegments), material)
      ring.rotation.x = Math.PI / 2
      ring.position.y = .03
      scene.add(ring)
    })
    const river = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-7.5, 2.2, -4.3), new THREE.Vector3(-4.2, 3.25, -6.3), new THREE.Vector3(-1, 2.3, -7.7), new THREE.Vector3(2.2, 3.1, -7.3), new THREE.Vector3(5.5, 2.5, -5.7), new THREE.Vector3(7.6, 3.1, -4.2),
    ])
    const riverMaterial = new THREE.LineBasicMaterial({ color: '#b79d70', transparent: true, opacity: .12 })
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(river.getPoints(150)), riverMaterial))
    const hemi = new THREE.HemisphereLight(0xfff9ee, 0x6b7c71, 1.32)
    scene.add(hemi)
    const key = new THREE.SpotLight(0xffedd4, 132, 18, .48, .88, 1.45)
    key.position.set(2.5, 7.4, 3.7); key.target.position.set(0, 1.35, 0); key.castShadow = renderProfile.shadows
    if (renderProfile.shadows) {
      key.shadow.mapSize.set(2048, 2048)
      key.shadow.camera.near = 2.4
      key.shadow.camera.far = 14.5
      key.shadow.camera.fov = 34
      key.shadow.bias = -0.00028
      key.shadow.normalBias = 0.036
      key.shadow.radius = 4.2
    }
    scene.add(key, key.target)
    const fill = new THREE.PointLight(0xc6e4da, 5.8, 11, 2); fill.position.set(-3.8, 2.7, 2.4); scene.add(fill)
    const rim = new THREE.PointLight(0xffda9e, 10.6, 11, 2); rim.position.set(-0.8, 4.1, -4.3); scene.add(rim)
    const front = new THREE.PointLight(0xffead0, 6.2, 12, 2); front.position.set(0.4, 2.7, 5.2); scene.add(front)
    // Gentle lower vitrine bounce light lifts belly underside & inner tripod legs out of dead shadow
    const underBounce = new THREE.PointLight(0xdcc8a6, 2.2, 6.5, 2); underBounce.position.set(-0.6, 0.78, 2.45); scene.add(underBounce)
    const maxTextureAnisotropy = Math.min(renderer.capabilities?.getMaxAnisotropy?.() ?? 4, quality === 'mobile' ? 4 : 16)
    const bronzePhysicalMaterials: Array<{
      material: OpacityMaterial & { envMapIntensity?: number; normalScale?: { set?: (x: number, y: number) => void } }
      baseNormalScale: number
    }> = []
    const syncBronzeMaterialForPreset = () => {
      const mobileMat = quality === 'mobile'
      const envScale = activeLightPreset === 'raking' ? 0.92 : activeLightPreset === 'daylight' ? 0.88 : 0.96
      const normalBoost = activeLightPreset === 'raking' ? 1.08 : activeLightPreset === 'daylight' ? 0.96 : 1.0
      for (const entry of bronzePhysicalMaterials) {
        entry.material.envMapIntensity = (mobileMat ? 0.84 : 1.0) * envScale
        const s = entry.baseNormalScale * normalBoost
        entry.material.normalScale?.set?.(s, s)
      }
    }
    syncStageTheme = () => {
      const darkStage = sceneTheme === 'dark'
      const lightPointCloud = !darkStage && activeMode === 'points'
      const rig = LIGHT_PRESET_RIG[activeLightPreset][sceneTheme]
      floorMaterial.color.set(darkStage ? '#0e1217' : lightPointCloud ? '#232933' : '#b8b6b0')
      floorMaterial.opacity = darkStage ? .24 : lightPointCloud ? .22 : .1
      baseMaterial.color.set(darkStage ? '#141920' : lightPointCloud ? '#1c222b' : '#b4b1aa')
      baseMaterial.roughness = 0.96
      baseMaterial.envMapIntensity = darkStage || lightPointCloud ? 0.14 : 0.24
      topMaterial.color.set(darkStage ? '#1b212a' : lightPointCloud ? '#222832' : '#c6c3bc')
      topMaterial.roughness = 0.94
      topMaterial.envMapIntensity = darkStage || lightPointCloud ? 0.16 : 0.26
      contactAoMaterial.opacity = darkStage ? .72 : lightPointCloud ? .66 : .52
      pedestalTrimMaterial.color.set(darkStage ? '#a89068' : lightPointCloud ? '#9a8460' : '#7a6c56')
      floorRingMaterials.forEach((material, index) => {
        material.color.set(darkStage ? '#86a89c' : lightPointCloud ? '#9ab0a6' : '#8d887e')
        material.opacity = darkStage || lightPointCloud ? .18 - index * .035 : .08 - index * .02
      })
      riverMaterial.color.set(darkStage ? '#d8b46e' : lightPointCloud ? '#d8b672' : '#b79d70')
      riverMaterial.opacity = darkStage ? .16 : lightPointCloud ? .18 : .1
      renderer.toneMappingExposure = rig.exposure
      scene.environmentIntensity = lightPointCloud ? rig.env * .72 : rig.env
      hemi.intensity = lightPointCloud ? rig.hemi * .78 : rig.hemi
      key.intensity = lightPointCloud ? rig.key * .76 : rig.key
      key.color.setHex(rig.keyColor)
      key.position.set(...rig.keyPos)
      key.angle = rig.keyAngle
      fill.intensity = lightPointCloud ? rig.fill * .82 : rig.fill
      fill.color.setHex(rig.fillColor)
      rim.intensity = lightPointCloud ? rig.rim * .88 : rig.rim
      rim.color.setHex(rig.rimColor)
      rim.position.set(...rig.rimPos)
      front.intensity = lightPointCloud ? rig.front * .76 : rig.front
      underBounce.intensity = activeLightPreset === 'raking' ? 1.55 : darkStage ? 2.4 : 1.9
      if (host) host.dataset.lightPreset = activeLightPreset
      syncBronzeMaterialForPreset()
    }
    applyLightPresetRef = (preset) => {
      activeLightPreset = preset
      try {
        swapEnvironment(bakeProceduralMuseumDomeEnvironment(THREE, renderer, activeLightPreset, sceneTheme))
    rebuildThemeEnvironment = () => {
      if (activeEnvHandle?.source === 'hdr') return
      try {
        swapEnvironment(bakeProceduralMuseumDomeEnvironment(THREE, renderer, activeLightPreset, sceneTheme))
      } catch {
        // Keep current environment if PMREM re-bake is unavailable
      }
    }
      } catch {
        // Keep existing environment if baking is unavailable
      }
      syncStageTheme?.()
    }
    syncStageTheme()

    // Rendering directly preserves the alpha channel. Bloom post-processing
    // turns transparent pixels black and would cover the photographic room.
    let composer: { render: () => void; setSize: (width: number, height: number) => void; dispose?: () => void } | undefined

    let cloud: Points | undefined
    let cloudMaterial: ShaderMaterial | undefined
    let dustMaterial: ShaderMaterial | undefined
    let artifactGroundY = 0.52
    syncCloudPalette = () => {
      if (dustMaterial) dustMaterial.uniforms.uLightTheme.value = sceneTheme === 'light' ? 1 : 0
      if (!cloudMaterial) return
      const palette = selectPointCloudPalette(quality, sceneTheme)
      const tuning = selectPointCloudMaterialTuning(quality, sceneTheme)
      cloudMaterial.uniforms.uJade.value.set(...palette.jade)
      cloudMaterial.uniforms.uCopper.value.set(...palette.copper)
      cloudMaterial.uniforms.uCopperBase.value = palette.copperBase
      cloudMaterial.uniforms.uCopperRange.value = palette.copperRange
      cloudMaterial.uniforms.uPointOpacity.value = palette.opacity
      cloudMaterial.uniforms.uPointSize.value = selectPointCloudPointSize(quality, sceneTheme)
      cloudMaterial.uniforms.uLightTheme.value = sceneTheme === 'light' ? 1 : 0
      cloudMaterial.uniforms.uAlbedoMix.value = tuning.albedoMix
      cloudMaterial.uniforms.uCurvatureGold.value = tuning.curvatureGoldStrength
      cloudMaterial.uniforms.uCurvatureThreshold.value = tuning.curvatureThreshold
    }
    let artifact: Group | undefined
    let dust: Points | undefined
    const modelMaterials: Array<{ material: OpacityMaterial; opacity: number; transparent: boolean; depthWrite: boolean }> = []
    let transition: PointCloudTransition | undefined
    let introComplete = false
    let animationState: PointCloudAnimationState = 'solid'
    let visualMix = 0
    let cloudGather = 1
    let pointCloudAvailable = props.enablePointCloud
    let pointCloudInitialization: Promise<void> | undefined
    let pointCloudController: AbortController | undefined
    let pointCloudTask = 0
    resources.add(() => pointCloudController?.abort())
    let requestedMode: DisplayMode = props.initialMode
    let frameId = 0
    let throttleTimerId = 0
    const stopScheduledRender = () => {
      if (frameId) {
        cancelAnimationFrame(frameId)
        frameId = 0
      }
      if (throttleTimerId) {
        window.clearTimeout(throttleTimerId)
        throttleTimerId = 0
      }
    }
    resources.add(stopScheduledRender)
    let previousRenderTime = 0
    let lastRenderSubmitMs = 0
    let modelReady = false
    let pointCloudBusy = false
    let renderSubmissions = 0
    let pointRenderPeak = 0
    const performanceMonitor = createPointCloudPerformanceMonitor()
    const submitRender = () => {
      const started = performance.now()
      if (composer) composer.render(); else renderer.render(scene, camera)
      const finished = performance.now()
      const duration = finished - started
      lastRenderSubmitMs = duration
      renderSubmissions += 1
      if (host) {
        host.dataset.renderSubmissions = String(renderSubmissions)
        host.dataset.renderSubmitMs = duration.toFixed(3)
        if (host.dataset.pointSamplingStartedAt && duration > pointRenderPeak) {
          pointRenderPeak = duration
          host.dataset.pointRenderPeakMs = duration.toFixed(3)
          host.dataset.pointRenderPeakStartedAt = String(started)
          host.dataset.pointRenderPeakFinishedAt = String(finished)
        }
        host.dataset.renderDrawCalls = String(renderer.info?.render.calls ?? 0)
        host.dataset.renderGeometries = String(renderer.info?.memory.geometries ?? 0)
        host.dataset.renderTextures = String(renderer.info?.memory.textures ?? 0)
      }
    }
    const setPointCloudState = (state: PointCloudState) => {
      pointCloudBusy = state === 'loading'
      if (host) {
        host.dataset.pointCloudState = state
        if (state === 'loading') {
          pointRenderPeak = 0
          for (const key of ['pointSamplingStartedAt', 'pointSamplingFinishedAt', 'pointCompileStartedAt', 'pointCompileFinishedAt', 'pointRenderPeakMs', 'pointRenderPeakStartedAt', 'pointRenderPeakFinishedAt']) delete host.dataset[key]
        }
      }
      emit('point-cloud-state', state)
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const setModelOpacity = (opacity: number) => {
      const factor = clamp(opacity)
      modelMaterials.forEach(({ material, opacity: original, transparent, depthWrite }) => {
        material.transparent = transparent || factor < .999
        material.opacity = original * factor
        material.depthWrite = depthWrite
      })
    }
    const setMix = (pointMix: number, pointGather = cloudGather) => {
      if (!artifact || !cloud || !cloudMaterial) return
      const mix = clamp(pointMix)
      const gather = clamp(pointGather)
      visualMix = mix
      cloudGather = gather
      cloud.visible = mix > .002
      artifact.visible = mix < .998
      cloudMaterial.uniforms.uProgress.value = gather
      // Reveal full-color particles by seed instead of washing the whole cloud
      // through low alpha against the pale gallery background.
      cloudMaterial.uniforms.uOpacity.value = mix > .002 ? 1 : 0
      cloudMaterial.uniforms.uTransition.value = mix
      setModelOpacity(1 - mix)
    }
    const beginModeTransition = (toMix: number, toGather: number, duration: number, gatherArc = 0) => {
      introComplete = false
      transition = { fromMix: visualMix, toMix, fromGather: cloudGather, toGather, gatherArc, start: performance.now(), duration }
      animationState = 'mode-transition'
    }
    const completeSolid = () => {
      transition = undefined
      introComplete = true
      animationState = 'solid'
      activeMode = 'solid'
      setMix(0, 1)
      syncStageTheme?.()
      emit('mode-change', 'solid')
    }
    const beginPointCloudIntro = () => {
      if (!cloud || !cloudMaterial || !artifact || !pointCloudAvailable) return
      introComplete = false
      activeMode = 'points'
      syncStageTheme?.()
      const fromSolid = animationState === 'solid'
      cloudMaterial.uniforms.uPulse.value = 0
      const remaining = Math.max(1 - visualMix, Math.abs(1 - cloudGather))
      const duration = reducedMotion ? 220 : fromSolid ? POINT_CLOUD_INTRO_DURATION : Math.max(420, 820 * remaining)
      const gatherArc = reducedMotion ? 0 : fromSolid ? POINT_CLOUD_INTRO_GATHER_ARC : .12 * remaining
      beginModeTransition(1, 1, duration, gatherArc)
      emit('mode-change', 'points')
    }
    const makeDust = (groundY = .52) => {
      const airCount = quality === 'high' ? 420 : quality === 'medium' ? 240 : 110
      const poolCount = quality === 'high' ? 1100 : quality === 'medium' ? 620 : 280
      const total = airCount + poolCount
      const positions = new Float32Array(total * 3)
      const seeds = new Float32Array(total)
      const layers = new Float32Array(total) // 0 = floating gallery mote, 1 = concentric ground light pool
      for (let i = 0; i < airCount; i += 1) {
        const theta = Math.random() * Math.PI * 2
        const radius = 1.35 + Math.random() * 2.45
        positions[i * 3] = Math.cos(theta) * radius
        positions[i * 3 + 1] = groundY + .35 + Math.random() * 2.55
        positions[i * 3 + 2] = Math.sin(theta) * radius
        seeds[i] = Math.random()
        layers[i] = 0
      }
      for (let j = 0; j < poolCount; j += 1) {
        const idx = airCount + j
        const theta = Math.random() * Math.PI * 2
        // Concentric harmonic light-pool rings beneath the bronze tripod feet
        const ringBand = Math.floor(Math.random() * 4)
        const ringBase = [0.62, 1.08, 1.62, 2.24][ringBand] ?? 1.2
        const radialJitter = (Math.random() - 0.5) * (0.28 + ringBand * 0.14)
        const radius = Math.max(0.22, ringBase + radialJitter)
        positions[idx * 3] = Math.cos(theta) * radius
        positions[idx * 3 + 1] = groundY + 0.014 + Math.random() * 0.032
        positions[idx * 3 + 2] = Math.sin(theta) * radius
        seeds[idx] = Math.random()
        layers[idx] = 1
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
      geometry.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1))
      const dustMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.72 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio, quality === 'mobile' ? 1.25 : 2) },
          uReducedMotion: { value: reducedMotion ? 1 : 0 },
          uLightTheme: { value: sceneTheme === 'light' ? 1 : 0 },
          uAudioEnergy: { value: 0 },
        },
        vertexShader: `attribute float aSeed; attribute float aLayer; uniform float uTime; uniform float uPixelRatio; uniform float uReducedMotion; uniform float uAudioEnergy; varying float vSeed; varying float vLayer; varying float vRadial; void main(){vec3 p=position; float motion=1.0-uReducedMotion; float audioLift=clamp(uAudioEnergy,0.0,1.0)*motion; float r=length(p.xz); if(aLayer>0.5){float wave=sin(uTime*0.85-r*2.6+aSeed*6.283)*(0.016*(1.0+0.08*audioLift))*motion; p.y+=wave;}else{p.y+=sin(uTime*0.55+aSeed*19.0)*(0.07*(1.0+0.08*audioLift))*motion; p.x+=cos(uTime*0.38+aSeed*13.0)*0.05*motion;} vec4 mv=modelViewMatrix*vec4(p,1.0); float baseSize=mix(2.6+aSeed*2.2, 2.2+aSeed*2.8, aLayer); gl_PointSize=clamp(baseSize*uPixelRatio*(5.4/-mv.z)*(1.0+0.04*audioLift),1.4,8.5); gl_Position=projectionMatrix*mv; vSeed=aSeed; vLayer=aLayer; vRadial=r;}`,
        fragmentShader: `uniform float uTime; uniform float uOpacity; uniform float uLightTheme; uniform float uReducedMotion; uniform float uAudioEnergy; varying float vSeed; varying float vLayer; varying float vRadial; void main(){float d=length(gl_PointCoord-vec2(0.5)); if(d>0.5)discard; float glow=exp(-d*d*11.5); float twinkle=0.74+0.26*sin(uTime*1.4+vSeed*31.0); float audioBoost=1.0+0.08*clamp(uAudioEnergy,0.0,1.0)*(1.0-uReducedMotion); vec3 gold=vec3(0.98,0.85,0.54); vec3 patina=vec3(0.42,0.78,0.68); vec3 silver=vec3(0.95,0.97,1.0); float ringFade=1.0-smoothstep(0.65,2.75,vRadial); vec3 col=mix(mix(gold,silver,0.30*vSeed), mix(gold,patina,smoothstep(0.9,2.3,vRadial)*0.72), vLayer); float layerWeight=mix(0.46, 0.24+0.68*ringFade, vLayer); float alpha=glow*twinkle*layerWeight*uOpacity*audioBoost*mix(1.0,0.62,uLightTheme); if(alpha<0.008)discard; gl_FragColor=vec4(col,alpha);}`,
      })
      dustMaterial = dustMat
      resources.add(() => { if (!releasedResources.has(geometry)) { releasedResources.add(geometry); geometry.dispose() } })
      resources.add(() => disposeMaterial(dustMat, releasedResources))
      dust = new THREE.Points(geometry, dustMat)
      const createdDust = dust
      resources.add(() => disposeScene(createdDust, releasedResources))
      scene.add(dust)
    }

    const sampleTexturePixels = (
      texture: Texture | null | undefined,
      maxDim = 512,
    ): { data: Uint8ClampedArray; width: number; height: number } | null => {
      if (!texture || !('image' in texture) || !texture.image) return null
      const image = texture.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
      const rawW = Number(image.naturalWidth || image.width || 0)
      const rawH = Number(image.naturalHeight || image.height || 0)
      if (!rawW || !rawH) return null
      const scale = Math.min(1, maxDim / Math.max(rawW, rawH))
      const width = Math.max(1, Math.round(rawW * scale))
      const height = Math.max(1, Math.round(rawH * scale))
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx || typeof ctx.drawImage !== 'function' || typeof ctx.getImageData !== 'function') return null
        ctx.drawImage(texture.image as CanvasImageSource, 0, 0, width, height)
        const imageData = ctx.getImageData(0, 0, width, height)
        return { data: imageData.data, width, height }
      } catch {
        return null
      }
    }

    const createCloud = async (model: Group, signal: AbortSignal) => {
      signal.throwIfAborted()
      if (disposed || version !== initializationVersion) return
      const palette = selectPointCloudPalette(quality, sceneTheme)
      const tuning = selectPointCloudMaterialTuning(quality, sceneTheme)
      const allowAlbedoSampling = quality !== 'mobile' && quality !== 'fallback'
      const surfaces: Array<{
        geometry: BufferGeometry
        color: import('three').Color
        area: number
        hasUv: boolean
        pixelMap: { data: Uint8ClampedArray; width: number; height: number } | null
        flipY: boolean
      }> = []
      const sampledPixelCache = new Map<unknown, { data: Uint8ClampedArray; width: number; height: number } | null>()
      model.updateMatrixWorld(true)
      const meshes: Mesh[] = []
      model.traverse((object) => {
        const mesh = object as Mesh
        if (mesh.isMesh && mesh.visible) meshes.push(mesh)
      })
      const count = POINT_COUNTS[quality === 'fallback' ? 'mobile' : quality]
      const positions = new Float32Array(count * 3)
      const normals = new Float32Array(count * 3)
      const origins = new Float32Array(count * 3)
      const colors = new Float32Array(count * 3)
      const curvatures = new Float32Array(count)
      const seeds = new Float32Array(count)
      const regions = new Float32Array(count)
      const phases = new Float32Array(count)
      const bounds = new THREE.Box3().setFromObject(model)
      artifactGroundY = bounds.min.y
      const height = Math.max(bounds.max.y - bounds.min.y, .001)
      const deterministic = (index: number, salt: number) => {
        const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
        return value - Math.floor(value)
      }
      const sampled = new THREE.Vector3()
      const sampledNormal = new THREE.Vector3()
      const sampledUv = { x: 0, y: 0 }
      const direction = new THREE.Vector3()
      let cursor = 0
      try {
        for (const mesh of meshes) {
          const chunks = await createWorldSamplingSurfaces(mesh.geometry, mesh.matrixWorld, THREE, signal)
          const rawMaterial = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
          const color = rawMaterial && 'color' in rawMaterial && rawMaterial.color instanceof THREE.Color ? rawMaterial.color.clone() : new THREE.Color('#5b6b58')
          const baseMap = allowAlbedoSampling && rawMaterial && 'map' in rawMaterial ? (rawMaterial.map as Texture | null | undefined) : null
          let pixelMap: { data: Uint8ClampedArray; width: number; height: number } | null = null
          if (baseMap) {
            if (!sampledPixelCache.has(baseMap)) {
              sampledPixelCache.set(baseMap, sampleTexturePixels(baseMap, 512))
            }
            pixelMap = sampledPixelCache.get(baseMap) ?? null
          }
          const flipY = baseMap ? baseMap.flipY !== false : true
          chunks.forEach((chunk) => surfaces.push({ ...chunk, color, pixelMap, flipY }))
        }
        const totalArea = surfaces.reduce((total, surface) => total + surface.area, 0)
        if (totalArea <= 0) throw new Error('The model has no sampleable surface')
        let accumulatedArea = 0
        for (const [surfaceIndex, surface] of surfaces.entries()) {
          accumulatedArea += surface.area
          const allocation = Math.round(count * accumulatedArea / totalArea) - cursor
          if (allocation <= 0) continue
          await yieldToMainThread(signal)
          // Keep MeshSurfaceSampler initialized for compatibility with sampling-cost metrics & mocks,
          // and use O(log T) area-CDF extras whenever UV/curvature attributes are populated.
          const samplingMesh = new THREE.Mesh(surface.geometry, floorMaterial)
          const sampler = new MeshSurfaceSampler(samplingMesh).build()
          const extras = buildSurfaceSamplingExtras(surface.geometry, THREE)
          const sampledUvTmp = { x: 0, y: 0 }
          const unusedPos = new THREE.Vector3()
          const unusedNormal = new THREE.Vector3()
          await runInTimeSlices(allocation, () => {
            sampledNormal.set(0, 1, 0)
            let pointCurvature = 0
            if (extras && surface.pixelMap && surface.hasUv) {
              pointCurvature = sampleSurfacePointWithExtras(
                surface.geometry,
                extras,
                deterministic(cursor, 7 + surfaceIndex),
                deterministic(cursor, 19),
                deterministic(cursor, 37),
                sampled,
                sampledNormal,
                sampledUv,
              )
            } else {
              sampler.sample(sampled, sampledNormal)
              if (extras) {
                pointCurvature = sampleSurfacePointWithExtras(
                  surface.geometry,
                  extras,
                  deterministic(cursor, 7 + surfaceIndex),
                  deterministic(cursor, 19),
                  deterministic(cursor, 37),
                  unusedPos,
                  unusedNormal,
                  sampledUvTmp,
                )
                sampledUv.x = sampledUvTmp.x
                sampledUv.y = sampledUvTmp.y
              }
            }
            if (sampledNormal.lengthSq() > 1e-6) sampledNormal.normalize()
            else sampledNormal.set(0, 1, 0)

            // Decode GLB baseColor albedo texture into aColor when available (sRGB -> linear approximation)
            let colR = surface.color.r
            let colG = surface.color.g
            let colB = surface.color.b
            if (surface.pixelMap && surface.hasUv) {
              const uWrap = ((sampledUv.x % 1) + 1) % 1
              const vRaw = ((sampledUv.y % 1) + 1) % 1
              const vWrap = surface.flipY ? 1 - vRaw : vRaw
              const px = Math.min(surface.pixelMap.width - 1, Math.floor(uWrap * surface.pixelMap.width))
              const py = Math.min(surface.pixelMap.height - 1, Math.floor(vWrap * surface.pixelMap.height))
              const pIdx = (py * surface.pixelMap.width + px) * 4
              const sr = (surface.pixelMap.data[pIdx] ?? 0) / 255
              const sg = (surface.pixelMap.data[pIdx + 1] ?? 0) / 255
              const sb = (surface.pixelMap.data[pIdx + 2] ?? 0) / 255
              // Convert sRGB pixel into scene-linear color modulated by material tint
              colR = Math.pow(sr, 2.2) * surface.color.r
              colG = Math.pow(sg, 2.2) * surface.color.g
              colB = Math.pow(sb, 2.2) * surface.color.b
            }

            // A coprime permutation keeps lower draw ranges representative of all meshes.
            const sampleIndex = cursor * 7919 % count
            const seed = deterministic(cursor, surfaceIndex + 1), theta = seed * Math.PI * 2 + cursor * .618, travel = 1.6 + deterministic(cursor, 29) * 2.65, offset = sampleIndex * 3
            direction.set(Math.cos(theta), deterministic(cursor, 13) - .22, Math.sin(theta)).normalize()
            positions[offset] = sampled.x; positions[offset + 1] = sampled.y; positions[offset + 2] = sampled.z
            normals[offset] = sampledNormal.x; normals[offset + 1] = sampledNormal.y; normals[offset + 2] = sampledNormal.z
            origins[offset] = sampled.x * .32 + direction.x * travel; origins[offset + 1] = sampled.y * .42 + direction.y * travel + .8; origins[offset + 2] = sampled.z * .32 + direction.z * travel
            colors[offset] = colR; colors[offset + 1] = colG; colors[offset + 2] = colB
            curvatures[sampleIndex] = pointCurvature
            seeds[sampleIndex] = seed
            regions[sampleIndex] = Math.min(5, Math.max(0, Math.floor(((sampled.y - bounds.min.y) / height) * 6)))
            phases[sampleIndex] = deterministic(cursor, 47) * .28
            cursor += 1
          }, { signal })
        }
      } finally {
        surfaces.forEach((surface) => surface.geometry.dispose())
      }
      signal.throwIfAborted()
      const geometry = new THREE.BufferGeometry()
      resources.add(() => { if (!releasedResources.has(geometry)) { releasedResources.add(geometry); geometry.dispose() } })
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3))
      geometry.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3))
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
      geometry.setAttribute('aCurvature', new THREE.BufferAttribute(curvatures, 1))
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
      geometry.setAttribute('aRegion', new THREE.BufferAttribute(regions, 1))
      geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
      cloudMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        toneMapped: false,
        uniforms: {
          uProgress: { value: 1 },
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uPulse: { value: 0 },
          uTransition: { value: 0 },
          uReducedMotion: { value: reducedMotion ? 1 : 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio, quality === 'mobile' ? 1.25 : 2) },
          uPointSize: { value: selectPointCloudPointSize(quality, sceneTheme) },
          uLightTheme: { value: sceneTheme === 'light' ? 1 : 0 },
          uJade: { value: new THREE.Vector3(...palette.jade) },
          uCopper: { value: new THREE.Vector3(...palette.copper) },
          uCopperBase: { value: palette.copperBase },
          uCopperRange: { value: palette.copperRange },
          uPointOpacity: { value: palette.opacity },
          uAlbedoMix: { value: tuning.albedoMix },
          uCurvatureGold: { value: tuning.curvatureGoldStrength },
          uCurvatureThreshold: { value: tuning.curvatureThreshold },
          uPointer: { value: new THREE.Vector2() },
          uPointerStrength: { value: 0 },
          uPointerRadius: { value: .9 },
        },
        vertexShader: `attribute vec3 aNormal; attribute vec3 aOrigin; attribute vec3 aColor; attribute float aCurvature; attribute float aSeed; attribute float aRegion; attribute float aPhase; uniform float uProgress; uniform float uTime; uniform float uReducedMotion; uniform float uPixelRatio; uniform float uPointSize; uniform float uLightTheme; uniform vec3 uJade; uniform vec3 uCopper; uniform float uCopperBase; uniform float uCopperRange; uniform float uAlbedoMix; uniform float uCurvatureGold; uniform float uCurvatureThreshold; uniform vec2 uPointer; uniform float uPointerStrength; uniform float uPointerRadius; varying vec3 vColor; varying float vSeed; varying float vMetalSpec; void main(){float gathered=smoothstep(0.0,1.0,uProgress); float phase=aPhase+aRegion*.035; float motion=1.0-uReducedMotion; float swirl=(1.0-gathered)*(1.18+aPhase*2.15)*motion; float cs=cos(swirl); float sn=sin(swirl); vec3 swirledOrigin=vec3(aOrigin.x*cs-aOrigin.z*sn, aOrigin.y, aOrigin.x*sn+aOrigin.z*cs); vec3 drift=vec3(sin(uTime*.85+aSeed*31.0+phase),cos(uTime*.72+aSeed*19.0+phase),sin(uTime*.64+aSeed*47.0+phase))*(1.0-gathered)*.12*motion; vec3 breath=aNormal*(sin(uTime*1.12+aSeed*19.0+aRegion*0.62)*0.011*gathered*motion); vec3 basePosition=mix(swirledOrigin,position,gathered)+drift+breath; float pointerDistance=distance(basePosition.xy,uPointer); float pointerInfluence=(1.0-smoothstep(0.0,uPointerRadius,pointerDistance))*uPointerStrength*motion; vec2 pointerDirection=normalize(basePosition.xy-uPointer+vec2(.0001)); basePosition.xy+=pointerDirection*pointerInfluence*.028; vec4 mvPosition=modelViewMatrix*vec4(basePosition,1.0); vec3 N=normalize(normalMatrix*aNormal); vec3 V=normalize(-mvPosition.xyz); vec3 L1=normalize(vec3(.42,.74,.60)); vec3 L2=normalize(vec3(-.66,.34,-.64)); vec3 L3=normalize(vec3(.0,-.32,.94)); vec3 H1=normalize(L1+V); vec3 H2=normalize(L2+V); float ndl1=clamp(dot(N,L1),.0,1.0); float ndl2=clamp(dot(N,L2),.0,1.0); float ndl3=clamp(dot(N,L3),.0,1.0); float spec1=pow(max(dot(N,H1),.0),12.0); float spec2=pow(max(dot(N,H2),.0),9.0); float fresnel=pow(1.0-abs(dot(N,V)),2.0); float heightGrad=clamp(aRegion/5.0,.0,1.0); float microGrain=fract(aSeed*23.17); float glintSeed=step(.84,fract(aSeed*41.3)); float ridgeMask=smoothstep(uCurvatureThreshold,min(1.0,uCurvatureThreshold+0.48),aCurvature); float sizeScale=mix(.78+.34*microGrain,1.16+.28*fract(aSeed*11.7),clamp(fresnel*.65+spec1*.8+glintSeed*.42+ridgeMask*.35,.0,1.0))*mix(1.0,1.12,uLightTheme); gl_PointSize=clamp(uPointSize*uPixelRatio*sizeScale*(7.6/-mvPosition.z),1.15,6.9); gl_Position=projectionMatrix*mvPosition; vec3 smokedBronze=mix(uCopper*vec3(.40,.34,.28)+uJade*vec3(.24,.30,.26),vec3(.20,.19,.17),uLightTheme); vec3 antiquePatina=mix(smokedBronze,uJade,smoothstep(.08,.76,.54+microGrain*.38)); vec3 satinBronze=mix(uCopper*vec3(.84,.74,.54),uCopper,.56+ndl1*.40); vec3 roseCopperRim=mix(uCopper*vec3(1.06,.88,.60),vec3(1.0,.84,.52),uLightTheme); vec3 champagneGold=mix(mix(uCopper,vec3(1.0,.97,.88),.58),vec3(1.0,.95,.76),uLightTheme); vec3 goldInlay22k=mix(vec3(0.98,0.82,0.44),vec3(1.0,0.89,0.58),0.45); float patinaZone=(1.0-smoothstep(.22,.78,ndl1*.52+ndl3*.28+heightGrad*.32))*.56+(1.0-uCopperBase)*.44; float metalMix=clamp(uCopperBase+uCopperRange*(ndl1*.50+ndl3*.26+heightGrad*.20+microGrain*.14)+fresnel*.48-patinaZone*.42,.0,1.0); vec3 proceduralMetal=mix(antiquePatina,satinBronze,smoothstep(.20,.78,metalMix)); vec3 realAlbedo=clamp(pow(max(aColor,vec3(0.0)),vec3(0.4545)),0.0,1.0); float albedoLum=dot(realAlbedo,vec3(0.299,0.587,0.114)); vec3 chromaAlbedo=mix(proceduralMetal,realAlbedo*mix(1.08,0.96,uLightTheme),step(0.02,albedoLum)*uAlbedoMix); vec3 baseMetal=mix(proceduralMetal,chromaAlbedo,0.88); vec3 lit=baseMetal*(mix(.80,.82,uLightTheme)+ndl1*.48+ndl2*.25+ndl3*.26+heightGrad*.10); lit=mix(lit,roseCopperRim,clamp(fresnel*.62+ndl2*.24,.0,.78)); float inlayGlow=ridgeMask*uCurvatureGold*(0.52+0.48*ndl1+0.25*ndl3); lit=mix(lit,goldInlay22k,clamp(inlayGlow*0.72,0.0,0.86)); float sheen=clamp(spec1*.95+spec2*.42+fresnel*.42*(.55+glintSeed*.45)+inlayGlow*.38,.0,1.0); vColor=mix(lit,champagneGold,sheen*.84)+champagneGold*spec1*mix(.34,.40,uLightTheme)+goldInlay22k*ridgeMask*uCurvatureGold*.18; vSeed=aSeed; vMetalSpec=clamp(spec1*1.18+fresnel*.60+glintSeed*.30*(ndl1+ndl3+.25)+ridgeMask*.42,.0,1.0);}`,
        fragmentShader: `uniform float uOpacity; uniform float uTime; uniform float uPulse; uniform float uTransition; uniform float uPointOpacity; uniform float uLightTheme; varying vec3 vColor; varying float vSeed; varying float vMetalSpec; void main(){float radius=length(gl_PointCoord-vec2(.5)); float disc=1.0-smoothstep(.20,.49,radius); if(uOpacity<.5||vSeed>uTransition||disc<=.001)discard; float core=1.0-smoothstep(.0,.26,radius); float microSheen=.97+.07*sin(uTime*1.6+vSeed*22.0)*(0.4+uPulse*.6); vec3 silverCore=vec3(0.97,0.985,1.0); vec3 goldCore=mix(vec3(1.0,.97,.90),vec3(1.0,.95,.78),uLightTheme); vec3 coreTint=mix(goldCore,silverCore,pow(vMetalSpec,2.0)*mix(.72,.35,uLightTheme)); vec3 specularCore=mix(vColor,coreTint,mix(.52,.56,uLightTheme)*vMetalSpec); vec3 finalCol=vColor*microSheen+specularCore*core*(.32+vMetalSpec*.54); gl_FragColor=vec4(finalCol,pow(disc,1.12)*uPointOpacity);}`,
      })
      const createdMaterial = cloudMaterial
      resources.add(() => disposeMaterial(createdMaterial, releasedResources))
      cloud = new THREE.Points(geometry, cloudMaterial)
      const createdCloud = cloud
      resources.add(() => disposeScene(createdCloud, releasedResources))
      cloud.visible = false
      scene.add(cloud)
    }

    const discardPointCloud = () => {
      if (cloud) {
        scene.remove(cloud)
        disposeScene(cloud, releasedResources)
      }
      cloud = undefined
      cloudMaterial = undefined
      if (dust) {
        scene.remove(dust)
        disposeScene(dust, releasedResources)
        dust = undefined
      }
      dustMaterial = undefined
    }

    const ensurePointCloud = () => {
      if (cloud && cloudMaterial) return Promise.resolve()
      if (!artifact || !pointCloudAvailable) return Promise.reject(new Error('Point cloud is unavailable'))
      if (!pointCloudInitialization) {
        setPointCloudState('loading')
        const taskId = ++pointCloudTask
        const controller = new AbortController()
        pointCloudController = controller
        const signal = controller.signal
        const sourceArtifact = artifact
        pointCloudInitialization = (async () => {
          await nextTick()
          await yieldToMainThread(signal)
          if (host) host.dataset.pointSamplingStartedAt = String(performance.now())
          await createCloud(sourceArtifact, signal)
          if (disposed || taskId !== pointCloudTask || version !== initializationVersion || !cloud || !cloudMaterial) return
          if (host) host.dataset.pointSamplingFinishedAt = String(performance.now())
          await yieldToMainThread(signal)
          cloud.visible = true
          cloudMaterial.uniforms.uOpacity.value = 0
          cloudMaterial.uniforms.uProgress.value = 1
          if (renderProfile.dust) makeDust(artifactGroundY)
          if (host) host.dataset.pointCompileStartedAt = String(performance.now())
          await renderer.compileAsync(scene, camera)
          if (disposed || taskId !== pointCloudTask || version !== initializationVersion) return
          if (host) host.dataset.pointCompileFinishedAt = String(performance.now())
          setMix(0, 1)
          setPointCloudState('ready')
        })().catch((reason: unknown) => {
          if (taskId === pointCloudTask) pointCloudInitialization = undefined
          if (!disposed && taskId === pointCloudTask && version === initializationVersion) {
            discardPointCloud()
            requestedMode = 'solid'
            completeSolid()
            setPointCloudState('error')
          }
          throw reason
        })
      }
      return pointCloudInitialization
    }

    changeMode = (mode: DisplayMode) => {
      requestedMode = mode
      if (!artifact || !pointCloudAvailable) return
      if (mode === 'solid' && pointCloudBusy) {
        pointCloudTask += 1
        pointCloudController?.abort()
        pointCloudInitialization = undefined
        completeSolid()
        discardPointCloud()
        setPointCloudState('idle')
        return
      }
      if (mode === 'points') {
        if (mode === activeMode && !pointCloudInitialization) return
        if (cloud && cloudMaterial) {
          beginPointCloudIntro()
          return
        }
        if (pointCloudInitialization) return
        void ensurePointCloud().then(() => {
          if (!disposed && requestedMode === 'points') beginPointCloudIntro()
        }).catch(() => undefined)
        return
      }
      if (!cloud || !cloudMaterial || mode === activeMode) return
      const remaining = Math.max(visualMix, Math.abs(1 - cloudGather))
      beginModeTransition(0, 1, reducedMotion ? 220 : Math.max(420, 820 * remaining), reducedMotion ? 0 : .14 * remaining)
      activeMode = 'solid'
      syncStageTheme?.()
      emit('mode-change', 'solid')
    }

    updateSpatialProjection = undefined
    invalidateSpatialProjection = undefined
    const loader = new loaderModule.GLTFLoader()
    loader.setMeshoptDecoder(meshoptModule.MeshoptDecoder)
    emit('state-change', 'loading-model')
    loader.load(props.modelUrl, (gltf) => {
      void (async () => {
        if (disposed || version !== initializationVersion) {
          disposeScene(gltf.scene)
          return
        }
        artifact = gltf.scene
        const loadedArtifact = artifact
        resources.add(() => disposeScene(loadedArtifact, releasedResources))
        artifact.traverse((object) => {
          const mesh = object as Mesh
          if (!mesh.isMesh) return
          if (/(render[_ -]?floor|display[_ -]?(base|floor)|pedestal|plinth|platform)/i.test(mesh.name)) { mesh.visible = false; return }
          mesh.castShadow = renderProfile.shadows; mesh.receiveShadow = renderProfile.shadows
          const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          source.forEach((material) => resources.add(() => disposeMaterial(material, releasedResources)))
          const cloned = source.map((material) => {
            const next = material.clone() as OpacityMaterial & {
              color?: { setRGB?: (r: number, g: number, b: number) => void }
              envMapIntensity?: number
              metalness?: number
              normalScale?: { x?: number; y?: number; set?: (x: number, y: number) => void }
              roughness?: number
              clearcoat?: number
              clearcoatRoughness?: number
              ior?: number
              specularIntensity?: number
              map?: Texture | null
              normalMap?: Texture | null
              roughnessMap?: Texture | null
              metalnessMap?: Texture | null
              aoMap?: Texture | null
              aoMapIntensity?: number
            }
            resources.add(() => disposeMaterial(next, releasedResources))
            const originalTransparent = next.transparent
            const originalDepthWrite = next.depthWrite
            const mobileMaterial = quality === 'mobile'
            const isV6PbrMaterial = /v6|curatorial_bronze/i.test(next.name ?? '')
            // Apply high anisotropic filtering to every PBR map so oblique angles (ear rims, lip, feet) stay razor-sharp.
            for (const tex of [next.map, next.normalMap, next.roughnessMap, next.metalnessMap, next.aoMap]) {
              if (tex && typeof tex === 'object' && 'anisotropy' in tex) {
                tex.anisotropy = maxTextureAnisotropy
                tex.needsUpdate = true
              }
            }
            next.color?.setRGB?.(mobileMaterial && !isV6PbrMaterial ? .76 : 1, mobileMaterial && !isV6PbrMaterial ? .82 : 1, mobileMaterial && !isV6PbrMaterial ? .68 : 1)
            const emissive = (next as OpacityMaterial & { emissive?: { set?: (color: string) => void } }).emissive
            if (emissive?.set) emissive.set('#000000')
            if ('emissiveIntensity' in next) next.emissiveIntensity = 0
            if (isV6PbrMaterial) {
              // Restrained museum aged-bronze PBR: dry satin metallic luster, zero glossy clearcoat lacquer.
              const baseNormal = typeof next.normalScale?.x === 'number' && next.normalScale.x > 0.1 ? next.normalScale.x : 0.72
              if (typeof next.aoMapIntensity === 'number') next.aoMapIntensity = 0.88
              if (typeof next.clearcoat === 'number') next.clearcoat = 0
              if (typeof next.specularIntensity === 'number') next.specularIntensity = 0.92
              bronzePhysicalMaterials.push({ material: next, baseNormalScale: baseNormal })
            } else {
              next.envMapIntensity = mobileMaterial ? .56 : .86
              if (typeof next.roughness === 'number') next.roughness = mobileMaterial ? .68 : Math.min(Math.max(next.roughness, .46), .72)
              if (typeof next.metalness === 'number') next.metalness = mobileMaterial ? .66 : Math.min(Math.max(next.metalness, .74), .88)
              next.normalScale?.set?.(mobileMaterial ? .44 : .58, mobileMaterial ? .44 : .58)
            }
            modelMaterials.push({ material: next, opacity: next.opacity, transparent: originalTransparent, depthWrite: originalDepthWrite })
            return next
          })
          mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
        })
        const bounds = new THREE.Box3().setFromObject(artifact), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3()), scale = 3.35 / Math.max(size.x, size.y, size.z)
        artifact.scale.setScalar(scale)
        artifact.position.set(-center.x * scale, -bounds.min.y * scale + .51, -center.z * scale)
        artifact.updateMatrixWorld(true)
        scene.add(artifact)
        syncBronzeMaterialForPreset()

        // Build precision 3D scale reference cage & real surface anchors from world bounds (245 x 200 mm)
        const worldBounds = new THREE.Box3().setFromObject(artifact)
        const wSize = worldBounds.getSize(new THREE.Vector3())
        const wCenter = worldBounds.getCenter(new THREE.Vector3())
        // Align the single-quad contact AO decal with the actual grounded artifact footprint.
        contactAoPlane.position.y = Math.max(0.536, worldBounds.min.y + 0.002)
        const aoFootprint = Math.max(wSize.x, wSize.z, 2.2) * 1.18
        contactAoPlane.scale.set(aoFootprint / 3.35, aoFootprint / 3.35, 1)
        const spatialCage = new THREE.Group()
        const boxGeom = new THREE.BoxGeometry(wSize.x * 1.03, wSize.y * 1.01, wSize.z * 1.03)
        const edgesGeom = new THREE.EdgesGeometry(boxGeom)
        boxGeom.dispose()
        const cageLineMat = new THREE.LineBasicMaterial({
          color: '#d8b878',
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
        const cageLines = new THREE.LineSegments(edgesGeom, cageLineMat)
        cageLines.position.copy(wCenter)
        spatialCage.add(cageLines)

        // Crisp vertical height ruler bracket on +X/+Z corner
        const rx = worldBounds.max.x + 0.22
        const rz = worldBounds.max.z * 0.35
        const rulerPts = [
          new THREE.Vector3(rx, worldBounds.min.y, rz),
          new THREE.Vector3(rx, worldBounds.max.y, rz),
          new THREE.Vector3(rx - 0.08, worldBounds.min.y, rz),
          new THREE.Vector3(rx + 0.08, worldBounds.min.y, rz),
          new THREE.Vector3(rx - 0.08, worldBounds.max.y, rz),
          new THREE.Vector3(rx + 0.08, worldBounds.max.y, rz),
        ]
        const rulerMat = new THREE.LineBasicMaterial({ color: '#e6c88c', transparent: true, opacity: 0.56, depthWrite: false })
        const rulerSegs = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rulerPts), rulerMat)
        spatialCage.add(rulerSegs)
        spatialCage.visible = Boolean(props.showSpatialGuide && !props.tourFocusMode)
        scene.add(spatialCage)
        syncSpatialCageVisibility = (visible: boolean) => { spatialCage.visible = visible }

        const anchorDefs: Array<{
          id: FocusPart
          pos: import('three').Vector3
          normal: import('three').Vector3
          labelZh: string
          labelEn: string
          subZh: string
          subEn: string
        }> = [
          {
            id: 'ear',
            pos: new THREE.Vector3(worldBounds.max.x * 0.68, worldBounds.min.y + wSize.y * 0.91, 0),
            normal: new THREE.Vector3(0.76, 0.65, 0).normalize(),
            labelZh: '双耳 · 对称立廓',
            labelEn: 'Upright Loop Ears',
            subZh: '俯视成对，侧视收窄为一线',
            subEn: 'Paired from above; thin profile on side',
          },
          {
            id: 'motif',
            pos: new THREE.Vector3(0, worldBounds.min.y + wSize.y * 0.63, worldBounds.max.z * 0.88),
            normal: new THREE.Vector3(0, 0.12, 1).normalize(),
            labelZh: '器腹 · 凸出宽线带',
            labelEn: 'Raised Belly Band',
            subZh: '器腹上可见连续凸起纹带',
            subEn: 'A continuous raised band across the vessel body.',
          },
          {
            id: 'feet',
            pos: new THREE.Vector3(0, worldBounds.min.y + wSize.y * 0.22, worldBounds.min.z * 0.72),
            normal: new THREE.Vector3(0, -0.15, -1).normalize(),
            labelZh: '三足 · 形态分布',
            labelEn: 'Three Legs',
            subZh: '转至背面可辨认当前模型中的三足',
            subEn: 'Turn behind to see the three legs in this digital reconstruction.',
          },
        ]
        const projTmp = new THREE.Vector3()
        const camDirTmp = new THREE.Vector3()
        const hMid3D = new THREE.Vector3(rx + 0.12, wCenter.y, rz)
        const wMid3D = new THREE.Vector3(0, worldBounds.min.y - 0.12, worldBounds.max.z * 0.78)

        let cachedSpatialLayout: { cw: number; ch: number; safeBottomEdge: number } | null = null
        let lastProjectionKey = ''
        invalidateSpatialProjection = () => {
          cachedSpatialLayout = null
          lastProjectionKey = ''
        }

        updateSpatialProjection = () => {
          const showPins = Boolean(props.showSpatialGuide || props.tourFocusMode)
          const showDims = Boolean(props.showSpatialGuide && !props.tourFocusMode)
          if (!showPins || !container.value) return
          if (!cachedSpatialLayout) {
            const cw = container.value.clientWidth || 1
            const ch = container.value.clientHeight || 1
            const containerRect = container.value.getBoundingClientRect()
            const dockEl = container.value.closest('.exhibit-scene')?.querySelector('.exhibit-dock')
            let safeBottomEdge = ch - 196
            if (dockEl && containerRect.height > 0) {
              const dockRect = dockEl.getBoundingClientRect()
              if (dockRect.height > 0) {
                // Preserve >= 16px safety gap above dock (badge ~26px + >= 20px margin).
                safeBottomEdge = Math.min(safeBottomEdge, dockRect.top - containerRect.top - 48)
              }
            }
            cachedSpatialLayout = { cw, ch, safeBottomEdge }
          }
          const { cw, ch, safeBottomEdge } = cachedSpatialLayout
          const m = camera.matrixWorldInverse.elements
          const p = camera.projectionMatrix.elements
          const projectionKey = `${cw}|${ch}|${Math.round(safeBottomEdge)}|${showDims ? 1 : 0}|${props.tourFocusMode ? 1 : 0}|${props.activePart ?? ''}|${Math.round(m[0] * 1000)},${Math.round(m[1] * 1000)},${Math.round(m[2] * 1000)},${Math.round(m[4] * 1000)},${Math.round(m[5] * 1000)},${Math.round(m[6] * 1000)},${Math.round(m[8] * 1000)},${Math.round(m[9] * 1000)},${Math.round(m[10] * 1000)},${Math.round(m[12] * 1000)},${Math.round(m[13] * 1000)},${Math.round(m[14] * 1000)}|${Math.round(p[0] * 1000)},${Math.round(p[5] * 1000)}`
          if (projectionKey === lastProjectionKey) return
          lastProjectionKey = projectionKey
          if (stageSize.value.w !== cw || stageSize.value.h !== ch) {
            stageSize.value = { w: cw, h: ch }
          }

          const maxDimY = Math.max(96, safeBottomEdge)
          const maxCalloutY = Math.max(88, safeBottomEdge - 28)

          const pins: ProjectedPin[] = []
          for (const def of anchorDefs) {
            if (props.tourFocusMode && props.activePart && def.id !== props.activePart) {
              continue
            }
            projTmp.copy(def.pos).project(camera)
            if (projTmp.z > 1) continue
            const sx = (projTmp.x * 0.5 + 0.5) * cw
            const sy = (-projTmp.y * 0.5 + 0.5) * ch
            camDirTmp.copy(camera.position).sub(def.pos).normalize()
            const facing = camDirTmp.dot(def.normal)
            const occluded = facing < -0.14
            const alignRight = sx >= cw * 0.5
            const dir = alignRight ? 1 : -1
            const isNarrow = cw < 640
            const padX = isNarrow ? 18 : 24
            const elbowX = Math.max(padX, Math.min(cw - padX, sx + dir * (isNarrow ? 14 : 30)))
            const elbowY = Math.max(68, Math.min(maxCalloutY, sy - 16))
            const maxCalloutW = isNarrow ? 116 : 168
            const endX = alignRight
              ? Math.min(cw - maxCalloutW - 10, elbowX + (isNarrow ? 34 : 88))
              : Math.max(maxCalloutW + 10, elbowX - (isNarrow ? 34 : 88))
            pins.push({
              id: def.id,
              x: sx,
              y: sy,
              elbowX,
              elbowY,
              endX,
              alignRight,
              occluded,
              labelZh: def.labelZh,
              labelEn: def.labelEn,
              subZh: def.subZh,
              subEn: def.subEn,
            })
          }
          projectedPins.value = pins

          if (!showDims) {
            projectedDims.value = { hx: 0, hy: 0, wx: 0, wy: 0, visible: false }
            return
          }
          projTmp.copy(hMid3D).project(camera)
          const hx = Math.max(48, Math.min(cw - 68, (projTmp.x * 0.5 + 0.5) * cw))
          const hy = Math.max(76, Math.min(maxDimY, (-projTmp.y * 0.5 + 0.5) * ch))
          projTmp.copy(wMid3D).project(camera)
          const wx = Math.max(60, Math.min(cw - 60, (projTmp.x * 0.5 + 0.5) * cw))
          const wy = Math.max(88, Math.min(maxDimY, (-projTmp.y * 0.5 + 0.5) * ch))
          projectedDims.value = { hx, hy, wx, wy, visible: true }
        }
        const compositionLift = window.innerWidth <= 760 ? .04 : .22
        target.set(0, .51 + size.y * scale * .5 - compositionLift, 0)
        setView('front', { animated: false })
        // Never expose a partially transparent PBR material as a loading effect.
        // Compile and upload the complete first frame behind the loading veil,
        // then reveal the already opaque artifact as one stable image.
        completeSolid()
        loadingProgress.value = 97
        emit('state-change', 'compiling-first-frame')
        await renderer.compileAsync(scene, camera)
        const readyContainer = container.value
        if (disposed || version !== initializationVersion || !readyContainer) return
        loadingProgress.value = 99
        submitRender()
        modelReady = true
        performanceMonitor.reset()
        const firstFrameReadyAt = performance.now()
        performance.mark(THREE_FIRST_FRAME_MARK)
        readyContainer.dataset.threeReady = 'true'
        readyContainer.dataset.threeReadyAt = String(firstFrameReadyAt)
        window.dispatchEvent(new CustomEvent(THREE_FIRST_FRAME_EVENT, {
          detail: { markName: THREE_FIRST_FRAME_MARK, startTime: firstFrameReadyAt },
        }))
        loadingProgress.value = 100
        loading.value = false
        emit('state-change', 'ready')
        if (props.initialMode === 'points') changeMode('points')
      })().catch(() => {
        fail(viewerCopy.value.loadFailed)
      })
    }, (event) => {
      if (!disposed && version === initializationVersion && event.lengthComputable && event.total > 0) loadingProgress.value = Math.min(96, Math.round((event.loaded / event.total) * 100))
    }, () => {
      fail(viewerCopy.value.loadFailed)
    })

    const resize = () => {
      const width = Math.max(container.value?.clientWidth ?? 1, 1)
      const height = Math.max(container.value?.clientHeight ?? 520, 1)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      composer?.setSize(width, height)
      invalidateSpatialProjection?.()
      updateSpatialProjection?.()
    }
    const observer = new ResizeObserver(resize)
    resources.add(() => observer.disconnect())
    observer.observe(container.value)
    const dockForResize = container.value.closest('.exhibit-scene')?.querySelector('.exhibit-dock')
    if (dockForResize) observer.observe(dockForResize)
    window.addEventListener('resize', resize, { passive: true })
    resources.add(() => window.removeEventListener('resize', resize))
    let canvasVisible = true
    let pageVisible = !document.hidden
    const syncRenderState = () => {
      if (!container.value) return
      container.value.dataset.renderState = pageVisible
        ? canvasVisible ? 'running' : 'paused-offscreen'
        : 'paused-hidden'
    }
    function startRendering() {
      syncRenderState()
      if (disposed || frameId || throttleTimerId || !canvasVisible || !pageVisible) return
      previousRenderTime = 0
      performanceMonitor.reset()
      frameId = requestAnimationFrame(animate)
    }
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      if (disposed) return
      canvasVisible = entry?.isIntersecting ?? true
      if (canvasVisible) startRendering()
      else { cancelCameraMotion(); stopScheduledRender() }
      syncRenderState()
    }, { rootMargin: '120px' })
    resources.add(() => visibilityObserver.disconnect())
    visibilityObserver.observe(container.value)
    const onDocumentVisibility = () => {
      pageVisible = !document.hidden
      if (pageVisible) startRendering()
      else { cancelCameraMotion(); stopScheduledRender() }
      syncRenderState()
    }
    document.addEventListener('visibilitychange', onDocumentVisibility)
    resources.add(() => document.removeEventListener('visibilitychange', onDocumentVisibility))
    let lastTelemetryAt = 0
    let lastTelemetryAzimuth = Number.NaN
    let lastTelemetryDistance = Number.NaN
    function animate(time: number) {
      frameId = 0
      if (disposed || !canvasVisible || !pageVisible) return
      const deltaMs = previousRenderTime ? Math.min(time - previousRenderTime, 64) : 16.67
      previousRenderTime = time
      removeAppliedPointerOffset()
      if (observationTransition && observationPath) {
        const observation = observationTransition
        const elapsed = Math.max(0, time - observation.start)
        const mobileScale = selectExhibitCameraDistanceScale({ width: window.innerWidth })
        const sidePose = observationPath.frames[0]
        if (elapsed < observation.alignDuration) {
          const progress = easeOut(elapsed / observation.alignDuration)
          controls.target.set(
            observation.fromTarget.x + (sidePose.target[0] - observation.fromTarget.x) * progress,
            observation.fromTarget.y + (sidePose.target[1] - observation.fromTarget.y) * progress,
            observation.fromTarget.z + (sidePose.target[2] - observation.fromTarget.z) * progress,
          )
          const offset = interpolateExhibitOrbitOffset(
            observation.fromCamera.clone().sub(observation.fromTarget),
            new THREE.Vector3(...sidePose.camera).sub(new THREE.Vector3(...sidePose.target)).multiplyScalar(mobileScale),
            progress,
          )
          camera.position.set(offset.x, offset.y, offset.z).add(controls.target)
          camera.fov = observation.fromFov + (sidePose.fov - observation.fromFov) * progress
        } else {
          const pathElapsed = elapsed - observation.alignDuration
          const sample = sampleExhibitObservationPath(observationPath, pathElapsed)
          controls.target.set(...sample.target)
          camera.position.set(
            sample.target[0] + (sample.camera[0] - sample.target[0]) * mobileScale,
            sample.target[1] + (sample.camera[1] - sample.target[1]) * mobileScale,
            sample.target[2] + (sample.camera[2] - sample.target[2]) * mobileScale,
          )
          camera.fov = sample.fov
          observationPath.frames.forEach((frame, frameIdx) => {
            const idx = frameIdx as 0 | 1 | 2
            if (!observation.firedKeyframes.has(idx) && pathElapsed >= frame.timeMs) {
              observation.firedKeyframes.add(idx)
              emit('observation-keyframe', { id: OBSERVATION_KEYFRAME_IDS[idx], index: idx })
            }
          })
        }
        camera.updateProjectionMatrix()
        if (elapsed >= observation.alignDuration + observationPath.durationMs) {
          if (!observation.firedKeyframes.has(2)) {
            observation.firedKeyframes.add(2)
            emit('observation-keyframe', { id: 'back', index: 2 })
          }
          observationTransition = undefined
          if (restoreDampingAfterObservation) controls.enableDamping = true
          restoreDampingAfterObservation = false
          emit('observation-path-state', 'complete')
        }
      } else if (cameraTransition) {
        const progress = clamp((time - cameraTransition.start) / cameraTransition.duration)
        const transitionProgress = easeOut(progress)
        controls.target.lerpVectors(cameraTransition.fromTarget, cameraTransition.toTarget, transitionProgress)
        const fromOffset = cameraTransition.from.clone().sub(cameraTransition.fromTarget)
        const toOffset = cameraTransition.to.clone().sub(cameraTransition.toTarget)
        const orbitOffset = interpolateExhibitOrbitOffset(fromOffset, toOffset, transitionProgress)
        camera.position.set(
          controls.target.x + orbitOffset.x,
          controls.target.y + orbitOffset.y,
          controls.target.z + orbitOffset.z,
        )
        if (progress >= 1) cameraTransition = undefined
      }
      controls.update()
      reportObservedView()
      // Throttled <= 15Hz spatial telemetry — silent while stationary
      if (time - lastTelemetryAt >= SPATIAL_TELEMETRY_INTERVAL_MS) {
        const azimuthRad = Math.atan2(
          camera.position.x - controls.target.x,
          camera.position.z - controls.target.z,
        )
        const dist = camera.position.distanceTo(controls.target)
        const span = Math.max(0.001, controls.maxDistance - controls.minDistance)
        const distanceNorm = clamp((dist - controls.minDistance) / span)
        const firstSample = Number.isNaN(lastTelemetryAzimuth) || Number.isNaN(lastTelemetryDistance)
        let dAz = firstSample ? 0 : azimuthRad - lastTelemetryAzimuth
        if (dAz > Math.PI) dAz -= Math.PI * 2
        if (dAz < -Math.PI) dAz += Math.PI * 2
        const dDist = firstSample ? 0 : Math.abs(distanceNorm - lastTelemetryDistance)
        if (!firstSample && (Math.abs(dAz) > 0.004 || dDist > 0.004)) {
          const dtSec = Math.max(0.001, (time - lastTelemetryAt) * 0.001)
          const angularSpeed = Math.abs(dAz) / dtSec
          emit('spatial-telemetry', { azimuthRad, distanceNorm, angularSpeed })
          lastTelemetryAt = time
          lastTelemetryAzimuth = azimuthRad
          lastTelemetryDistance = distanceNorm
        } else if (firstSample) {
          lastTelemetryAt = time
          lastTelemetryAzimuth = azimuthRad
          lastTelemetryDistance = distanceNorm
        }
      }
      if (time - lastPointerMove > 40) targetPointerStrength = 0
      const effectiveMotionTier = selectEffectiveMotionTier(motionTier, document.documentElement.dataset.motionTier)
      const pointerPolicy = resolveExhibitPointerPolicy(effectiveMotionTier, {
        pointerInside,
        controlsActive,
        autoRotate: controls.autoRotate,
        cameraTransitionActive: Boolean(cameraTransition || observationTransition),
        time,
        resumeAt: pointerResumeAt,
        pointCloudIdle: animationState === 'points-idle',
      })
      const { pointerAllowed, amplitude, pointResponseAllowed } = pointerPolicy
      if (effectiveMotionTier === 'static') {
        pointerX = 0
        pointerY = 0
        pointerStrength = 0
      } else {
        pointerX = exponentialStep(pointerX, pointerAllowed ? targetPointerX : 0, deltaMs, 120)
        pointerY = exponentialStep(pointerY, pointerAllowed ? targetPointerY : 0, deltaMs, 120)
        pointerStrength = exponentialStep(pointerStrength, pointerAllowed ? targetPointerStrength : 0, deltaMs, 280)
      }
      appliedCameraOffset.set(pointerX * .12 * amplitude, pointerY * .07 * amplitude, 0)
      appliedTargetOffset.set(pointerX * .025 * amplitude, pointerY * .015 * amplitude, 0)
      camera.position.add(appliedCameraOffset)
      controls.target.add(appliedTargetOffset)
      camera.lookAt(controls.target)
      if (cloudMaterial) {
        cloudMaterial.uniforms.uTime.value = time * .001
        cloudMaterial.uniforms.uPulse.value = !reducedMotion && animationState === 'points-idle' ? .5 + Math.sin(time * .00042) * .5 : 0
        if (pointResponseAllowed) {
          raycaster.setFromCamera(pointerNdc, camera)
          if (raycaster.ray.intersectPlane(pointerPlane, pointerIntersection)) pointerWorld.set(pointerIntersection.x, pointerIntersection.y)
        }
        cloudMaterial.uniforms.uPointer.value.copy(pointerWorld)
        cloudMaterial.uniforms.uPointerStrength.value = pointResponseAllowed ? pointerStrength : 0
      }
      if (dust) {
        dust.rotation.y = reducedMotion ? 0 : time * .000055
        if (dustMaterial) {
          dustMaterial.uniforms.uTime.value = time * .001
          dustMaterial.uniforms.uOpacity.value = activeMode === 'points' || !introComplete ? .86 : .22
          const audioModEnabled = !reducedMotion && selectEffectiveMotionTier(motionTier, document.documentElement.dataset.motionTier) === 'full'
          const clampedEnergy = audioModEnabled && Number.isFinite(props.audioEnergy)
            ? Math.min(1, Math.max(0, props.audioEnergy ?? 0))
            : 0
          dustMaterial.uniforms.uAudioEnergy.value = clampedEnergy
          dustMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1 : 0
        }
      }
      if (transition && cloudMaterial) {
        const progress = clamp((time - transition.start) / transition.duration), eased = smootherStep(progress)
        const mix = transition.fromMix + (transition.toMix - transition.fromMix) * eased
        const linearGather = transition.fromGather + (transition.toGather - transition.fromGather) * eased
        const gather = clamp(linearGather - transition.gatherArc * Math.sin(Math.PI * progress) ** 2)
        setMix(mix, gather)
        if (progress >= 1) {
          const target = transition.toMix
          transition = undefined
          if (target > .5) {
            introComplete = true
            animationState = 'points-idle'
            activeMode = 'points'
            setMix(1, 1)
          } else {
            completeSolid()
          }
        }
      }
      try { submitRender() } catch { fail(viewerCopy.value.unavailable); return }
      updateSpatialProjection?.()
      const measured = softwareRenderer
        ? undefined
        : performanceMonitor.record(time, modelReady && !transition && !cameraTransition && !observationTransition && !pointCloudBusy, quality)
      if (measured && host) host.dataset.renderFpsWindow = measured.fps.toFixed(2)
      if (measured?.quality) {
        quality = measured.quality
        if (host) host.dataset.quality = quality
        emit('quality-change', quality)
        if (quality === 'medium') {
          cloud?.geometry.setDrawRange(0, POINT_COUNTS.medium)
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
          if (cloudMaterial) cloudMaterial.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 1.5)
          composer?.dispose?.()
          composer = undefined
        } else if (quality === 'fallback') {
          requestedMode = 'solid'
          pointCloudAvailable = false
          completeSolid()
          discardPointCloud()
          animationState = 'fallback'
          setPointCloudState('idle')
          renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1))
          renderer.shadowMap.enabled = false
        }
      }
      if (softwareRenderer || lastRenderSubmitMs > 80) {
        const yieldDelay = softwareRenderer
          ? Math.max(90, Math.min(200, Math.round(lastRenderSubmitMs)))
          : Math.min(120, Math.round(lastRenderSubmitMs))
        throttleTimerId = window.setTimeout(() => {
          throttleTimerId = 0
          if (!disposed && canvasVisible && pageVisible && !frameId) {
            frameId = requestAnimationFrame(animate)
          }
        }, yieldDelay)
      } else {
        frameId = requestAnimationFrame(animate)
      }
    }
    resize(); startRendering()
  } catch {
    fail(viewerCopy.value.unavailable)
  }
}

onMounted(initialize)
watch(() => props.modelUrl, initialize)
onBeforeUnmount(() => { initializationVersion += 1; cleanup?.() })
</script>

<template>
  <div class="three-viewer">
  <div
    ref="container"
    class="three-canvas"
    role="region"
    :tabindex="loading || error ? undefined : 0"
    data-cursor="native"
    :aria-label="`${alt}${viewerCopy.aria}`"
    aria-describedby="three-viewer-keyboard-help"
  >
    <span id="three-viewer-keyboard-help" class="sr-only">{{ viewerCopy.keyboardHelp }}</span>
  </div>

    <!-- Real-time 3D Projected Spatial Micro-Light Anchors & 245x200mm Dimension Overlay -->
    <div
      v-if="(showSpatialGuide || tourFocusMode) && !loading && !error && projectedPins.length"
      class="three-spatial-overlay"
      data-testid="three-spatial-overlay"
    >
      <svg
        class="three-spatial-svg"
        :viewBox="`0 0 ${stageSize.w} ${stageSize.h}`"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <template v-for="pin in projectedPins" :key="`line-${pin.id}`">
          <polyline
            v-if="!pin.occluded"
            :points="`${pin.x},${pin.y} ${pin.elbowX},${pin.elbowY} ${pin.endX},${pin.elbowY}`"
            class="three-spatial-leader"
            :class="{ 'is-active': activePart === pin.id }"
          />
        </template>
      </svg>

      <span
        v-if="projectedDims.visible && !tourFocusMode"
        class="three-dim-badge font-mono"
        data-testid="three-dim-height"
        :style="{ transform: `translate3d(${projectedDims.hx}px, ${projectedDims.hy}px, 0)` }"
      >
        H 245 mm
      </span>
      <span
        v-if="projectedDims.visible && !tourFocusMode"
        class="three-dim-badge font-mono"
        data-testid="three-dim-width"
        :style="{ transform: `translate3d(${projectedDims.wx}px, ${projectedDims.wy}px, 0) translateX(-50%)` }"
      >
        Ø 200 mm
      </span>

      <template v-for="pin in projectedPins" :key="pin.id">
        <button
          type="button"
          class="three-spatial-pin"
          :class="{ 'is-occluded': pin.occluded, 'is-active': activePart === pin.id }"
          :style="{ transform: `translate3d(${pin.x}px, ${pin.y}px, 0)` }"
          :aria-label="locale === 'en-US' ? pin.labelEn : pin.labelZh"
          @click="focusPart(pin.id, { animated: true })"
        >
          <span class="three-spatial-pin__halo" aria-hidden="true"></span>
          <span class="three-spatial-pin__core" aria-hidden="true"></span>
        </button>

        <div
          v-if="!pin.occluded"
          class="three-spatial-callout"
          :class="{ 'is-right': pin.alignRight, 'is-left': !pin.alignRight, 'is-active': activePart === pin.id }"
          :style="{ transform: `translate3d(${pin.elbowX}px, ${pin.elbowY}px, 0)` }"
        >
          <strong>{{ locale === 'en-US' ? pin.labelEn : pin.labelZh }}</strong>
          <small>{{ locale === 'en-US' ? pin.subEn : pin.subZh }}</small>
        </div>
      </template>
    </div>

    <Transition name="exhibit-loading">
      <div v-if="loading" class="three-overlay" role="status" aria-live="polite"><div class="exhibit-loader" data-glass="dark"><span class="exhibit-loader__artifact" aria-hidden="true"><i></i><b></b></span><div class="exhibit-loader__copy"><small>DIGITAL OBJECT</small><strong>{{ viewerCopy.loading }}</strong><span class="exhibit-loader__track" aria-hidden="true"><i :style="{ width: `${loadingProgress || 12}%` }"></i></span><em>{{ loadingProgress ? `${loadingProgress}%` : 'LOADING' }}</em></div></div></div>
    </Transition>
    <div v-if="error" class="three-fallback" role="alert" aria-live="assertive"><img :src="coverImageUrl" :alt="alt" decoding="async" /><p>{{ error }}</p><button type="button" @click="initialize">{{ viewerCopy.retry }}</button></div>
  </div>
</template>

<style scoped>
.three-viewer {
  position: relative;
  width: 100%;
  height: 100%;
}
.three-canvas {
  width: 100%;
  height: 100%;
  /* The child canvas owns the device-specific pan-y / none policy. */
  cursor: grab;
}
.three-canvas:focus-visible {
  outline: 3px solid var(--accent-bronze);
  outline-offset: -4px;
}
.three-canvas:active {
  cursor: grabbing;
}
.three-overlay {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: grid;
  place-items: center;
  background: oklch(10% 0.01 165 / 0.72);
  pointer-events: none;
}
.exhibit-loader {
  display: flex;
  align-items: center;
  gap: 1rem;
  min-width: 240px;
  padding: 1rem 1.25rem;
  border-radius: var(--radius-md);
  color: var(--ink-on-dark);
}
.exhibit-loader__copy {
  display: grid;
  gap: 0.35rem;
  flex: 1 1 auto;
  font-size: var(--text-xs);
}
.exhibit-loader__copy small {
  font-size: var(--text-xs);
  color: var(--accent-bronze);
  letter-spacing: 0.1em;
}
.exhibit-loader__copy strong {
  font-size: var(--text-sm);
}
.exhibit-loader__track {
  display: block;
  width: 100%;
  height: 3px;
  border-radius: var(--radius-pill);
  background: oklch(88% 0.02 85 / 0.16);
  overflow: hidden;
}
.exhibit-loader__track i {
  display: block;
  height: 100%;
  background: var(--accent-bronze);
  transition: width 180ms ease;
}
.exhibit-loader__copy em {
  font-style: normal;
  font-family: var(--font-mono);
  color: var(--ink-on-dark-muted);
}
.three-fallback[role="alert"] {
  position: absolute;
  inset: 0;
  z-index: 8;
  display: grid;
  place-content: center;
  grid-template-columns: minmax(0, 32rem);
  grid-template-rows: minmax(0, min(30vh, 16rem)) auto auto;
  place-items: center;
  gap: .75rem;
  padding: 4.5rem 1.25rem 8rem;
  background: oklch(11% 0.01 165 / 0.92);
  color: var(--ink-on-dark);
}
.three-fallback[role="alert"] > img {
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}
.three-fallback[role="alert"] > p {
  margin: 0;
  overflow-wrap: anywhere;
}
.three-fallback[role="alert"] > button {
  justify-self: center;
  min-width: 8rem;
  width: auto;
  min-height: 44px;
  border: 1px solid var(--border-strong);
  border-radius: 8px;
  background: var(--surface-elevated);
  color: var(--ink-primary);
}

@media (max-width: 760px) and (max-height: 700px), (pointer: coarse) and (max-height: 500px) and (max-width: 960px) {
  .three-fallback[role="alert"] {
    grid-template-rows: minmax(0, min(26dvh, 11rem)) auto auto;
    gap: var(--space-2);
    padding: var(--space-3);
  }
}

@media (pointer: coarse) and (orientation: landscape) and (max-height: 400px) and (max-width: 960px) {
  .three-fallback[role="alert"] {
    grid-template-columns: minmax(0, 8rem) minmax(0, 23rem);
    grid-template-rows: auto auto;
    gap: var(--space-2) var(--space-4);
    justify-items: start;
  }
  .three-fallback[role="alert"] > img {
    grid-row: span 2;
    height: min(28dvh, 7rem);
  }
  .three-fallback[role="alert"] > button {
    justify-self: start;
  }
}

/* ── Spatial Micro-Light Anchors & 245x200mm Scale Overlay ── */
.three-spatial-overlay {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  overflow: hidden;
}

.three-spatial-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.three-spatial-leader {
  fill: none;
  stroke: oklch(82% 0.052 78 / 0.45);
  stroke-width: 0.9;
  transition: stroke 180ms ease;
}

.three-spatial-leader.is-active {
  stroke: oklch(88% 0.068 80 / 0.88);
  stroke-width: 1.15;
}

.three-dim-badge {
  position: absolute;
  top: 0;
  left: 0;
  padding: 0.16rem 0.48rem;
  border-radius: var(--radius-xs);
  border: 1px solid oklch(82% 0.052 78 / 0.28);
  background: oklch(14% 0.006 74 / 0.76);
  color: oklch(88% 0.048 80);
  font-size: var(--text-xs);
  line-height: 1.3;
  letter-spacing: 0.04em;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  white-space: nowrap;
}

.three-spatial-pin {
  position: absolute;
  top: -22px;
  left: -22px;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  display: grid;
  place-items: center;
  pointer-events: auto;
  cursor: pointer;
  transition: opacity 220ms var(--ease-curatorial);
}

.three-spatial-pin.is-occluded {
  opacity: 0.18;
  pointer-events: none;
}

.three-spatial-pin__halo {
  position: absolute;
  width: 16px;
  height: 16px;
  border-radius: var(--radius-pill);
  border: 1px solid oklch(86% 0.062 80 / 0.62);
  animation: spatial-pin-breathe 2.4s ease-in-out infinite;
}

.three-spatial-pin.is-active .three-spatial-pin__halo {
  width: 22px;
  height: 22px;
  border-color: oklch(91% 0.072 82 / 0.95);
}

.three-spatial-pin__core {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: oklch(93% 0.055 82);
  box-shadow: 0 0 8px oklch(84% 0.07 78 / 0.65);
}

.three-spatial-callout {
  position: absolute;
  top: -22px;
  left: 0;
  display: grid;
  gap: 1px;
  padding: 0.2rem 0.45rem;
  border-radius: var(--radius-xs);
  background: oklch(14% 0.006 74 / 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: oklch(94% 0.008 82);
  white-space: nowrap;
}

.three-spatial-callout.is-right {
  margin-left: 6px;
  text-align: left;
}

.three-spatial-callout.is-left {
  transform-origin: right center;
  margin-left: -6px;
  translate: -100% 0;
  text-align: right;
}

.three-spatial-callout strong {
  font-size: var(--text-xs);
  font-weight: 600;
  color: oklch(90% 0.048 80);
}

.three-spatial-callout small {
  font-size: var(--text-xs);
  color: oklch(78% 0.01 78);
}

@media (max-width: 760px) {
  .three-spatial-callout {
    max-width: 112px;
    white-space: normal;
    padding: 0.16rem 0.38rem;
  }

  .three-spatial-callout small {
    display: none;
  }
}

@keyframes spatial-pin-breathe {
  0%, 100% { transform: scale(0.88); opacity: 0.52; }
  50% { transform: scale(1.18); opacity: 0.96; }
}
</style>
