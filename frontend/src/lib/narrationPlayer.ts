/**
 * Offline curatorial narration player and synchronized bilingual caption
 * state machine (contract §5.1).
 *
 * Full dual-mode pipeline:
 * 1. Audio mode: when the manifest track provides a non-empty `url` and the
 *    reused `HTMLAudioElement` loads and plays cleanly, audio routes into
 *    `audioSystem.ensureVoiceBus()` (bypassing music ducking and hall reverb)
 *    and triggers highest-priority ducking (`music -> 0.24`, `roomTone -> 0.55`).
 * 2. Caption-only mode: when `url` is `""`, the manifest is missing/offline,
 *    or audio loading/playback fails, playback seamlessly switches to a timer-
 *    driven bilingual subtitle progression so visitors always see synced cues.
 */

export type NarrationLocale = 'zh-CN' | 'en-US'

export type NarrationClipId =
  | 'ding-discovery'
  | 'ding-ear'
  | 'ding-motif'
  | 'ding-feet'
  | 'stone-raking'
  | 'artifact-bronze-ding'
  | 'artifact-jade-bi'
  | 'artifact-water-bird'

export interface NarrationSubtitleCue {
  /** Millisecond bounds: 0 <= startMs < endMs <= durationMs + 150 */
  startMs: number
  endMs: number
  /** Single-screen short phrase (suggested zh <= 28 chars / en <= 88 chars) */
  text: string
  /** Optional semantic anchor for syncing 3D camera views or chapters */
  anchor?: 'side' | 'reveal' | 'back' | 'ear' | 'motif' | 'feet' | 'raking' | 'rubbing'
}

export interface NarrationTrackEntry {
  id: NarrationClipId
  locale: NarrationLocale
  targetKey: string
  title: string
  /** Empty string explicitly declares a caption-only fallback track. */
  url: string
  mimeType: 'audio/mp4'
  bytes: number
  sha256: string
  durationMs: number
  integratedLufs: number
  truePeakDbtp: number
  editorialBoundaryNote: string
  cues: NarrationSubtitleCue[]
}

export interface NarrationManifest {
  schemaVersion: 1
  revision: string
  voiceSourceDeclaration: string
  totalAudioBytes: number
  audioByteBudget: number
  tracks: NarrationTrackEntry[]
}

export type NarrationPlayState =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'caption-only'
  | 'ended'
  | 'error'

export interface NarrationSnapshot {
  state: NarrationPlayState
  clipId: NarrationClipId | null
  locale: NarrationLocale
  currentTimeMs: number
  durationMs: number
  activeCue: NarrationSubtitleCue | null
  activeCueIndex: number
  audioAvailable: boolean
  errorMessage: string | null
  title: string | null
}

export interface NarrationPlayerHooks {
  onDuckChange?: (active: boolean) => void
  onAcquireVoiceBus?: () => { context: AudioContext; voiceBus: GainNode } | null
}

export interface NarrationPlayerOptions extends NarrationPlayerHooks {
  manifestUrl?: string
  fetchImpl?: typeof fetch
  createMedia?: () => HTMLAudioElement
  timeoutMs?: number
  pollIntervalMs?: number
  now?: () => number
}

const DEFAULT_MANIFEST_URL = '/media/audio/narration/manifest.json'
const DEFAULT_TIMEOUT_MS = 4_000
const DEFAULT_POLL_INTERVAL_MS = 250

const VALID_CLIP_IDS: ReadonlySet<string> = new Set<NarrationClipId>([
  'ding-discovery',
  'ding-ear',
  'ding-motif',
  'ding-feet',
  'stone-raking',
  'artifact-bronze-ding',
  'artifact-jade-bi',
  'artifact-water-bird',
])

const VALID_LOCALES: ReadonlySet<string> = new Set<NarrationLocale>(['zh-CN', 'en-US'])

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function isValidCue(value: unknown): value is NarrationSubtitleCue {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.startMs === 'number'
    && typeof record.endMs === 'number'
    && record.startMs >= 0
    && record.endMs > record.startMs
    && typeof record.text === 'string'
}

function isValidTrack(value: unknown): value is NarrationTrackEntry {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string'
    && VALID_CLIP_IDS.has(record.id)
    && typeof record.locale === 'string'
    && VALID_LOCALES.has(record.locale)
    && typeof record.url === 'string'
    && typeof record.durationMs === 'number'
    && record.durationMs >= 0
    && Array.isArray(record.cues)
}

function isValidManifest(value: unknown): value is NarrationManifest {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return record.schemaVersion === 1 && Array.isArray(record.tracks)
}

export function locateActiveCue(
  cues: readonly NarrationSubtitleCue[],
  timeMs: number,
): { cue: NarrationSubtitleCue | null; index: number } {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i]!
    if (timeMs >= cue.startMs && timeMs < cue.endMs) {
      return { cue, index: i }
    }
  }
  return { cue: null, index: -1 }
}

async function fetchWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<Response> {
  if (typeof AbortController !== 'function') return fetchImpl(url)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export class NarrationPlayer {
  private readonly manifestUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly createMedia: () => HTMLAudioElement
  private readonly timeoutMs: number
  private readonly pollIntervalMs: number
  private readonly now: () => number

  private onDuckChange: ((active: boolean) => void) | undefined
  private onAcquireVoiceBus: (() => { context: AudioContext; voiceBus: GainNode } | null) | undefined

  private manifest: NarrationManifest | null = null
  private manifestPromise: Promise<NarrationManifest | null> | null = null
  private trackIndex = new Map<string, NarrationTrackEntry>()

  private media: HTMLAudioElement | null = null
  private mediaSource: MediaElementAudioSourceNode | null = null
  private connectedContext: AudioContext | null = null
  private connectedBus: GainNode | null = null
  private mediaListenersBound = false
  private mediaErrorHandler = () => { this.handleMediaError() }
  private mediaEndedHandler = () => { this.handleMediaEnded() }
  private mediaTimeUpdateHandler = () => { this.syncFromMedia() }

  private state: NarrationPlayState = 'idle'
  private activeTrack: NarrationTrackEntry | null = null
  private clipId: NarrationClipId | null = null
  private locale: NarrationLocale = 'zh-CN'
  private currentTimeMs = 0
  private durationMs = 0
  private audioAvailable = false
  private errorMessage: string | null = null
  private usingCaptionTimer = false
  private captionPaused = false
  private captionAnchorNow = 0
  private captionAnchorTimeMs = 0
  private duckActive = false
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private playSeq = 0
  private listeners = new Set<(snapshot: NarrationSnapshot) => void>()

  constructor(options: NarrationPlayerOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args))
    this.createMedia = options.createMedia ?? (() => new Audio())
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
    this.now = options.now ?? (() => Date.now())
    this.onDuckChange = options.onDuckChange
    this.onAcquireVoiceBus = options.onAcquireVoiceBus
  }

  configureHooks(hooks: NarrationPlayerHooks): void {
    if (hooks.onDuckChange !== undefined) this.onDuckChange = hooks.onDuckChange
    if (hooks.onAcquireVoiceBus !== undefined) this.onAcquireVoiceBus = hooks.onAcquireVoiceBus
  }

  subscribe(listener: (snapshot: NarrationSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  getSnapshot(): NarrationSnapshot {
    const cues = this.activeTrack?.cues ?? []
    const { cue, index } = this.state === 'idle' || this.state === 'ended'
      ? { cue: null, index: -1 }
      : locateActiveCue(cues, this.currentTimeMs)
    return {
      state: this.state,
      clipId: this.clipId,
      locale: this.locale,
      currentTimeMs: this.currentTimeMs,
      durationMs: this.durationMs,
      activeCue: cue,
      activeCueIndex: index,
      audioAvailable: this.audioAvailable,
      errorMessage: this.errorMessage,
      title: this.activeTrack?.title ?? null,
    }
  }

  private emit(): void {
    const snapshot = this.getSnapshot()
    for (const listener of this.listeners) {
      listener(snapshot)
    }
  }

  private setDuck(active: boolean): void {
    if (this.duckActive === active) return
    this.duckActive = active
    this.onDuckChange?.(active)
  }

  private clearPoll(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer)
      this.pollTimer = null
    }
  }

  private startPoll(): void {
    this.clearPoll()
    this.pollTimer = setInterval(() => {
      if (this.usingCaptionTimer) this.tickCaption()
      else if (this.state === 'playing') this.syncFromMedia()
    }, this.pollIntervalMs)
  }

  async loadManifest(): Promise<NarrationManifest | null> {
    if (this.manifest) return this.manifest
    if (this.manifestPromise) return this.manifestPromise

    this.manifestPromise = (async () => {
      try {
        if (typeof this.fetchImpl !== 'function') return null
        const response = await fetchWithTimeout(this.manifestUrl, this.fetchImpl, this.timeoutMs)
        if (!response.ok) return null
        const json: unknown = await response.json()
        if (!isValidManifest(json)) return null

        const index = new Map<string, NarrationTrackEntry>()
        const validTracks: NarrationTrackEntry[] = []
        for (const raw of json.tracks) {
          if (!isValidTrack(raw)) continue
          const normalized: NarrationTrackEntry = {
            ...raw,
            cues: raw.cues.filter(isValidCue),
          }
          validTracks.push(normalized)
          index.set(`${normalized.id}:${normalized.locale}`, normalized)
        }
        const parsed: NarrationManifest = { ...json, tracks: validTracks }
        this.manifest = parsed
        this.trackIndex = index
        return parsed
      } catch {
        return null
      } finally {
        this.manifestPromise = null
      }
    })()

    return this.manifestPromise
  }

  private ensureMediaConnected(): HTMLAudioElement | null {
    if (!this.media) {
      try {
        const element = this.createMedia()
        element.preload = 'none'
        element.setAttribute?.('playsinline', '')
        this.media = element
      } catch {
        return null
      }
    }

    if (!this.mediaListenersBound && typeof this.media.addEventListener === 'function') {
      this.mediaListenersBound = true
      this.media.addEventListener('error', this.mediaErrorHandler)
      this.media.addEventListener('ended', this.mediaEndedHandler)
      this.media.addEventListener('timeupdate', this.mediaTimeUpdateHandler)
    }

    const acquired = this.onAcquireVoiceBus?.() ?? null
    if (acquired && typeof acquired.context.createMediaElementSource === 'function') {
      if (this.connectedContext !== acquired.context || this.connectedBus !== acquired.voiceBus) {
        try {
          if (!this.mediaSource || this.connectedContext !== acquired.context) {
            try { this.mediaSource?.disconnect() } catch { /* Already disconnected. */ }
            this.mediaSource = acquired.context.createMediaElementSource(this.media)
          } else {
            try { this.mediaSource.disconnect() } catch { /* Safe reconnect. */ }
          }
          this.mediaSource.connect(acquired.voiceBus)
          this.connectedContext = acquired.context
          this.connectedBus = acquired.voiceBus
        } catch {
          // If the host refuses MediaElementSource wiring, fall back cleanly to caption-only or direct element output.
        }
      }
    }

    return this.media
  }

  private enterCaptionOnly(track: NarrationTrackEntry | null, startMs = 0, reason: string | null = null): void {
    this.releaseMediaPlayback()
    this.activeTrack = track
    this.audioAvailable = false
    this.errorMessage = reason
    this.usingCaptionTimer = true
    this.captionPaused = false
    this.durationMs = track?.durationMs ?? 0
    this.currentTimeMs = clamp(startMs, 0, Math.max(0, this.durationMs))
    this.captionAnchorNow = this.now()
    this.captionAnchorTimeMs = this.currentTimeMs
    this.state = 'caption-only'
    // No spoken audio is playing, so release ducking immediately.
    this.setDuck(false)
    if (this.durationMs > 0) this.startPoll()
    else this.clearPoll()
    this.emit()
  }

  private releaseMediaPlayback(): void {
    if (!this.media) return
    try { this.media.pause() } catch { /* Non-fatal. */ }
    try { this.media.removeAttribute?.('src') } catch { /* Non-fatal. */ }
    try { this.media.load?.() } catch { /* Non-fatal. */ }
  }

  private syncFromMedia(): void {
    if (!this.media || this.usingCaptionTimer) return
    const nextMs = Math.max(0, Math.round((this.media.currentTime || 0) * 1000))
    const reportedDuration = Number.isFinite(this.media.duration) && this.media.duration > 0
      ? Math.round(this.media.duration * 1000)
      : this.durationMs
    this.durationMs = Math.max(this.durationMs, reportedDuration)
    this.currentTimeMs = this.durationMs > 0 ? clamp(nextMs, 0, this.durationMs) : nextMs
    this.emit()
  }

  private tickCaption(): void {
    if (!this.usingCaptionTimer || this.captionPaused) return
    const elapsed = Math.max(0, this.now() - this.captionAnchorNow)
    const nextMs = this.captionAnchorTimeMs + elapsed
    if (this.durationMs > 0 && nextMs >= this.durationMs) {
      this.currentTimeMs = this.durationMs
      this.usingCaptionTimer = false
      this.clearPoll()
      this.state = 'ended'
      this.setDuck(false)
      this.emit()
      return
    }
    this.currentTimeMs = nextMs
    this.emit()
  }

  private handleMediaError(): void {
    if (this.usingCaptionTimer || this.state === 'idle' || this.state === 'ended') return
    if (this.activeTrack) {
      this.enterCaptionOnly(this.activeTrack, this.currentTimeMs, 'audio-load-failed')
    } else {
      this.clearPoll()
      this.setDuck(false)
      this.audioAvailable = false
      this.errorMessage = 'audio-load-failed'
      this.state = 'error'
      this.emit()
    }
  }

  private handleMediaEnded(): void {
    if (this.usingCaptionTimer) return
    this.clearPoll()
    this.currentTimeMs = this.durationMs
    this.state = 'ended'
    this.setDuck(false)
    this.emit()
  }

  async play(clipId: NarrationClipId, locale: NarrationLocale = 'zh-CN'): Promise<void> {
    const seq = ++this.playSeq
    this.clearPoll()
    this.usingCaptionTimer = false
    this.captionPaused = false
    this.clipId = clipId
    this.locale = locale
    this.currentTimeMs = 0
    this.errorMessage = null
    this.audioAvailable = false
    this.state = 'loading'
    this.emit()

    const manifest = await this.loadManifest()
    if (seq !== this.playSeq) return

    const track = manifest ? (this.trackIndex.get(`${clipId}:${locale}`) ?? null) : null
    if (!track) {
      this.activeTrack = null
      this.durationMs = 0
      this.setDuck(false)
      this.errorMessage = manifest ? 'track-not-found' : 'manifest-unavailable'
      this.state = 'error'
      this.emit()
      return
    }

    this.activeTrack = track
    this.durationMs = track.durationMs

    // Explicit caption-only entry (`url: ""`) skips creating any audio element or request.
    if (!track.url.trim()) {
      this.enterCaptionOnly(track, 0, null)
      return
    }

    const media = this.ensureMediaConnected()
    if (!media) {
      this.enterCaptionOnly(track, 0, 'audio-element-unavailable')
      return
    }

    try {
      media.src = track.url
      media.currentTime = 0
      const playPromise = media.play()
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise
      }
      if (seq !== this.playSeq) {
        try { media.pause() } catch { /* Non-fatal. */ }
        return
      }
      this.audioAvailable = true
      this.usingCaptionTimer = false
      this.state = 'playing'
      this.setDuck(true)
      this.startPoll()
      this.emit()
    } catch {
      if (seq !== this.playSeq) return
      this.enterCaptionOnly(track, 0, 'audio-playback-failed')
    }
  }

  pause(): void {
    if (this.state === 'playing' && this.media) {
      this.syncFromMedia()
      try { this.media.pause() } catch { /* Non-fatal. */ }
      this.clearPoll()
      this.state = 'paused'
      this.setDuck(false)
      this.emit()
      return
    }

    if (this.state === 'caption-only' && !this.captionPaused) {
      const elapsed = Math.max(0, this.now() - this.captionAnchorNow)
      this.currentTimeMs = this.durationMs > 0
        ? clamp(this.captionAnchorTimeMs + elapsed, 0, this.durationMs)
        : this.captionAnchorTimeMs + elapsed
      this.captionPaused = true
      this.clearPoll()
      this.state = 'paused'
      this.setDuck(false)
      this.emit()
    }
  }

  async resume(): Promise<void> {
    if (this.state !== 'paused' || !this.activeTrack) return

    if (this.usingCaptionTimer) {
      this.captionPaused = false
      this.captionAnchorNow = this.now()
      this.captionAnchorTimeMs = this.currentTimeMs
      this.state = 'caption-only'
      this.setDuck(false)
      if (this.durationMs > 0) this.startPoll()
      this.emit()
      return
    }

    if (!this.media) {
      this.enterCaptionOnly(this.activeTrack, this.currentTimeMs, 'audio-element-unavailable')
      return
    }

    const seq = ++this.playSeq
    try {
      const playPromise = this.media.play()
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise
      }
      if (seq !== this.playSeq) {
        try { this.media.pause() } catch { /* Non-fatal. */ }
        return
      }
      this.audioAvailable = true
      this.state = 'playing'
      this.setDuck(true)
      this.startPoll()
      this.emit()
    } catch {
      if (seq !== this.playSeq) return
      this.enterCaptionOnly(this.activeTrack, this.currentTimeMs, 'audio-playback-failed')
    }
  }

  seek(ms: number): void {
    if (!this.activeTrack || this.state === 'idle' || this.state === 'error') return
    const targetMs = clamp(Number.isFinite(ms) ? ms : 0, 0, Math.max(0, this.durationMs))
    this.currentTimeMs = targetMs

    if (this.usingCaptionTimer) {
      this.captionAnchorNow = this.now()
      this.captionAnchorTimeMs = targetMs
      if (this.durationMs > 0 && targetMs >= this.durationMs) {
        this.usingCaptionTimer = false
        this.captionPaused = false
        this.clearPoll()
        this.state = 'ended'
      }
      this.emit()
      return
    }

    if (this.media) {
      try {
        this.media.currentTime = targetMs / 1000
      } catch { /* Non-fatal if media not yet seekable. */ }
    }
    this.emit()
  }

  stop(): void {
    ++this.playSeq
    this.clearPoll()
    this.releaseMediaPlayback()
    this.usingCaptionTimer = false
    this.captionPaused = false
    this.activeTrack = null
    this.clipId = null
    this.currentTimeMs = 0
    this.durationMs = 0
    this.audioAvailable = false
    this.errorMessage = null
    this.state = 'idle'
    this.setDuck(false)
    this.emit()
  }

  hasTrack(clipId: NarrationClipId, locale: NarrationLocale = 'zh-CN'): boolean {
    return this.trackIndex.has(`${clipId}:${locale}`)
  }

  reset(): void {
    this.stop()
    if (this.media && this.mediaListenersBound && typeof this.media.removeEventListener === 'function') {
      this.media.removeEventListener('error', this.mediaErrorHandler)
      this.media.removeEventListener('ended', this.mediaEndedHandler)
      this.media.removeEventListener('timeupdate', this.mediaTimeUpdateHandler)
    }
    try { this.mediaSource?.disconnect() } catch { /* Already disconnected. */ }
    this.mediaSource = null
    this.media = null
    this.connectedContext = null
    this.connectedBus = null
    this.mediaListenersBound = false
    this.manifest = null
    this.manifestPromise = null
    this.trackIndex.clear()
  }
}

export const narrationPlayer = new NarrationPlayer()
