import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { GuideClientError, streamGuideChat } from '../lib/guideClient'
import { getGuideStrings, getQuickIntents, getRoutePreset } from '../lib/guidePresets'
import {
  GUIDE_ARTIFACT_SLUG,
  type GuideAction,
  type GuideLocale,
  type GuideMessage,
} from '../lib/guideTypes'
import { audioSystem } from '../lib/audioSystem'
import { useLocale } from '../stores/locale'
import { useLuoshengStore } from '../stores/luoshengStore'

const WIDE_STORAGE_KEY = 'heluo.luosheng.wide'

export interface InlineSpan {
  text: string
  bold: boolean
}

export interface MessageBlock {
  kind: 'p' | 'ul' | 'ol'
  items: InlineSpan[][]
}

function loadWidePreference(): boolean {
  try {
    return window.sessionStorage.getItem(WIDE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function parseInlineSpans(rawLine: string, isStreaming = false): InlineSpan[] {
  let line = rawLine
  if (isStreaming) {
    // Strip lone trailing asterisk or empty trailing ** before closing content arrives
    if (line.endsWith('**')) {
      const before = line.slice(0, -2)
      if ((before.match(/\*\*/g)?.length ?? 0) % 2 === 0) {
        line = before
      }
    } else if (line.endsWith('*') && !line.endsWith('**')) {
      line = line.slice(0, -1)
    }
    const pairCount = line.match(/\*\*/g)?.length ?? 0
    if (pairCount % 2 === 1) {
      line = `${line}**`
    }
  }

  const spans: InlineSpan[] = []
  const pattern = /\*\*([^*]+)\*\*/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: line.slice(lastIndex, match.index), bold: false })
    }
    spans.push({ text: match[1] ?? '', bold: true })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < line.length) {
    spans.push({ text: line.slice(lastIndex), bold: false })
  }
  return spans.length > 0 ? spans : [{ text: line, bold: false }]
}

function parseMessageBlocks(text: string, isStreaming = false): MessageBlock[] {
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean)
  const blocks: MessageBlock[] = []
  lines.forEach((line, idx) => {
    const lineStreaming = isStreaming && idx === lines.length - 1
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/)
    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/)
    if (bulletMatch?.[1]) {
      const last = blocks.at(-1)
      const spans = parseInlineSpans(bulletMatch[1], lineStreaming)
      if (last?.kind === 'ul') last.items.push(spans)
      else blocks.push({ kind: 'ul', items: [spans] })
    } else if (orderedMatch?.[1]) {
      const last = blocks.at(-1)
      const spans = parseInlineSpans(orderedMatch[1], lineStreaming)
      if (last?.kind === 'ol') last.items.push(spans)
      else blocks.push({ kind: 'ol', items: [spans] })
    } else {
      blocks.push({ kind: 'p', items: [parseInlineSpans(line, lineStreaming)] })
    }
  })
  return blocks
}

export function useLuoshengChat(refs: {
  logContainer: Ref<HTMLElement | null>
  inputEl: Ref<HTMLTextAreaElement | null>
  fabEl: Ref<HTMLButtonElement | null>
}) {
  const { logContainer, inputEl, fabEl } = refs
  const route = useRoute()
  const router = useRouter()
  const { locale } = useLocale()
  const store = useLuoshengStore()

  const guideLocale = computed<GuideLocale>(() => (locale.value === 'en-US' ? 'en-US' : 'zh-CN'))
  const strings = computed(() => getGuideStrings(guideLocale.value))
  const preset = computed(() => getRoutePreset(store.pageContext, guideLocale.value))
  const quickIntents = computed(() => getQuickIntents(store.pageContext, guideLocale.value))
  const contextLabel = computed(() => {
    const ctx = store.pageContext
    if (ctx.title) return ctx.title
    const routeMapZh: Record<string, string> = {
      home: '博物馆首页',
      explore: '探索馆藏',
      exhibits: '3D 数字展厅',
      appointment: '预约参观',
      shop: '河洛文创',
      profile: '个人中心',
      'artifact-detail': '文物详情',
      'exhibit-detail': '3D 展柜',
      'article-detail': '文化专题',
    }
    const routeMapEn: Record<string, string> = {
      home: 'Home Gallery',
      explore: 'Collection',
      exhibits: '3D Hall',
      appointment: 'Appointments',
      shop: 'Museum Store',
      profile: 'Visitor Archive',
      'artifact-detail': 'Artifact',
      'exhibit-detail': '3D Showcase',
      'article-detail': 'Feature',
    }
    return (guideLocale.value === 'en-US' ? routeMapEn[ctx.route] : routeMapZh[ctx.route]) || ctx.path
  })

  const inputText = ref('')
  const streaming = ref(false)
  const streamError = ref('')
  const lastFailedQuestion = ref('')
  const isWideMode = ref(loadWidePreference())
  const showIdeas = ref(false)
  const isNearBottom = ref(true)
  const copiedMsgId = ref('')
  let copiedResetTimer: ReturnType<typeof setTimeout> | null = null
  let activeAbort: AbortController | null = null

  const hasMessages = computed(() => store.messages.some(m => m.role === 'user' || m.role === 'assistant'))
  const latestAssistantId = computed(() => {
    for (let i = store.messages.length - 1; i >= 0; i -= 1) {
      if (store.messages[i]?.role === 'assistant') return store.messages[i]!.id
    }
    return ''
  })

  const parsedBlocksByMsgId = computed<Record<string, MessageBlock[]>>(() => {
    const map: Record<string, MessageBlock[]> = {}
    for (const msg of store.messages) {
      if (msg.role !== 'divider' && msg.text) {
        map[msg.id] = parseMessageBlocks(msg.text, Boolean(msg.streaming))
      }
    }
    return map
  })

  function toggleWideMode() {
    isWideMode.value = !isWideMode.value
    try {
      window.sessionStorage.setItem(WIDE_STORAGE_KEY, isWideMode.value ? '1' : '0')
    } catch {
      // Ignore storage restrictions
    }
  }

  function autoResizeInput() {
    const el = inputEl.value
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(132, Math.max(44, el.scrollHeight))}px`
  }

  function handleLogScroll() {
    const el = logContainer.value
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    isNearBottom.value = distanceFromBottom < 96
  }

  async function scrollToBottom(force = false) {
    await nextTick()
    if (logContainer.value && (force || isNearBottom.value)) {
      logContainer.value.scrollTop = logContainer.value.scrollHeight
      isNearBottom.value = true
    }
  }

  watch(
    () => store.open,
    async (isOpen) => {
      if (isOpen) {
        if (store.draftQuestion) {
          inputText.value = store.draftQuestion
          store.draftQuestion = ''
        }
        await nextTick()
        autoResizeInput()
        await scrollToBottom(true)
        inputEl.value?.focus({ preventScroll: true })
      } else {
        showIdeas.value = false
        const target = store.opener && store.opener.isConnected ? store.opener : fabEl.value
        store.opener = null
        await nextTick()
        target?.focus({ preventScroll: true })
      }
    },
  )

  watch(
    () => store.draftQuestion,
    (draft) => {
      if (draft && store.open) {
        inputText.value = draft
        store.draftQuestion = ''
        void nextTick(() => {
          autoResizeInput()
          inputEl.value?.focus({ preventScroll: true })
        })
      }
    },
  )

  function openPanel(event: MouseEvent) {
    store.openGuide(event.currentTarget as HTMLElement)
  }

  function closePanel() {
    store.closeGuide()
  }

  function handleGlobalKeydown(event: KeyboardEvent) {
    if (event.isComposing) return
    const isToggleShortcut = (event.altKey && (event.key === 'l' || event.key === 'L'))
      || ((event.metaKey || event.ctrlKey) && event.key === '/')
    if (isToggleShortcut) {
      const active = document.activeElement
      const inForeignInput = active instanceof HTMLElement
        && active !== inputEl.value
        && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      if (inForeignInput) return
      event.preventDefault()
      if (store.open) closePanel()
      else store.openGuide(active instanceof HTMLElement ? active : fabEl.value)
      return
    }
    if (event.key === 'Escape' && store.open) {
      closePanel()
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleGlobalKeydown)
  })

  function stopGeneration() {
    if (activeAbort) {
      activeAbort.abort()
      activeAbort = null
    }
  }

  function clearHistory() {
    stopGeneration()
    streaming.value = false
    streamError.value = ''
    lastFailedQuestion.value = ''
    showIdeas.value = false
    store.clearConversation()
    void nextTick(() => {
      autoResizeInput()
      inputEl.value?.focus({ preventScroll: true })
    })
  }

  async function copyMessageText(msg: GuideMessage) {
    const plain = msg.text.replace(/\*\*/g, '').trim()
    if (!plain) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plain)
      }
      copiedMsgId.value = msg.id
      if (copiedResetTimer) clearTimeout(copiedResetTimer)
      copiedResetTimer = setTimeout(() => {
        copiedMsgId.value = ''
        copiedResetTimer = null
      }, 2000)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function regenerateLatest() {
    if (streaming.value) return
    const assistantIndex = store.messages.findIndex(m => m.id === latestAssistantId.value)
    if (assistantIndex <= 0) return
    let lastUserQuestion = ''
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      const candidate = store.messages[i]
      if (candidate?.role === 'user' && candidate.text.trim()) {
        lastUserQuestion = candidate.text.trim()
        break
      }
    }
    if (!lastUserQuestion) return
    const trimmed = [...store.messages]
    trimmed.splice(assistantIndex, 1)
    const lastUserIdx = trimmed.map(m => m.role).lastIndexOf('user')
    if (lastUserIdx >= 0) trimmed.splice(lastUserIdx, 1)
    store.messages = trimmed
    await sendMessage(lastUserQuestion)
  }

  async function retryLastQuestion() {
    if (!lastFailedQuestion.value || streaming.value) return
    const q = lastFailedQuestion.value
    lastFailedQuestion.value = ''
    streamError.value = ''
    const last = store.messages.at(-1)
    if (last?.role === 'user' && last.text.trim() === q) {
      store.messages.pop()
    }
    await sendMessage(q)
  }

  async function sendMessage(rawQuestion?: string) {
    const question = (rawQuestion ?? inputText.value).trim()
    if (!question || streaming.value) return

    if (!rawQuestion) {
      inputText.value = ''
      void nextTick(autoResizeInput)
    }
    showIdeas.value = false
    streamError.value = ''
    lastFailedQuestion.value = ''

    const history = store.historyForApi()
    const requestId = makeId()

    store.appendMessage({
      id: makeId(),
      role: 'user',
      text: question,
      createdAt: Date.now(),
    })

    const assistantMsg: GuideMessage = {
      id: makeId(),
      role: 'assistant',
      text: '',
      streaming: true,
      statusPhase: 'thinking',
      citations: [],
      actions: [],
      followUps: [],
      boundaryNote: '',
      createdAt: Date.now(),
    }
    store.appendMessage(assistantMsg)
    const liveMsg = store.messages.find(m => m.id === assistantMsg.id)
    if (!liveMsg) return

    await scrollToBottom(true)

    streaming.value = true
    const abortController = new AbortController()
    activeAbort = abortController

    try {
      const response = await streamGuideChat(
        {
          conversationId: store.conversationId,
          requestId,
          message: question,
          locale: guideLocale.value,
          context: {
            route: store.pageContext.route,
            artifactSlug: store.pageContext.artifactSlug,
            exhibitSlug: store.pageContext.exhibitSlug,
            articleSlug: store.pageContext.articleSlug,
            viewerState: store.pageContext.viewerState,
          },
          history,
        },
        {
          onStatus(phase) {
            liveMsg.statusPhase = phase
            void scrollToBottom()
          },
          onDelta(chunk) {
            liveMsg.statusPhase = null
            liveMsg.text += chunk
            void scrollToBottom()
          },
          onReplace(replacement) {
            liveMsg.statusPhase = null
            liveMsg.text = replacement
            void scrollToBottom()
          },
          onDone(done) {
            liveMsg.text = done.text
            liveMsg.citations = done.citations
            liveMsg.actions = done.actions
            liveMsg.followUps = done.followUps
            liveMsg.boundaryNote = done.boundaryNote
            liveMsg.mode = done.mode
            liveMsg.degraded = done.degraded
            liveMsg.streaming = false
            liveMsg.statusPhase = null
          },
        },
        abortController.signal,
      )

      if (liveMsg.streaming) {
        liveMsg.text = response.text
        liveMsg.citations = response.citations
        liveMsg.actions = response.actions
        liveMsg.followUps = response.followUps
        liveMsg.boundaryNote = response.boundaryNote
        liveMsg.mode = response.mode
        liveMsg.degraded = response.degraded
        liveMsg.streaming = false
        liveMsg.statusPhase = null
      }
      store.persist()
    } catch (err) {
      liveMsg.streaming = false
      liveMsg.statusPhase = null
      if (abortController.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        if (!liveMsg.text.trim()) {
          liveMsg.text = strings.value.stoppedNotice
        }
        store.persist()
      } else if (err instanceof GuideClientError && err.status === 429) {
        streamError.value = strings.value.rateLimited
        lastFailedQuestion.value = question
        if (!liveMsg.text.trim()) store.messages.pop()
        store.persist()
      } else {
        streamError.value = strings.value.networkError
        lastFailedQuestion.value = question
        if (!liveMsg.text.trim()) store.messages.pop()
        store.persist()
      }
    } finally {
      if (activeAbort === abortController) activeAbort = null
      streaming.value = false
      await scrollToBottom()
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      void sendMessage()
    }
  }

  async function handleAction(action: GuideAction) {
    const isMobile = window.innerWidth < 768

    if (action.type === 'viewer_focus' && action.exhibitSlug) {
      store.queueViewerAction({
        exhibitSlug: action.exhibitSlug,
        part: action.part ?? null,
        view: action.view ?? null,
        mode: action.mode ?? null,
        label: action.label,
      })
      if (isMobile) store.closeGuide()
      const targetPath = `/exhibits/${action.exhibitSlug}`
      if (route.path !== targetPath) {
        await router.push(targetPath)
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
      return
    }

    if (action.type === 'viewer_mode' && action.exhibitSlug && action.mode) {
      store.queueViewerAction({
        exhibitSlug: action.exhibitSlug,
        mode: action.mode,
        label: action.label,
      })
      if (isMobile) store.closeGuide()
      const targetPath = `/exhibits/${action.exhibitSlug}`
      if (route.path !== targetPath) {
        await router.push(targetPath)
      }
      return
    }

    if (action.type === 'viewer_tour' && action.exhibitSlug) {
      store.queueViewerAction({
        exhibitSlug: action.exhibitSlug,
        tour: true,
        label: action.label,
      })
      if (isMobile) store.closeGuide()
      const targetPath = `/exhibits/${action.exhibitSlug}`
      if (route.path !== targetPath) {
        await router.push(targetPath)
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
      return
    }

    if (action.type === 'navigate' && action.path) {
      if (isMobile) store.closeGuide()
      await router.push({ path: action.path, query: action.query ?? undefined })
      return
    }

    if (action.type === 'open_plate' && action.stop) {
      store.queuePlateAction(action.stop, Boolean(action.compare))
      if (isMobile) store.closeGuide()
      if (route.path !== `/artifacts/${GUIDE_ARTIFACT_SLUG}` && !route.path.startsWith('/exhibits/')) {
        await router.push(`/artifacts/${GUIDE_ARTIFACT_SLUG}`)
        await nextTick()
      }
      setTimeout(() => {
        document.getElementById('luosheng-static-plates')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 120)
    }
  }

  function dividerQuickQuestion(msg: GuideMessage): string {
    if (msg.role !== 'divider') return ''
    const ctx = msg.dividerContext ?? store.pageContext
    return getRoutePreset(ctx, guideLocale.value).starters[0] ?? ''
  }

  function askFromDivider(msg: GuideMessage) {
    const q = dividerQuickQuestion(msg)
    if (!q || streaming.value) return
    msg.dividerConsumed = true
    store.persist()
    void sendMessage(q)
  }

  watch(
    [() => store.open, streaming],
    ([isOpen, isStreaming]) => {
      if (!isOpen) {
        audioSystem.setFocusDuck('luosheng', false)
      } else if (isStreaming) {
        audioSystem.setFocusDuck('luosheng', true, 0.62)
      } else {
        audioSystem.setFocusDuck('luosheng', true, 0.72)
      }
    },
  )

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleGlobalKeydown)
    if (copiedResetTimer) clearTimeout(copiedResetTimer)
    stopGeneration()
    audioSystem.setFocusDuck('luosheng', false)
  })

  return {
    route,
    store,
    guideLocale,
    strings,
    preset,
    quickIntents,
    contextLabel,
    inputText,
    streaming,
    streamError,
    lastFailedQuestion,
    isWideMode,
    showIdeas,
    isNearBottom,
    copiedMsgId,
    hasMessages,
    latestAssistantId,
    parsedBlocksByMsgId,
    toggleWideMode,
    autoResizeInput,
    handleLogScroll,
    scrollToBottom,
    openPanel,
    closePanel,
    stopGeneration,
    clearHistory,
    copyMessageText,
    regenerateLatest,
    retryLastQuestion,
    sendMessage,
    handleKeydown,
    handleAction,
    dividerQuickQuestion,
    askFromDivider,
  }
}
