<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import MuseumIcon from '../components/MuseumIcon.vue'
import { qualityLabel, type PointCloudQuality } from '../lib/pointCloudQuality'
import { getCuratorialMaterialProfile } from '../lib/curatorialSwatches'
import { artifactPlateTransitionStyle } from '../lib/inkTransitions'
import { readPrefetchCache } from '../lib/prefetch'
import { apiGet } from '../lib/api'
import BottomSheet from '../components/BottomSheet.vue'
import AcousticRuler from '../components/AcousticRuler.vue'
import { GUIDE_ARTIFACT_SLUG, GUIDE_EXHIBIT_SLUG, STONE_EXHIBIT_SLUG, type GuidePartName } from '../lib/guideTypes'
import { useLocale } from '../stores/locale'
import { useTheme } from '../stores/theme'
import { useAudio } from '../stores/audio'
import { useLightPreset, type LightPresetId } from '../stores/lightPreset'
import { guideEnabled, useLuoshengStore } from '../stores/luoshengStore'
import { audioSystem, type NarrationClipId, type NarrationLocale } from '../lib/audioSystem'
import { requiresManualExhibitActivation, selectExhibitModelSource } from '../lib/exhibitInteraction'
import { consumeExhibitRuntimeRecovery, reloadExhibitRuntime } from '../lib/exhibitRuntimeRecovery'
import ExhibitMicroTourBar from '../components/exhibit/ExhibitMicroTourBar.vue'
import BronzeDingObservationPlates from '../components/exhibit/BronzeDingObservationPlates.vue'
import LightPresetSwitcher from '../components/LightPresetSwitcher.vue'
import {
  getExhibitDetailCopy,
  useExhibitTourAndAudio,
  type ExhibitViewerController as ViewerController,
  type ExhibitViewerRuntimeState as ViewerRuntimeState,
  type ExhibitViewName as ViewName,
} from '../composables/useExhibitTourAndAudio'

interface Exhibit {
  slug: string
  title: string
  titleEn?: string | null
  summary: string
  summaryEn?: string | null
  description: string
  descriptionEn?: string | null
  modelUrl: string
  modelFormat: string
  modelSizeBytes: number
  coverImageUrl: string
  mobileModelUrl?: string | null
  mobileModelSizeBytes?: number | null
  displayNo: string
  sourceCredit: string
  sourceUrl: string
  licenseLabel: string
  collectionLocation: string
  artifact: { slug: string; title: string }
}

const route = useRoute()
const LuoshengPreset = guideEnabled
  ? defineAsyncComponent(() => import('../components/LuoshengPreset.vue')) : null
const { locale } = useLocale()
const { isDark } = useTheme()
const audio = useAudio()
const { preset: lightPreset } = useLightPreset()
const exhibit = ref<Exhibit | null>(null)
const NarrationCaptionBar = defineAsyncComponent(() => import('../components/exhibit/NarrationCaptionBar.vue'))
const loading = ref(true)
const guideStore = guideEnabled ? useLuoshengStore() : null

watch([exhibit, loading], ([item, pending]) => {
  if (!guideStore || pending || !item || route.name !== 'exhibit-detail' || route.params.slug !== item.slug) return
  guideStore.setPageContext({
    route: 'exhibit-detail',
    path: route.path,
    title: item.title,
    artifactSlug: item.artifact.slug,
    exhibitSlug: item.slug,
    articleSlug: null,
    viewerState: {
      active: viewerRuntimeState.value === 'ready',
      mode: displayMode.value,
      view: activeView.value,
    },
  })
})

const error = ref('')
const viewer = ref<ViewerController | null>(null)
const acousticRulerRef = ref<InstanceType<typeof AcousticRuler> | null>(null)
const displayMode = ref<'solid' | 'points'>('solid')
const renderQuality = ref<PointCloudQuality>('medium')
const activeView = ref<ViewName>('front')
const desktopDrawerOpen = ref(false)
const mobileInfoOpen = ref(false)
const compactToolsOpen = ref(false)
const compactToolsButton = ref<HTMLButtonElement | null>(null)
const mobileInfoSnapPoint = ref<'medium' | 'full'>('medium')
const viewerRuntimeRequested = ref(false)
const viewerRuntimeState = ref<ViewerRuntimeState>('poster')
const viewerRuntimeError = ref('')
const viewerKey = ref(0)
const preferMobileModel = ref(false)
const pointCloudLoading = ref(false)
const pointCloudFailed = ref(false)
const spatialGuideOpen = ref(false)
const observationPromptDismissed = ref(false)
const observationPathState = ref<'idle' | 'exploring' | 'playing' | 'complete' | 'interrupted'>('idle')
const observationPlates = ref<InstanceType<typeof BronzeDingObservationPlates>>()
const viewerWrap = ref<HTMLElement>()
const focusedPart = ref<GuidePartName | null>(null)
const viewerAudioEnergy = ref(0)
const narrationOpen = ref(false)
const posterImageLoaded = ref(false)
const posterLoopPlaying = ref(false)
const posterLoopFailed = ref(false)
let energyUnsubscribe: (() => void) | null = null
let modelPreloadLink: HTMLLinkElement | undefined
let discoveryCued = false
let awakenCued = false

const STONE_NORMAL_MAP_URL = '/media/exhibits/stone/river-map-stone-normal.webp'
const STONE_RELIEF_AO_MAP_URL = '/media/exhibits/stone/river-map-stone-relief-ao.webp'
const BRONZE_POSTER_LOOP_URL = '/media/exhibits/loops/bronze-ding-poster-loop.mp4'

const ThreeExhibitViewer = defineAsyncComponent({
  loader: () => import('../components/ThreeExhibitViewer.vue'),
  delay: 0,
  onError() {
    clearModelPreload()
    viewerRuntimeError.value = navigator.onLine === false ? copy.value.viewerOffline : copy.value.viewerUnavailable
    viewerRuntimeState.value = 'error'
  },
})

const RakingLightViewer = defineAsyncComponent({
  loader: () => import('../components/RakingLightViewer.vue'),
  delay: 0,
  onError() {
    clearModelPreload()
    viewerRuntimeError.value = navigator.onLine === false ? copy.value.viewerOffline : copy.value.viewerUnavailable
    viewerRuntimeState.value = 'error'
  },
})

const isBronzeDingExhibit = computed(() => exhibit.value?.slug === GUIDE_EXHIBIT_SLUG)
const isStoneRakingExhibit = computed(() => exhibit.value?.slug === STONE_EXHIBIT_SLUG)
const canShowDesktopPosterLoop = computed(() => {
  if (!isBronzeDingExhibit.value || !posterImageLoaded.value || posterLoopFailed.value) return false
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (window.innerWidth < 1024) return false
  if (document.documentElement.dataset.performanceTier !== 'full') return false
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData) return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
})
const exhibitNarrationClipId = computed<NarrationClipId | null>(() => {
  if (isStoneRakingExhibit.value) return 'stone-raking'
  if (!isBronzeDingExhibit.value) return null
  if (tourActive.value) {
    const part = focusedPart.value ?? currentMicroTourStop.value?.part
    if (part === 'ear') return 'ding-ear'
    if (part === 'motif') return 'ding-motif'
    if (part === 'feet') return 'ding-feet'
  }
  return 'ding-discovery'
})
const isDarkroomStage = computed(() => isDark.value || isStoneRakingExhibit.value || displayMode.value === 'points')
const materialProfile = computed(() => getCuratorialMaterialProfile(exhibit.value?.slug ?? exhibit.value?.artifact?.slug))
const siblingExhibit = computed(() => {
  if (!exhibit.value) return null
  if (isBronzeDingExhibit.value) {
    return {
      slug: STONE_EXHIBIT_SLUG,
      badge: 'EXHIBIT 02',
      labelZh: '切换展柜 · 河洛图纹石板',
      labelEn: 'Switch to EXHIBIT 02 · River Map Stone',
    }
  }
  if (isStoneRakingExhibit.value) {
    return {
      slug: GUIDE_EXHIBIT_SLUG,
      badge: 'EXHIBIT 01',
      labelZh: '切换展柜 · 河洛青铜鼎 3D',
      labelEn: 'Switch to EXHIBIT 01 · Bronze Ding 3D',
    }
  }
  return null
})
const copy = computed(() => getExhibitDetailCopy(locale.value, isStoneRakingExhibit.value))
const observationStatusCopy = computed(() => ({
  playing: copy.value.observationPlaying,
  complete: copy.value.observationComplete,
  interrupted: copy.value.observationInterrupted,
  idle: copy.value.observationQuestion,
  exploring: copy.value.observationExplore,
})[observationPathState.value])
const observationAction = computed(() => ({
  idle: copy.value.observationStart,
  exploring: copy.value.observationPlay,
  playing: copy.value.observationStop,
  complete: copy.value.observationReplay,
  interrupted: copy.value.observationPlay,
})[observationPathState.value])

const displayTitle = computed(() => {
  if (!exhibit.value) return copy.value.title
  if (locale.value === 'en-US' && exhibit.value.titleEn?.trim()) return exhibit.value.titleEn.trim()
  return exhibit.value.title || copy.value.title
})
const displayDescription = computed(() => {
  if (!exhibit.value) return ''
  if (locale.value === 'en-US') {
    return exhibit.value.descriptionEn?.trim() || exhibit.value.summaryEn?.trim() || exhibit.value.description || exhibit.value.summary
  }
  return exhibit.value.description || exhibit.value.summary
})
const headerBadge = computed(() => {
  if (exhibit.value?.slug === 'heluo-bronze-ding-3d') return 'EXHIBIT 01'
  return `EXHIBIT ${exhibit.value?.displayNo || '01'}`
})
const fromArtifactPath = computed(() => {
  const from = typeof route.query?.from === 'string' ? route.query.from : ''
  return from.startsWith('/artifacts/') ? from : ''
})
const backDestination = computed(() => fromArtifactPath.value || '/exhibits')
const backLabel = computed(() => {
  if (!fromArtifactPath.value) return copy.value.back
  return locale.value === 'en-US' ? 'Back to artifact' : '返回器物档案'
})
const localizedSourceCredit = computed(() => {
  const raw = exhibit.value?.sourceCredit
  if (!raw) return copy.value.unknownSource
  if (locale.value === 'zh-CN' && raw.includes('Cleveland Museum of Art')) {
    return '克利夫兰艺术博物馆 · 1962.281 CC0 公开馆藏参考'
  }
  return raw
})
const localizedLicenseLabel = computed(() => {
  const raw = exhibit.value?.licenseLabel
  if (!raw) return copy.value.material
  if (locale.value === 'zh-CN') {
    if (raw.includes('CC0 reference')) return 'CC0 公开馆藏参考 · 项目数字重制'
    if (raw.toLowerCase().includes('concept')) return '原创概念光学展项'
  }
  return raw
})
const exhibitFacts = computed(() => [
  { label: copy.value.factLabels[0], value: localizedSourceCredit.value },
  { label: copy.value.factLabels[1], value: localizedLicenseLabel.value },
  { label: copy.value.factLabels[2], value: exhibit.value?.collectionLocation || exhibit.value?.summary || copy.value.noDescription },
])
const views = computed<Array<{ key: ViewName; label: string; thumbnail: string }>>(() => [
  { key: 'front', label: copy.value.views[0], thumbnail: '/media/exhibits/views/bronze-ding-front-thumb.webp' },
  { key: 'left', label: copy.value.views[1], thumbnail: '/media/exhibits/views/bronze-ding-side-thumb.webp' },
  { key: 'right', label: copy.value.views[2], thumbnail: '/media/exhibits/views/bronze-ding-side-thumb.webp' },
  { key: 'back', label: copy.value.views[3], thumbnail: '/media/exhibits/views/bronze-ding-back-thumb.webp' },
  { key: 'top', label: copy.value.views[4], thumbnail: '/media/exhibits/views/bronze-ding-top-thumb.webp' },
])
const tourSteps = computed(() => copy.value.steps)
const activeTourStep = computed(() => displayMode.value === 'points' ? 5 : 1)
const pointCloudTourLabel = computed(() => displayMode.value === 'points' ? copy.value.returnSolidModel : copy.value.pointCloudTour)
const renderedQuality = computed(() => locale.value === 'zh-CN'
  ? qualityLabel(renderQuality.value)
  : ({ high: 'High quality', medium: 'Balanced quality', low: 'Performance mode', mobile: 'Mobile quality', fallback: 'Solid fallback' }[renderQuality.value]))
const activeModel = computed(() => exhibit.value ? selectExhibitModelSource(exhibit.value, preferMobileModel.value) : null)
const viewerInteractive = computed(() => viewerRuntimeState.value === 'ready')
const posterStatus = computed(() => viewerRuntimeState.value === 'error' ? viewerRuntimeError.value || copy.value.viewerUnavailable : copy.value.posterHint)
const formattedModelSize = computed(() => {
  const bytes = activeModel.value?.sizeBytes
  if (!bytes || bytes <= 0) return ''
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${Math.ceil(bytes / 1024)} KB`
})

let detailRequestId = 0
function clearModelPreload() {
  modelPreloadLink?.remove()
  modelPreloadLink = undefined
}

function preloadActiveModel() {
  const modelUrl = activeModel.value?.url
  if (!modelUrl) return
  const resolvedUrl = new URL(modelUrl, window.location.href).href
  if (modelPreloadLink?.isConnected && modelPreloadLink.href === resolvedUrl) return
  clearModelPreload()
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'fetch'
  link.href = resolvedUrl
  link.crossOrigin = 'anonymous'
  link.dataset.heluoThreeModelPreload = 'true'
  document.head.appendChild(link)
  modelPreloadLink = link
}

function teardownEnergySubscription() {
  energyUnsubscribe?.()
  energyUnsubscribe = null
  viewerAudioEnergy.value = 0
}

function resetViewerRuntime() {
  clearModelPreload()
  teardownEnergySubscription()
  audioSystem.setSpatialListener(null)
  audio.stopNarration()
  narrationOpen.value = false
  posterImageLoaded.value = false
  posterLoopPlaying.value = false
  posterLoopFailed.value = false
  closeGuidedTour(true)
  spatialGuideOpen.value = false
  focusedPart.value = null
  discoveryCued = false
  awakenCued = false
  observationPromptDismissed.value = false
  observationPathState.value = 'idle'
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  const manualActivation = requiresManualExhibitActivation({
    coarsePointer,
    saveData: connection?.saveData,
    effectiveType: connection?.effectiveType,
    memoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  })
  preferMobileModel.value = manualActivation || window.innerWidth <= 760
  const hasQueuedViewerAction = Boolean(
    guideStore?.pendingViewerAction && guideStore.pendingViewerAction.exhibitSlug === String(route.params.slug),
  )
  const fromCuratedDetail = route.params.slug === GUIDE_EXHIBIT_SLUG && Boolean(route.query?.focus)
  viewerRuntimeRequested.value = consumeExhibitRuntimeRecovery() || (!manualActivation && !fromCuratedDetail) || hasQueuedViewerAction
  viewerRuntimeState.value = viewerRuntimeRequested.value ? 'activating' : 'poster'
  viewerRuntimeError.value = ''
  viewerKey.value += 1
  viewer.value = null
  displayMode.value = 'solid'
  renderQuality.value = 'medium'
  activeView.value = 'front'
  pointCloudLoading.value = false
  pointCloudFailed.value = false
}

function activateViewer() {
  if (navigator.onLine === false) {
    viewerRuntimeError.value = copy.value.viewerOffline
    viewerRuntimeState.value = 'error'
    return
  }
  if (viewerRuntimeState.value === 'error' && viewerRuntimeError.value) {
    viewerRuntimeState.value = 'activating'
    reloadExhibitRuntime()
    return
  }
  preloadActiveModel()
  viewerRuntimeRequested.value = true
  viewerRuntimeState.value = 'activating'
  viewerRuntimeError.value = ''
  if (!awakenCued) {
    awakenCued = true
    void audioSystem.playInteraction('awaken-bronze', { volume: 0.24 })
    void audio.triggerOpeningCeremony('enter-3d')
  }
}

function handleViewerState(state: ViewerRuntimeState) {
  viewerRuntimeState.value = state
  if (state === 'error') observationPathState.value = 'idle'
  if (state === 'ready' && isBronzeDingExhibit.value) {
    if (!energyUnsubscribe) {
      energyUnsubscribe = audioSystem.subscribeLowBandEnergy((sample) => {
        viewerAudioEnergy.value = sample.active ? sample.lowBand : 0
      })
    }
  } else {
    teardownEnergySubscription()
    audioSystem.setSpatialListener(null)
  }
  if (state === 'ready' && !discoveryCued) {
    discoveryCued = true
    void audioSystem.playNarrative('discovery', { volume: 0.26 })
    acousticRulerRef.value?.triggerRipple(0.5, 0.55)
  }
  if (state === 'ready' || state === 'error') clearModelPreload()
  if (state !== 'error') viewerRuntimeError.value = ''
}

function handleObservationKeyframe(payload: { id: 'side' | 'reveal' | 'back'; index: 0 | 1 | 2 }) {
  const panTable = [-0.22, 0, 0.22] as const
  const rippleTable = [0.28, 0.5, 0.72] as const
  void audioSystem.playSpatialCue('observation-chime', {
    volume: 0.24,
    panOffset: panTable[payload.index] ?? 0,
  })
  acousticRulerRef.value?.triggerRipple(rippleTable[payload.index] ?? 0.5, 0.85)
}

function handleSpatialTelemetry(payload: { azimuthRad: number; distanceNorm: number; angularSpeed: number }) {
  audioSystem.setSpatialListener(payload)
}

type OpticalFeedbackPayload =
  | { kind: 'regime-cross'; regime: 'grazing' | 'overhead'; azimuthDeg: number; elevationDeg: number }
  | { kind: 'compass-detent'; azimuthDeg: number; elevationDeg: number }
  | { kind: 'loupe-toggle'; open: boolean }
  | { kind: 'rubbing-toggle'; rubbing: boolean }

function handleOpticalFeedback(payload: OpticalFeedbackPayload) {
  if (payload.kind === 'regime-cross' || payload.kind === 'compass-detent') {
    const rad = (payload.azimuthDeg * Math.PI) / 180
    const panOffset = Math.sin(rad) * 0.28
    void audioSystem.playSpatialCue('raking-tick', {
      volume: payload.kind === 'regime-cross' ? 0.2 : 0.14,
      panOffset,
    })
    acousticRulerRef.value?.triggerRipple(0.5 + Math.sin(rad) * 0.26, payload.kind === 'regime-cross' ? 0.62 : 0.42)
    return
  }
  if (payload.kind === 'loupe-toggle') {
    void audioSystem.playSpatialCue('loupe-latch', { volume: 0.22 })
    acousticRulerRef.value?.triggerRipple(0.62, 0.65)
    return
  }
  if (payload.kind === 'rubbing-toggle') {
    void audioSystem.playSpatialCue('rubbing-brush', { volume: 0.24 })
    acousticRulerRef.value?.triggerRipple(0.38, 0.72)
  }
}

function handleLightPresetSelect(preset: LightPresetId) {
  viewer.value?.setLightPreset?.(preset)
  acousticRulerRef.value?.triggerRipple(0.5, 0.55)
}

async function toggleExhibitNarration() {
  const clipId = exhibitNarrationClipId.value
  if (!clipId) return
  if (narrationOpen.value) {
    narrationOpen.value = false
    audio.stopNarration()
    return
  }
  narrationOpen.value = true
  const narrationLocale: NarrationLocale = locale.value === 'en-US' ? 'en-US' : 'zh-CN'
  await audio.playNarration(clipId, narrationLocale)
}

function handlePointCloudState(state: 'idle' | 'loading' | 'ready' | 'error') {
  pointCloudLoading.value = state === 'loading'
  pointCloudFailed.value = state === 'error'
}

async function load() {
  const requestId = ++detailRequestId
  resetViewerRuntime()
  const path = `/exhibits/${encodeURIComponent(String(route.params.slug))}`
  const prefetched = readPrefetchCache<Exhibit>(path)
  if (prefetched) {
    exhibit.value = prefetched
    error.value = ''
    loading.value = false
    await nextTick()
    return
  }
  loading.value = true
  error.value = ''
  exhibit.value = null
  try {
    const result = await apiGet<Exhibit>(path)
    if (requestId === detailRequestId) exhibit.value = result
  } catch (reason) {
    if (requestId === detailRequestId) error.value = reason instanceof Error ? reason.message : copy.value.loadFailed
  } finally {
    if (requestId !== detailRequestId) return
    loading.value = false
    await nextTick()
  }
  if (requestId === detailRequestId && exhibit.value === null) loading.value = false
}

const {
  tourActive,
  tourPlaying,
  currentMicroTourStop,
  showDarkroomInvite,
  darkroomInviteCopy,
  acceptDarkroomInvite,
  dismissDarkroomInvite,
  clearGuidedTour,
  interruptGuidedTour,
  startGuidedTour,
  stepGuidedTour,
  toggleGuidedTourPlay,
  closeGuidedTour,
  handlePartFocus,
} = useExhibitTourAndAudio({
  route,
  locale,
  loading,
  exhibit,
  isBronzeDingExhibit,
  isStoneRakingExhibit,
  isDarkTheme: isDark,
  viewer,
  viewerRuntimeState,
  viewerInteractive,
  displayMode,
  activeView,
  compactToolsOpen,
  spatialGuideOpen,
  focusedPart,
  mobileInfoOpen,
  acousticRulerRef,
  audio,
  guideStore,
  activateViewer,
  selectMode,
})

function selectMode(mode: 'solid' | 'points') {
  if (!viewerInteractive.value || (mode === 'points' && pointCloudLoading.value)) return
  interruptGuidedTour()
  if (mode !== displayMode.value) {
    acousticRulerRef.value?.triggerRipple(0.5, 0.65)
  }
  viewer.value?.setMode(mode)
}

function togglePointCloud() { selectMode(displayMode.value === 'points' ? 'solid' : 'points') }
function chooseView(view: ViewName) { if (!viewerInteractive.value) return; interruptGuidedTour(); focusedPart.value = null; activeView.value = view; viewer.value?.setView(view, { animated: true }) }
function chooseObservationView(view: 'side' | 'back', fromPlate = false) {
  if (!viewerInteractive.value) return
  interruptGuidedTour()
  focusedPart.value = null
  if (view === 'side') {
    observationPathState.value = 'exploring'
    spatialGuideOpen.value = false
  }
  activeView.value = view === 'side' ? 'left' : 'back'
  viewer.value?.setObservationView(view)
  if (fromPlate) {
    window.scrollTo({ top: 0, behavior: 'instant' })
    focusViewer()
  }
}
function focusViewer() {
  viewerWrap.value?.querySelector<HTMLElement>('.three-canvas')?.focus({ preventScroll: true })
}
function onObservationDirection(direction: 'side' | 'back' | null) {
  if (tourActive.value || observationPromptDismissed.value || observationPathState.value === 'idle' || observationPathState.value === 'playing') return
  if (direction === 'back') observationPathState.value = 'complete'
  else if (observationPathState.value === 'complete') observationPathState.value = 'exploring'
}
function startObservationPath() {
  if (!viewerInteractive.value || !isBronzeDingExhibit.value) return
  interruptGuidedTour()
  if (observationPathState.value === 'idle') return chooseObservationView('side')
  if (observationPathState.value === 'playing') viewer.value?.cancelObservationPath()
  else viewer.value?.playObservationPath()
}
function handleObservationPathState(state: 'playing' | 'complete' | 'interrupted') {
  observationPathState.value = state
}
function dismissObservationPrompt() {
  viewer.value?.cancelObservationPath()
  observationPromptDismissed.value = true
  focusViewer()
}
function handleViewerInteraction() {
  if (observationPathState.value === 'playing') observationPathState.value = 'interrupted'
  interruptGuidedTour()
}
function rotateViewer() { if (!viewerInteractive.value) return; interruptGuidedTour(); viewer.value?.rotate() }
function zoomInViewer() { if (!viewerInteractive.value) return; interruptGuidedTour(); viewer.value?.zoomIn() }
function zoomOutViewer() { if (!viewerInteractive.value) return; interruptGuidedTour(); viewer.value?.zoomOut() }
function reset() { if (!viewerInteractive.value) return; interruptGuidedTour(); focusedPart.value = null; activeView.value = 'front'; viewer.value?.resetView() }

onMounted(load)
watch(() => route.params.slug, () => {
  compactToolsOpen.value = false
  void load()
})

function closeCompactTools(event: KeyboardEvent) {
  if (!compactToolsOpen.value || event.defaultPrevented) return
  compactToolsOpen.value = false
  compactToolsButton.value?.focus()
}
watch(isDarkroomStage, (darkroom) => {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.exhibitDarkroom = darkroom ? 'true' : 'false'
  }
}, { immediate: true })

watch(exhibitNarrationClipId, (nextClip, prevClip) => {
  if (!narrationOpen.value || !nextClip || nextClip === prevClip) return
  if (audio.narration.value.state === 'playing'
    || audio.narration.value.state === 'caption-only'
    || audio.narration.value.state === 'paused') {
    const narrationLocale: NarrationLocale = locale.value === 'en-US' ? 'en-US' : 'zh-CN'
    void audio.playNarration(nextClip, narrationLocale)
  }
})

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.exhibitDarkroom
  }
  clearGuidedTour()
  teardownEnergySubscription()
  audioSystem.setSpatialListener(null)
  audioSystem.setSpaceAcoustic('default')
  audio.stopNarration()
  clearModelPreload()
})
</script>

<template>
  <section v-if="loading" class="state-panel detail-state">{{ copy.loading }}</section>
  <section v-else-if="error" class="state-panel detail-state">
    <h1>{{ copy.loadFailed }}</h1>
    <p>{{ error }}</p>
    <RouterLink class="fluid-button fluid-button--secondary" to="/exhibits">{{ copy.backGallery }}</RouterLink>
  </section>

  <section v-else-if="exhibit" class="immersive-exhibit" data-motion-page="exhibit-detail">
    <section
      class="exhibit-scene"
      :class="{
        'exhibit-scene--raking': isStoneRakingExhibit,
        'is-light-gallery': !isDarkroomStage,
        'is-tools-open': compactToolsOpen,
        'is-viewer-ready': viewerInteractive,
        'is-tour-active': tourActive,
      }"
      :data-display-mode="displayMode"
      :data-darkroom="isDarkroomStage ? 'true' : 'false'"
      @keydown.esc="closeCompactTools"
    >
      <!-- Module 1: Frameless Top Floating Bar -->
      <header class="darkroom-topbar" data-motion="scene-label">
        <div class="darkroom-topbar__left">
          <RouterLink class="darkroom-back" :to="backDestination" :aria-label="backLabel">
            <span class="darkroom-back__full">← {{ backLabel }}</span>
            <span v-if="locale === 'en-US'" class="darkroom-back__compact" aria-hidden="true">← Gallery</span>
          </RouterLink>
          <RouterLink
            v-if="siblingExhibit"
            class="darkroom-exhibit-switch"
            data-testid="darkroom-sibling-switch"
            :to="`/exhibits/${siblingExhibit.slug}`"
          >
            <span class="font-mono">{{ siblingExhibit.badge }}</span>
            <span>⇄ {{ locale === 'en-US' ? (isBronzeDingExhibit ? 'Stone Relief' : 'Bronze Ding') : (isBronzeDingExhibit ? '图纹石板' : '青铜鼎 3D') }}</span>
          </RouterLink>
        </div>
        <div class="darkroom-title">
          <span class="font-mono">{{ headerBadge }}</span>
          <i aria-hidden="true">·</i>
          <h1>{{ displayTitle }}</h1>
        </div>
        <div class="darkroom-topbar__actions">
          <button
            v-if="isBronzeDingExhibit && viewerRuntimeState === 'ready'"
            class="darkroom-spatial-toggle"
            :class="{ 'is-active': spatialGuideOpen }"
            data-testid="spatial-guide-toggle"
            type="button"
            :aria-pressed="spatialGuideOpen"
            @click="spatialGuideOpen = !spatialGuideOpen"
          >
            <span class="darkroom-spatial-toggle__star" aria-hidden="true">✦</span>
            <span>{{ copy.spatialGuide }}</span>
          </button>
          <button
            v-if="isBronzeDingExhibit && viewerRuntimeState === 'ready'"
            class="darkroom-spatial-toggle"
            :class="{ 'is-active': tourActive }"
            data-testid="start-micro-tour"
            type="button"
            :aria-pressed="tourActive"
            @click="tourActive ? closeGuidedTour() : startGuidedTour(0, false)"
          >
            <span>{{ copy.microTourBtn }}</span>
          </button>
          <button
            v-if="exhibitNarrationClipId && viewerRuntimeState === 'ready'"
            class="darkroom-spatial-toggle"
            :class="{ 'is-active': narrationOpen }"
            data-testid="toggle-narration-guide"
            type="button"
            :aria-pressed="narrationOpen"
            @click="toggleExhibitNarration"
          >
            <span>{{ copy.curatorialGuideBtn }}</span>
          </button>
          <button
            class="darkroom-drawer-toggle"
            type="button"
            :aria-expanded="desktopDrawerOpen"
            @click="desktopDrawerOpen = !desktopDrawerOpen"
          >
            <MuseumIcon name="info-filled" />
            <span>{{ desktopDrawerOpen ? copy.closeDrawer : copy.openDrawer }}</span>
          </button>
          <button
            v-if="viewerInteractive || (viewerRuntimeRequested && viewerRuntimeState === 'error' && !viewerRuntimeError)"
            class="mobile-exhibit-info-trigger"
            type="button"
            :aria-label="copy.info"
            aria-haspopup="dialog"
            :aria-expanded="mobileInfoOpen"
            @click="mobileInfoOpen = true"
          >
            <MuseumIcon name="info-filled" />
            <span class="mobile-exhibit-info-trigger__full">{{ copy.info }}</span>
            <span v-if="locale === 'en-US'" class="mobile-exhibit-info-trigger__compact" aria-hidden="true">Details</span>
          </button>
        </div>
      </header>

      <Transition name="audio-panel">
        <div
          v-if="showDarkroomInvite"
          class="darkroom-invite"
          :data-glass="isDarkroomStage ? 'dark' : 'light'"
          data-testid="darkroom-audio-invite"
          role="region"
          :aria-label="darkroomInviteCopy.text"
        >
          <button
            type="button"
            class="darkroom-invite__enable"
            data-testid="darkroom-invite-enable"
            @click="acceptDarkroomInvite"
          >
            <span class="darkroom-invite__dot" aria-hidden="true"></span>
            <span>{{ darkroomInviteCopy.text }}</span>
            <em>{{ darkroomInviteCopy.enable }}</em>
          </button>
          <button
            type="button"
            class="darkroom-invite__dismiss"
            data-testid="darkroom-invite-dismiss"
            :aria-label="darkroomInviteCopy.dismiss"
            @click="dismissDarkroomInvite"
          >
            ×
          </button>
        </div>
      </Transition>

      <!-- Full-bleed Studio Darkroom 3D / Optical Stage -->
      <div ref="viewerWrap" class="exhibit-viewer-wrap" :data-viewer-state="viewerRuntimeState">
        <RakingLightViewer
          v-if="viewerRuntimeRequested && isStoneRakingExhibit && activeModel"
          :key="`raking-${viewerKey}`"
          ref="viewer"
          :image-url="activeModel.url"
          :normal-map-url="STONE_NORMAL_MAP_URL"
          :relief-ao-map-url="STONE_RELIEF_AO_MAP_URL"
          :light-preset="lightPreset"
          :alt="displayTitle"
          initial-mode="solid"
          @mode-change="displayMode = $event"
          @view-change="activeView = $event"
          @part-focus="handlePartFocus"
          @user-interact="interruptGuidedTour"
          @optical-feedback="handleOpticalFeedback"
          @quality-change="renderQuality = $event"
          @state-change="handleViewerState"
          @point-cloud-state="handlePointCloudState"
        />
        <ThreeExhibitViewer
          v-else-if="viewerRuntimeRequested && activeModel"
          :key="viewerKey"
          ref="viewer"
          :model-url="activeModel.url"
          :cover-image-url="exhibit.coverImageUrl"
          :alt="displayTitle"
          :enable-point-cloud="true"
          :show-spatial-guide="spatialGuideOpen && !tourActive"
          :tour-focus-mode="tourActive"
          :active-part="focusedPart"
          :light-preset="lightPreset"
          :audio-energy="viewerAudioEnergy"
          initial-mode="solid"
          @mode-change="displayMode = $event"
          @view-change="activeView = $event"
          @part-focus="handlePartFocus"
          @user-interact="handleViewerInteraction"
          @observation-path-state="handleObservationPathState"
          @observation-direction="onObservationDirection"
          @observation-keyframe="handleObservationKeyframe"
          @spatial-telemetry="handleSpatialTelemetry"
          @quality-change="renderQuality = $event"
          @state-change="handleViewerState"
          @point-cloud-state="handlePointCloudState"
        />

        <div
          v-if="viewerInteractive && !desktopDrawerOpen"
          class="exhibit-light-presets"
        >
          <LightPresetSwitcher
            variant="inline"
            :darkroom="isDarkroomStage"
            @select="handleLightPresetSelect"
          />
        </div>

        <aside
          v-if="isBronzeDingExhibit && viewerRuntimeState === 'ready' && !observationPromptDismissed && !tourActive"
          class="bronze-observation-invite"
          data-testid="bronze-observation-invite"
          :aria-label="copy.observationQuestion"
        >
          <p class="bronze-observation-invite__status" role="status" aria-atomic="true">{{ observationStatusCopy }}</p>
          <div class="bronze-observation-invite__actions">
            <button
              type="button"
              class="bronze-observation-invite__start"
              data-testid="start-observation-path"
              @click="startObservationPath"
            >
              {{ observationAction }}
            </button>
            <template v-if="observationPathState !== 'idle'">
              <button type="button" @click="chooseObservationView('side')">{{ copy.observationSide }}</button>
              <button type="button" @click="chooseObservationView('back')">{{ copy.observationBack }}</button>
            </template>
            <button type="button" data-testid="compare-observation" @click="viewer?.cancelObservationPath(); observationPlates?.focusHeading()">{{ copy.observationCompare }}</button>
            <button type="button" class="bronze-observation-invite__close" :aria-label="copy.observationDismiss" :title="copy.observationDismiss" @click="dismissObservationPrompt"><MuseumIcon name="close" /></button>
          </div>
        </aside>

        <!-- Poster / Activation State -->
        <div
          v-if="!viewerRuntimeRequested || viewerRuntimeState === 'activating' || (viewerRuntimeState === 'error' && viewerRuntimeError)"
          class="three-viewer three-viewer--poster"
        >
          <div class="three-fallback three-fallback--activation" role="status" aria-live="polite">
            <img
              :src="exhibit.coverImageUrl"
              :alt="displayTitle"
              :class="{ 'is-replaced-by-loop': posterLoopPlaying }"
              :style="artifactPlateTransitionStyle(exhibit.artifact.slug)"
              decoding="async"
              fetchpriority="high"
              @load="posterImageLoaded = true"
            />
            <video
              v-if="canShowDesktopPosterLoop"
              class="viewer-poster-loop"
              :class="{ 'is-playing': posterLoopPlaying }"
              data-testid="bronze-poster-loop"
              :src="BRONZE_POSTER_LOOP_URL"
              autoplay
              muted
              playsinline
              loop
              preload="none"
              aria-hidden="true"
              @playing="posterLoopPlaying = true"
              @error="posterLoopFailed = true; posterLoopPlaying = false"
            />
            <div class="viewer-poster-copy">
              <span class="viewer-poster-badge font-mono">{{ headerBadge }}</span>
              <p>
                {{ viewerRuntimeState === 'activating' ? copy.preparingViewer : posterStatus }}
                <small v-if="formattedModelSize">{{ copy.modelSize }}：{{ formattedModelSize }}</small>
              </p>
              <div v-if="viewerRuntimeState !== 'activating'" class="viewer-poster-actions">
                <button class="viewer-poster-start" type="button" @click="activateViewer">
                  <MuseumIcon name="video-play" />
                  <span>{{ viewerRuntimeState === 'error' ? copy.retryViewer : copy.enterViewer }}</span>
                </button>
                <button
                  class="viewer-poster-info"
                  type="button"
                  aria-haspopup="dialog"
                  :aria-expanded="mobileInfoOpen"
                  @click="mobileInfoOpen = true"
                >
                  <MuseumIcon name="info-filled" />
                  <span>{{ copy.info }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Interruptible 3-Step Guided Micro-Tour Bar -->
      <ExhibitMicroTourBar
        v-if="tourActive && isBronzeDingExhibit && viewerRuntimeState === 'ready' && currentMicroTourStop"
        :stop="currentMicroTourStop"
        :playing="tourPlaying"
        :copy="copy"
        @step="stepGuidedTour"
        @toggle-play="toggleGuidedTourPlay"
        @close="closeGuidedTour"
      />

      <!-- Curatorial Narration & Synchronized Caption Bar -->
      <NarrationCaptionBar
        v-if="exhibitNarrationClipId && narrationOpen && viewerRuntimeState === 'ready'"
        :clip-id="exhibitNarrationClipId"
        variant="floating"
        :darkroom="isDarkroomStage"
        :open="narrationOpen"
        @close="narrationOpen = false"
      />

      <!-- Module 3: Collapsible Right Specimen Plaque Drawer (Desktop) -->
      <aside
        class="exhibit-panel exhibit-panel-desktop"
        :class="{ 'is-open': desktopDrawerOpen }"
        :data-glass="isDarkroomStage ? 'dark' : 'light'"
        data-motion="exhibit-panel"
        :aria-hidden="!desktopDrawerOpen"
      >
        <div class="exhibit-panel-heading" data-motion="panel-heading">
          <div class="exhibit-panel-title">
            <p class="font-mono">{{ headerBadge }} · DIGITAL COLLECTION</p>
            <h2>{{ displayTitle }}</h2>
          </div>
          <button class="exhibit-panel-close" type="button" :aria-label="copy.closeDrawer" @click="desktopDrawerOpen = false">×</button>
        </div>

        <p v-if="displayDescription" class="exhibit-panel-summary">{{ displayDescription }}</p>

        <dl class="exhibit-facts">
          <div v-for="fact in exhibitFacts" :key="fact.label" data-motion="panel-fact">
            <dt>{{ fact.label }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        </dl>

        <section
          v-if="materialProfile"
          class="curatorial-material-block curatorial-material-block--darkroom"
          data-testid="exhibit-mineral-swatches"
          :aria-label="locale === 'en-US' ? 'Mineral palette and craft clues' : '器物矿物色谱与工艺线索'"
        >
          <div class="curatorial-material-block__head">
            <span>{{ locale === 'en-US' ? 'MINERAL PALETTE' : '器物矿物色谱' }}</span>
          </div>
          <ul class="mineral-swatch-row">
            <li v-for="swatch in materialProfile.swatches" :key="swatch.nameEn" class="mineral-swatch-item">
              <span class="mineral-swatch-dot" :style="{ background: swatch.oklch }" aria-hidden="true"></span>
              <span class="mineral-swatch-meta">
                <strong>{{ locale === 'en-US' ? swatch.nameEn : swatch.nameZh }}</strong>
              </span>
            </li>
          </ul>
          <ul class="craft-clue-list">
            <li v-for="clue in materialProfile.craftClues" :key="clue.en" class="craft-clue-tag">
              {{ locale === 'en-US' ? clue.en : clue.zh }}
            </li>
          </ul>
        </section>

        <p class="render-quality" aria-live="polite">
          <i aria-hidden="true"></i>
          <span>{{ pointCloudLoading ? copy.pointCloudLoading : pointCloudFailed ? copy.pointCloudFailed : `${renderedQuality} · ${displayMode === 'points' ? copy.particles : copy.pbr}` }}</span>
        </p>

        <div class="tour-route">
          <p class="tour-route__label">{{ copy.tour }} <span class="font-mono">{{ activeTourStep }} / 6</span></p>
          <p v-if="pointCloudFailed" class="point-cloud-error" role="status">{{ copy.pointCloudFailed }}</p>
          <ol v-else :aria-label="copy.tour">
            <li
              v-for="(step, index) in tourSteps"
              :key="step"
              :class="{ active: activeTourStep === index + 1 }"
              :aria-current="activeTourStep === index + 1 ? 'step' : undefined"
            >
              <button
                v-if="index === 4"
                type="button"
                :aria-label="pointCloudTourLabel"
                :aria-pressed="displayMode === 'points'"
                :disabled="!viewerInteractive || pointCloudLoading || (!isStoneRakingExhibit && renderQuality === 'fallback')"
                @click="togglePointCloud"
              >
                {{ pointCloudLoading ? copy.pointCloudBusy : pointCloudTourLabel }}
              </button>
              <span v-else>{{ step }}</span>
            </li>
          </ol>
        </div>

        <div class="exhibit-panel-actions">
          <RouterLink class="panel-cta-primary" data-motion="panel-action" :to="`/artifacts/${exhibit.artifact.slug}`">{{ copy.artifact }} →</RouterLink>
          <RouterLink v-if="siblingExhibit" class="panel-cta-secondary" data-motion="panel-action" :to="`/exhibits/${siblingExhibit.slug}`">
            {{ locale === 'en-US' ? siblingExhibit.labelEn : siblingExhibit.labelZh }}
          </RouterLink>
          <RouterLink class="panel-cta-secondary" data-motion="panel-action" to="/appointment">{{ copy.booking }}</RouterLink>
        </div>
      </aside>

      <!-- Module 2: Centered Floating Pill Dock -->
      <InlineStatus v-if="pointCloudFailed" kind="error" :message="copy.pointCloudFailed" class="exhibit-point-cloud-status" />
      <section class="exhibit-dock" :data-glass="isDarkroomStage ? 'dark' : 'light'" data-motion="exhibit-dock">
        <div class="dock-section" data-motion="dock-section">
          <div
            class="dock-mode-switch"
            role="group"
            :aria-label="copy.modeGroup"
            :data-mode="displayMode"
          >
            <button
              type="button"
              :class="{ active: displayMode === 'solid' }"
              :aria-label="displayMode === 'points' ? copy.returnSolid : copy.solidModel"
              :aria-pressed="displayMode === 'solid'"
              :disabled="!viewerInteractive"
              @click="selectMode('solid')"
            >
              <MuseumIcon name="box" />
              <span>{{ displayMode === 'points' ? copy.returnSolid : copy.solidModel }}</span>
            </button>
            <button
              type="button"
              :class="{ active: displayMode === 'points' }"
              :aria-label="displayMode === 'points' ? copy.pointsOn : copy.pointCloudMode"
              :aria-pressed="displayMode === 'points'"
              :aria-busy="pointCloudLoading"
              :title="!isStoneRakingExhibit && renderQuality === 'fallback' ? (locale === 'en-US' ? 'Point cloud paused on constrained frame rate' : '当前设备帧率较低，已维持实体模型稳定视图') : undefined"
              :disabled="!viewerInteractive || pointCloudLoading || (!isStoneRakingExhibit && renderQuality === 'fallback')"
              @click="selectMode('points')"
            >
              <MuseumIcon :name="pointCloudLoading ? 'loading' : 'connection'" :class="{ 'is-spinning': pointCloudLoading }" />
              <span>{{ pointCloudLoading ? copy.pointCloudBusy : displayMode === 'points' ? copy.pointsOn : copy.pointCloudMode }}</span>
            </button>
          </div>
        </div>

        <div class="dock-divider" aria-hidden="true"></div>

        <div class="dock-section view-switcher" data-motion="dock-section">
          <div role="group" :aria-label="copy.viewsTitle">
            <button
              v-for="view in views"
              :key="view.key"
              type="button"
              :class="{ active: activeView === view.key }"
              :data-view="view.key"
              :aria-label="view.label"
              :aria-pressed="activeView === view.key"
              :disabled="!viewerInteractive"
              @click="chooseView(view.key)"
            >
              <span>{{ view.label }}</span>
            </button>
          </div>
        </div>

        <div class="dock-divider" aria-hidden="true"></div>

        <div class="dock-section viewer-tools" data-motion="dock-section" role="group" :aria-label="copy.toolsAria">
          <button data-motion="exhibit-tool" type="button" :aria-label="copy.tools[0]" :title="copy.tools[0]" :disabled="!viewerInteractive" @click="rotateViewer">↻</button>
          <button data-motion="exhibit-tool" type="button" :aria-label="copy.tools[1]" :title="copy.tools[1]" :disabled="!viewerInteractive" @click="zoomInViewer">＋</button>
          <button data-motion="exhibit-tool" type="button" :aria-label="copy.tools[2]" :title="copy.tools[2]" :disabled="!viewerInteractive" @click="zoomOutViewer">−</button>
          <button data-motion="exhibit-tool" type="button" :aria-label="copy.tools[3]" :title="copy.tools[3]" :disabled="!viewerInteractive" @click="reset">◇</button>
        </div>
        <button
          ref="compactToolsButton"
          class="compact-exhibit-tools"
          type="button"
          data-testid="compact-exhibit-tools"
          :aria-expanded="compactToolsOpen"
          :aria-label="locale === 'en-US' ? 'Exhibit tools' : '展项工具'"
          @click="compactToolsOpen = !compactToolsOpen"
        ><MuseumIcon name="setting" /></button>
      </section>

      <div
        class="exhibit-scene__ruler"
        :aria-hidden="tourActive ? 'true' : undefined"
        :data-tour-focus-hidden="tourActive ? 'true' : 'false'"
      >
        <AcousticRuler
          ref="acousticRulerRef"
          variant="darkroom"
          :visual-mode="displayMode"
          :light-gallery="!isDarkroomStage"
          :show-placard="false"
          :default-track="exhibit.slug === 'heluo-bronze-ding-3d' ? 'bronze' : 'reading'"
        />
      </div>
    </section>

    <BronzeDingObservationPlates
      v-if="isBronzeDingExhibit && exhibit"
      ref="observationPlates"
      :interactive="viewerInteractive"
      :slug="exhibit.slug"
      :title="exhibit.title"
      :title-en="exhibit.titleEn"
      @view-select="chooseObservationView($event, true)"
    />

    <LuoshengPreset
      v-if="LuoshengPreset && exhibit.slug === GUIDE_EXHIBIT_SLUG && exhibit.artifact.slug === GUIDE_ARTIFACT_SLUG"
      :exhibit-slug="GUIDE_EXHIBIT_SLUG"
    />

    <BottomSheet
      :open="mobileInfoOpen"
      :title="copy.infoTitle"
      :snap-point="mobileInfoSnapPoint"
      @close="mobileInfoOpen = false"
      @update:snap-point="mobileInfoSnapPoint = $event"
    >
      <div class="mobile-exhibit-info">
        <h2>{{ displayTitle }}</h2>
        <p v-if="displayDescription" class="mobile-exhibit-summary">{{ displayDescription }}</p>
        <dl class="mobile-exhibit-facts">
          <div v-for="fact in exhibitFacts" :key="fact.label">
            <dt>{{ fact.label }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        </dl>
        <section v-if="materialProfile" class="curatorial-material-block">
          <div class="curatorial-material-block__head">
            <span>{{ locale === 'en-US' ? 'MINERAL PALETTE' : '器物矿物色谱' }}</span>
          </div>
          <ul class="mineral-swatch-row">
            <li v-for="swatch in materialProfile.swatches" :key="swatch.nameEn" class="mineral-swatch-item">
              <span class="mineral-swatch-dot" :style="{ background: swatch.oklch }" aria-hidden="true"></span>
              <span class="mineral-swatch-meta">
                <strong>{{ locale === 'en-US' ? swatch.nameEn : swatch.nameZh }}</strong>
              </span>
            </li>
          </ul>
          <ul class="craft-clue-list">
            <li v-for="clue in materialProfile.craftClues" :key="clue.en" class="craft-clue-tag">
              {{ locale === 'en-US' ? clue.en : clue.zh }}
            </li>
          </ul>
        </section>
        <div class="mobile-mode-switch" role="group" :aria-label="copy.renderMode">
          <button type="button" :class="{ active: displayMode === 'solid' }" :aria-pressed="displayMode === 'solid'" :disabled="!viewerInteractive" @click="selectMode('solid')">{{ copy.solid }}</button>
          <button type="button" :class="{ active: displayMode === 'points' }" :aria-pressed="displayMode === 'points'" :aria-busy="pointCloudLoading" :title="!isStoneRakingExhibit && renderQuality === 'fallback' ? (locale === 'en-US' ? 'Point cloud paused on constrained frame rate' : '当前设备帧率较低，已维持实体模型稳定视图') : undefined" :disabled="!viewerInteractive || pointCloudLoading || (!isStoneRakingExhibit && renderQuality === 'fallback')" @click="selectMode('points')">{{ pointCloudLoading ? copy.pointCloudBusy : copy.points }}</button>
        </div>
        <div v-if="viewerInteractive" class="mobile-light-presets">
          <p class="mobile-light-presets__label">{{ copy.lightPresetTitle }}</p>
          <LightPresetSwitcher
            variant="inline"
            :darkroom="false"
            @select="handleLightPresetSelect"
          />
        </div>
        <NarrationCaptionBar
          v-if="exhibitNarrationClipId && viewerInteractive"
          :clip-id="exhibitNarrationClipId"
          variant="inline"
          :darkroom="false"
        />
        <p v-if="pointCloudFailed" class="point-cloud-error" role="status">{{ copy.pointCloudFailed }}</p>
        <div class="exhibit-panel-actions">
          <RouterLink class="fluid-button fluid-button--primary fluid-button--block" :to="`/artifacts/${exhibit.artifact.slug}`">{{ copy.artifact }} →</RouterLink>
          <RouterLink v-if="siblingExhibit" class="fluid-button fluid-button--secondary fluid-button--block" :to="`/exhibits/${siblingExhibit.slug}`">
            {{ locale === 'en-US' ? siblingExhibit.labelEn : siblingExhibit.labelZh }}
          </RouterLink>
          <RouterLink class="fluid-button fluid-button--secondary fluid-button--block" to="/appointment">{{ copy.booking }}</RouterLink>
        </div>
      </div>
    </BottomSheet>
  </section>
</template>

<style scoped src="../styles/routes/exhibit-detail.css"></style>

<style>
/* Root theme overrides live in an unscoped block because Vue's <style scoped>
   compiler strips descendant selectors following :global(html[data-theme="dark"]). */
html[data-theme="dark"] .immersive-exhibit .exhibit-scene::after,
html[data-theme="dark"] .immersive-exhibit .exhibit-scene[data-display-mode="points"]::after {
  opacity: 0;
}

html[data-theme="dark"] .immersive-exhibit .darkroom-topbar {
  background: linear-gradient(180deg, oklch(11.6% 0.006 238 / 0.72) 0%, transparent 100%);
}

html[data-theme="dark"] .immersive-exhibit .darkroom-back,
html[data-theme="dark"] .immersive-exhibit .darkroom-exhibit-switch {
  border-color: var(--glass-dark-border);
  background: var(--glass-dark-bg);
  color: var(--ink-on-dark);
}

html[data-theme="dark"] .immersive-exhibit .darkroom-title {
  background: oklch(16% 0.007 238 / 0.72);
  border-color: var(--glass-dark-border);
  color: var(--ink-on-dark);
}

html[data-theme="dark"] .immersive-exhibit .darkroom-spatial-toggle,
html[data-theme="dark"] .immersive-exhibit .darkroom-drawer-toggle,
html[data-theme="dark"] .immersive-exhibit .mobile-exhibit-info-trigger {
  border-color: var(--glass-dark-border);
  background: var(--glass-dark-bg);
  color: var(--ink-on-dark);
}

html[data-theme="dark"] .immersive-exhibit .darkroom-spatial-toggle.is-active {
  border-color: oklch(78% 0.075 76 / 0.8);
  background: oklch(78% 0.052 76 / 0.22);
}
</style>
