import { computed, nextTick, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import type AcousticRuler from '../components/AcousticRuler.vue'
import { audioSystem, type CuratorialLightPreset, type OpeningCeremonySource } from '../lib/audioSystem'
import { GUIDE_EXHIBIT_SLUG, type GuidePartName } from '../lib/guideTypes'
import type { useLuoshengStore } from '../stores/luoshengStore'

export type ExhibitViewName = 'front' | 'left' | 'right' | 'back' | 'top'
export type ExhibitViewerRuntimeState =
  | 'poster'
  | 'activating'
  | 'loading-runtime'
  | 'loading-model'
  | 'compiling-first-frame'
  | 'ready'
  | 'error'

export interface ExhibitViewerController {
  rotate: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetView: () => void
  setView: (view: ExhibitViewName, options?: { animated?: boolean }) => void
  focusPart: (part: GuidePartName, options?: { animated?: boolean }) => void
  setMode: (mode: 'solid' | 'points') => void
  playObservationPath: () => void
  cancelObservationPath: () => void
  setObservationView: (pose: 'side' | 'back') => void
  setLightPreset?: (preset: CuratorialLightPreset) => void
}

export interface MicroTourStop {
  part: GuidePartName
  indexLabel: string
  title: string
  detail: string
  toast: string
}

const DARKROOM_INVITE_DISMISSED_KEY = 'museum-audio-darkroom-invite-dismissed'

const PART_FOCUS_AUDIO: Record<GuidePartName, { rate: number; volume: number; pan: number }> = {
  ear: { rate: 1.14, volume: 0.16, pan: -0.22 },
  motif: { rate: 1.0, volume: 0.18, pan: 0 },
  feet: { rate: 0.84, volume: 0.18, pan: 0.22 },
}

const PART_RIPPLE_POS: Record<GuidePartName, number> = {
  ear: 0.34,
  motif: 0.5,
  feet: 0.66,
}

const VALID_FOCUS_PARTS: readonly GuidePartName[] = ['ear', 'motif', 'feet']

function readInviteDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DARKROOM_INVITE_DISMISSED_KEY) === 'true'
  } catch {
    return false
  }
}

export function getExhibitDetailCopy(locale: string, isStoneRakingExhibit: boolean) {
  return locale === 'zh-CN' ? {
    viewerOffline: '网络已断开，请恢复连接后重试启动。',
    pointCloudFailed: '点云暂时无法构建，实体模型仍可查看。可再次选择点云重试。',
    loading: '正在加载数字展项…',
    loadFailed: '无法打开该展项',
    backGallery: '返回数字展厅',
    scene: '深墨青铜厅｜数字展厅',
    toolsAria: '视角控制',
    tools: ['旋转', '放大', '缩小', '重置'],
    info: '查看展项信息',
    openDrawer: '展品档案',
    closeDrawer: '收起档案',
    spatialGuide: '空间标尺',
    curatorialGuideBtn: '策展导览',
    lightPresetTitle: '策展打光',
    microTourBtn: '3 步微导览',
    microTourPaused: '已交还手动视角 · 可继续下一步',
    microTourPlaying: '自动巡礼中 · 拖拽模型可随时接管',
    microTourPrev: '上一步',
    microTourNext: '下一步',
    microTourResume: '继续自动',
    microTourPause: '暂停自动',
    microTourClose: '关闭导览',
    observationQuestion: '侧面能数到几只足？',
    observationExplore: '从侧面数一数，拖动转到背面。',
    observationPlay: '演示',
    observationSide: '看侧面',
    observationBack: '看背面',
    observationCompare: '对照图版',
    observationStart: '开始观察',
    observationReplay: '重播',
    observationStop: '停止',
    observationPlaying: '从侧面转向背面，第三只足在哪里？',
    observationComplete: '转到背面，先前被挡住的第三只足露出来了。',
    observationInterrupted: '镜头已停，可自由转动。',
    observationDismiss: '关闭观察提示',
    back: '返回数字展厅',
    factLabels: ['来源', '材质', '位置'],
    material: '古青铜 PBR 网页重制',
    unknownSource: '项目组数字重制',
    noDescription: '数字展项说明',
    digitalExhibit: '数字展项',
    renderMode: '渲染模式',
    solid: isStoneRakingExhibit ? '原石斜射' : '实体',
    points: isStoneRakingExhibit ? '墨拓法线' : '点云',
    particles: isStoneRakingExhibit ? '墨拓微浮雕显影' : '粒子解构中',
    pbr: isStoneRakingExhibit ? 'WebGL 掠射光刻痕检视' : 'PBR 实体展示',
    artifact: '阅读文物故事',
    booking: '预约参观',
    tour: '展览导览',
    modeLabel: '观察模式',
    modeGroup: '展品显示模式',
    solidModel: isStoneRakingExhibit ? '原石斜射' : '实体模型',
    returnSolid: isStoneRakingExhibit ? '返回原石' : '返回实体',
    pointsOn: isStoneRakingExhibit ? '墨拓已开启' : '点云已开启',
    pointCloudMode: isStoneRakingExhibit ? '墨拓显影' : '点云模式',
    pointCloudTour: isStoneRakingExhibit ? '墨拓显影' : '点云讲解',
    returnSolidModel: isStoneRakingExhibit ? '返回原石斜射' : '返回实体模型',
    viewsTitle: isStoneRakingExhibit ? '掠射光向' : '视角切换',
    views: isStoneRakingExhibit
      ? ['低掠刀口', '西侧斜照', '东侧掠光', '北侧逆光', '正顶漫射']
      : ['正面', '左侧', '右侧', '背面', '俯视'],
    current: '当前展品',
    infoTitle: '展品档案',
    steps: isStoneRakingExhibit
      ? ['低掠寻痕', '河图圆阵', '双河交汇', '石理风化', '墨拓显影', '概念边界']
      : ['器形概览', '结构观察', '纹样细节', '材质层次', '点云解构', '来源说明'],
    title: '数字展项',
    enterViewer: isStoneRakingExhibit ? '开启斜射光检视' : '进入互动 3D',
    preparingViewer: isStoneRakingExhibit ? '正在准备斜射光光学台…' : '正在准备互动 3D…',
    retryViewer: '重试启动',
    viewerUnavailable: '互动展柜资源加载失败，请重试启动。',
    posterHint: isStoneRakingExhibit
      ? '启动后可 360° 调节掠射光源方位与仰角，切换 2.4× 放大镜与墨拓法线显影。'
      : '启动后可 360° 自由旋转、缩放并切换实体与点云视角。',
    modelSize: isStoneRakingExhibit ? '高清底图' : '模型体积',
    pointCloudLoading: '正在构建点云…',
    pointCloudBusy: '构建中',
  } : {
    viewerOffline: 'You are offline. Reconnect before retrying 3D.',
    pointCloudFailed: 'The point cloud could not be built. The solid model remains available. Select Points to retry.',
    loading: 'Loading the digital exhibit…',
    loadFailed: 'Unable to open this exhibit',
    backGallery: 'Back to 3D Gallery',
    scene: 'BRONZE GALLERY | DIGITAL EXHIBIT',
    toolsAria: 'View controls',
    tools: ['Rotate', 'Zoom in', 'Zoom out', 'Reset'],
    info: 'View exhibit details',
    openDrawer: 'Object Plaque',
    closeDrawer: 'Hide Plaque',
    spatialGuide: 'Spatial Scale',
    curatorialGuideBtn: 'Captions',
    lightPresetTitle: 'Lighting',
    microTourBtn: '3-Step Tour',
    microTourPaused: 'Manual orbit active · Step whenever ready',
    microTourPlaying: 'Guided tour active · Drag anytime to take over',
    microTourPrev: 'Prev',
    microTourNext: 'Next',
    microTourResume: 'Auto',
    microTourPause: 'Pause',
    microTourClose: 'Close tour',
    observationQuestion: 'How many legs are visible from the side?',
    observationExplore: 'Count the legs, then drag to the back.',
    observationPlay: 'Show me',
    observationSide: 'Side',
    observationBack: 'Back',
    observationCompare: 'Compare',
    observationStart: 'Start observing',
    observationReplay: 'Replay',
    observationStop: 'Stop',
    observationPlaying: 'Watch for the third leg as the view turns.',
    observationComplete: 'From behind, the hidden third leg comes into view.',
    observationInterrupted: 'Camera stopped. Turn freely.',
    observationDismiss: 'Dismiss observation prompt',
    back: 'Back to 3D Gallery',
    factLabels: ['Source', 'Material', 'Location'],
    material: 'Recrafted aged-bronze PBR',
    unknownSource: 'Project digital reconstruction',
    noDescription: 'Digital exhibit notes',
    digitalExhibit: 'Digital exhibit',
    renderMode: 'Render mode',
    solid: isStoneRakingExhibit ? 'Raking Stone' : 'Solid',
    points: isStoneRakingExhibit ? 'Ink Rubbing' : 'Points',
    particles: isStoneRakingExhibit ? 'Ink-rubbing relief active' : 'Point cloud active',
    pbr: isStoneRakingExhibit ? 'WebGL raking-light inspection' : 'PBR solid model',
    artifact: 'Read object story',
    booking: 'Book a visit',
    tour: 'Exhibit tour',
    modeLabel: 'VIEW MODE',
    modeGroup: 'Exhibit display mode',
    solidModel: isStoneRakingExhibit ? 'Raking Stone' : 'Solid model',
    returnSolid: isStoneRakingExhibit ? 'Return to stone' : 'Return to solid',
    pointsOn: isStoneRakingExhibit ? 'Rubbing on' : 'Point cloud on',
    pointCloudMode: isStoneRakingExhibit ? 'Ink rubbing' : 'Point cloud mode',
    pointCloudTour: isStoneRakingExhibit ? 'Ink rubbing' : 'Point cloud guide',
    returnSolidModel: isStoneRakingExhibit ? 'Return to raking stone' : 'Return to solid model',
    viewsTitle: isStoneRakingExhibit ? 'Light angles' : 'Viewpoints',
    views: isStoneRakingExhibit
      ? ['Low Grazing', 'West Raking', 'East Raking', 'North Backlight', 'Overhead']
      : ['Front', 'Left', 'Right', 'Back', 'Top'],
    current: 'Current exhibit',
    infoTitle: 'Object Plaque',
    steps: isStoneRakingExhibit
      ? ['Grazing shadow', 'Compass rings', 'Dual rivers', 'Weathered slate', 'Ink rubbing', 'Concept note']
      : ['Form overview', 'Structure', 'Motif details', 'Material layers', 'Point cloud', 'Source notes'],
    title: 'Digital exhibit',
    enterViewer: isStoneRakingExhibit ? 'Enter Raking Light' : 'Enter interactive 3D',
    preparingViewer: isStoneRakingExhibit ? 'Preparing optical stage…' : 'Preparing interactive 3D…',
    retryViewer: 'Retry 3D',
    viewerUnavailable: 'Interactive 3D resources could not be loaded. Please retry.',
    posterHint: isStoneRakingExhibit
      ? 'Start to sweep 360° raking light, inspect incised grooves with a 2.4× loupe, and toggle ink-rubbing relief.'
      : 'Start to rotate 360°, zoom, and switch between solid and point cloud.',
    modelSize: isStoneRakingExhibit ? 'Plate asset' : 'Model size',
    pointCloudLoading: 'Building point cloud…',
    pointCloudBusy: 'Building',
  }
}

export function useExhibitTourAndAudio<TExhibit extends { slug: string }>(options: {
  route: RouteLocationNormalizedLoaded
  locale: Ref<string>
  loading: Ref<boolean>
  exhibit: Ref<TExhibit | null>
  isBronzeDingExhibit: ComputedRef<boolean>
  isStoneRakingExhibit?: ComputedRef<boolean>
  isDarkTheme?: ComputedRef<boolean>
  viewer: Ref<ExhibitViewerController | null>
  viewerRuntimeState: Ref<ExhibitViewerRuntimeState>
  viewerInteractive: ComputedRef<boolean>
  displayMode: Ref<'solid' | 'points'>
  activeView: Ref<ExhibitViewName>
  compactToolsOpen: Ref<boolean>
  spatialGuideOpen: Ref<boolean>
  focusedPart: Ref<GuidePartName | null>
  mobileInfoOpen: Ref<boolean>
  acousticRulerRef: Ref<InstanceType<typeof AcousticRuler> | null>
  audio: { enabled: Ref<boolean>; enable: () => void; triggerOpeningCeremony?: (source: OpeningCeremonySource) => Promise<boolean> }
  guideStore: ReturnType<typeof useLuoshengStore> | null
  activateViewer: () => void
  selectMode: (mode: 'solid' | 'points') => void
}) {
  const {
    route,
    locale,
    loading,
    exhibit,
    isBronzeDingExhibit,
    isStoneRakingExhibit,
    isDarkTheme,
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
  } = options

  const inviteDismissed = ref(readInviteDismissed())
  const consumedQueryFocus = ref<string | null>(null)
  const tourActive = ref(false)
  const tourPlaying = ref(false)
  const tourInterrupted = ref(false)
  const tourStepIndex = ref(0)

  let lastPartFocusSfxAt = 0
  let tourTimers: ReturnType<typeof setTimeout>[] = []
  let programmaticTourFocus = false

  const showDarkroomInvite = computed(() => (
    !audio.enabled.value && !inviteDismissed.value && !loading.value && Boolean(exhibit.value) && !tourActive.value
  ))

  const darkroomInviteCopy = computed(() => {
    const isBronze = exhibit.value?.slug === 'heluo-bronze-ding-3d'
    const isLightGallery = !(isDarkTheme?.value) && !(isStoneRakingExhibit?.value) && displayMode.value === 'solid'
    if (locale.value === 'en-US') {
      return {
        text: isBronze
          ? (isLightGallery ? 'Enable gallery soundscape · Warm Bronze' : 'Enable darkroom soundscape · Warm Bronze')
          : 'Enable darkroom soundscape · Quiet Reading',
        enable: 'Enable',
        dismiss: 'Dismiss soundscape invitation',
      }
    }
    return {
      text: isBronze
        ? (isLightGallery ? '开启展厅声景 ·《观器·温金》' : '开启暗房声景 ·《观器·温金》')
        : '开启暗房声景 ·《水岸·静读》',
      enable: '开启',
      dismiss: '关闭声景邀请',
    }
  })

  function acceptDarkroomInvite() {
    audio.enable()
    void audio.triggerOpeningCeremony?.('darkroom-invite')
  }

  function dismissDarkroomInvite() {
    inviteDismissed.value = true
    try {
      localStorage.setItem(DARKROOM_INVITE_DISMISSED_KEY, 'true')
    } catch { /* Non-fatal if storage is blocked. */ }
  }

  const microTourStops = computed<MicroTourStop[]>(() => (
    locale.value === 'en-US'
      ? [
        {
          part: 'ear',
          indexLabel: '01 / 03',
          title: 'Paired Upright Loops',
          detail: 'Top view · Observe the two upright loops and their position on the rim.',
          toast: 'Step 1/3 · Upright Ears (Top)',
        },
        {
          part: 'motif',
          indexLabel: '02 / 03',
          title: 'Taotie Belly Band',
          detail: 'Front view · Trace the wide-line animal-mask relief and central flange.',
          toast: 'Step 2/3 · Belly Band Motif (Front)',
        },
        {
          part: 'feet',
          indexLabel: '03 / 03',
          title: 'Tripod Columnar Legs',
          detail: 'Back view · Compare the three visible legs and their spacing in this digital reconstruction.',
          toast: 'Step 3/3 · Three Tripod Legs (Back)',
        },
      ]
      : [
        {
          part: 'ear',
          indexLabel: '01 / 03',
          title: '立耳对称轮廓',
          detail: '俯视观察口沿两侧的双立耳形态与相对位置。',
          toast: '导览 1/3 · 俯视双耳对称轮廓',
        },
        {
          part: 'motif',
          indexLabel: '02 / 03',
          title: '器腹兽面纹带',
          detail: '平视近观腹部宽线浅浮雕纹带与正中扉棱节律。',
          toast: '导览 2/3 · 正面器腹宽线纹样',
        },
        {
          part: 'feet',
          indexLabel: '03 / 03',
          title: '背视三足',
          detail: '转至背面，观察当前数字重制模型中三只足的相对位置。',
          toast: '导览 3/3 · 背面三足完整支撑',
        },
      ]
  ))

  const currentMicroTourStop = computed(() => microTourStops.value[tourStepIndex.value] ?? microTourStops.value[0])

  function clearGuidedTour() {
    for (const timer of tourTimers) clearTimeout(timer)
    tourTimers = []
  }

  function interruptGuidedTour() {
    if (!tourPlaying.value && tourTimers.length === 0) return
    clearGuidedTour()
    tourPlaying.value = false
    if (tourActive.value) {
      tourInterrupted.value = true
    }
  }

  function applyGuidedTourStep(index: number, showHint = false) {
    const stops = microTourStops.value
    const clamped = ((index % stops.length) + stops.length) % stops.length
    tourStepIndex.value = clamped
    const stop = stops[clamped]
    if (!stop || viewerRuntimeState.value !== 'ready' || !viewer.value) return
    focusedPart.value = stop.part
    programmaticTourFocus = true
    try {
      viewer.value.focusPart(stop.part, { animated: true })
    } finally {
      programmaticTourFocus = false
    }
    if (showHint) {
      guideStore?.showToast(stop.toast, 2500)
    }
  }

  function scheduleNextGuidedStop() {
    clearGuidedTour()
    if (!tourPlaying.value) return
    if (tourStepIndex.value >= microTourStops.value.length - 1) {
      const finishTimer = setTimeout(() => {
        tourPlaying.value = false
      }, 3000)
      tourTimers.push(finishTimer)
      return
    }
    const timer = setTimeout(() => {
      if (!tourPlaying.value || viewerRuntimeState.value !== 'ready' || !viewer.value) {
        tourPlaying.value = false
        return
      }
      applyGuidedTourStep(tourStepIndex.value + 1, true)
      scheduleNextGuidedStop()
    }, 3000)
    tourTimers.push(timer)
  }

  function startGuidedTour(startIndex = 0, showHint = true) {
    if (!viewerInteractive.value || !isBronzeDingExhibit.value) return
    clearGuidedTour()
    compactToolsOpen.value = false
    tourActive.value = true
    tourInterrupted.value = false
    tourPlaying.value = true
    applyGuidedTourStep(startIndex, showHint)
    scheduleNextGuidedStop()
  }

  function stepGuidedTour(delta: number) {
    if (!viewerInteractive.value) return
    clearGuidedTour()
    tourPlaying.value = false
    tourInterrupted.value = false
    tourActive.value = true
    applyGuidedTourStep(tourStepIndex.value + delta, false)
  }

  function toggleGuidedTourPlay() {
    if (!viewerInteractive.value) return
    if (tourPlaying.value) {
      clearGuidedTour()
      tourPlaying.value = false
      return
    }
    tourInterrupted.value = false
    tourPlaying.value = true
    const restartFrom = tourStepIndex.value >= microTourStops.value.length - 1 ? 0 : tourStepIndex.value
    applyGuidedTourStep(restartFrom, false)
    scheduleNextGuidedStop()
  }

  function closeGuidedTour(resetStep = false) {
    clearGuidedTour()
    tourPlaying.value = false
    tourInterrupted.value = false
    tourActive.value = false
    if (resetStep) tourStepIndex.value = 0
  }

  function handlePartFocus(part: GuidePartName) {
    focusedPart.value = part
    if (!programmaticTourFocus && tourPlaying.value) {
      interruptGuidedTour()
      const matchIndex = microTourStops.value.findIndex((stop) => stop.part === part)
      if (matchIndex >= 0) tourStepIndex.value = matchIndex
    }
    const now = Date.now()
    if (now - lastPartFocusSfxAt >= 180) {
      lastPartFocusSfxAt = now
      void audioSystem.playInteraction('awaken-bronze', PART_FOCUS_AUDIO[part])
    }
    acousticRulerRef.value?.triggerRipple(PART_RIPPLE_POS[part], 0.9)
  }

  watch([viewerRuntimeState, displayMode, activeView], ([state, mode, view]) => {
    guideStore?.setViewerState({
      active: state === 'ready',
      mode,
      view,
    })
  })

  watch(displayMode, (mode) => {
    audioSystem.setSpaceAcoustic(mode === 'points' ? 'pointcloud' : 'default')
  }, { immediate: true })

  watch(
    [() => route.query?.focus, viewerRuntimeState, viewer, exhibit],
    ([rawFocus, state, ctrl, currentExhibit]) => {
      const focus = typeof rawFocus === 'string' ? rawFocus.trim() : ''
      if (!focus || !VALID_FOCUS_PARTS.includes(focus as GuidePartName)) return
      if (!currentExhibit || currentExhibit.slug !== GUIDE_EXHIBIT_SLUG) return
      const key = `${currentExhibit.slug}:${focus}`
      if (consumedQueryFocus.value === key) return
      if (state === 'ready' && ctrl) {
        consumedQueryFocus.value = key
        spatialGuideOpen.value = true
        focusedPart.value = focus as GuidePartName
        ctrl.focusPart(focus as GuidePartName, { animated: true })
      }
    },
    { immediate: true },
  )

  watch(
    [() => guideStore?.pendingViewerAction, viewerRuntimeState, viewer, exhibit],
    async ([action, state, ctrl, currentExhibit]) => {
      if (!guideStore || !action || !currentExhibit || action.exhibitSlug !== currentExhibit.slug) return
      if (state === 'poster') {
        activateViewer()
        return
      }
      if (state === 'error') {
        guideStore.consumeViewerAction()
        if (action.part) {
          guideStore.queuePlateAction(action.part)
          await nextTick()
          document.getElementById('luosheng-static-plates')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        } else {
          mobileInfoOpen.value = true
        }
        guideStore.showToast(
          locale.value === 'en-US'
            ? 'WebGL is unavailable on this device; switched to static reference plates.'
            : '当前设备暂不支持 WebGL，已为你定位到静态看点图版。',
        )
        return
      }
      if (state === 'ready' && ctrl) {
        const consumed = guideStore.consumeViewerAction()
        if (!consumed) return
        clearGuidedTour()
        if (consumed.mode && consumed.mode !== displayMode.value) {
          selectMode(consumed.mode)
        }
        if (consumed.tour && isBronzeDingExhibit.value) {
          startGuidedTour(0, true)
          return
        }
        if (consumed.part) {
          spatialGuideOpen.value = true
          focusedPart.value = consumed.part
          programmaticTourFocus = true
          try {
            ctrl.focusPart(consumed.part, { animated: true })
          } finally {
            programmaticTourFocus = false
          }
        } else if (consumed.view) {
          activeView.value = consumed.view
          ctrl.setView(consumed.view, { animated: true })
        }
        if (window.innerWidth < 768) {
          guideStore.showToast(
            locale.value === 'en-US'
              ? 'View updated — drag freely to inspect.'
              : '已切换视角，可自由旋转查看',
          )
        }
      }
    },
    { immediate: true },
  )

  return {
    tourActive,
    tourPlaying,
    tourInterrupted,
    tourStepIndex,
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
  }
}
