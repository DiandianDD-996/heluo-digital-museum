/**
 * Atonal gallery room-tone player connected to `audioSystem`'s `ambienceBus`.
 *
 * Lazily fetches `/media/audio/ambience/manifest.json` only after the visitor
 * enables sound and keeps the independent `museum-audio-room-tone` switch on.
 * Missing assets or decode failures skip silently without disturbing music.
 */

export type RoomToneId = 'hall-air' | 'darkroom-air' | 'reading-air'

export interface RoomToneManifestEntry {
  id: RoomToneId
  url: string
  mimeType?: string
  bytes?: number
  sha256?: string
  durationMs?: number
  gain?: number
  integratedLufs?: number
}

export interface RoomToneManifest {
  schemaVersion: 1
  revision?: string
  tones?: RoomToneManifestEntry[]
  tracks?: RoomToneManifestEntry[]
}

export interface RoomTonePlayerOptions {
  manifestUrl?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  crossfadeSeconds?: number
}

const DEFAULT_MANIFEST_URL = '/media/audio/ambience/manifest.json'
const DEFAULT_TIMEOUT_MS = 4_000
const DEFAULT_CROSSFADE_SECONDS = 1.4
const DEFAULT_TONE_GAIN = 0.28

const VALID_TONES: ReadonlySet<string> = new Set<RoomToneId>([
  'hall-air',
  'darkroom-air',
  'reading-air',
])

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

interface ActiveToneNode {
  tone: RoomToneId
  source: AudioBufferSourceNode
  gain: GainNode
}

export class RoomTonePlayer {
  private readonly manifestUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly crossfadeSeconds: number

  private current: ActiveToneNode | null = null
  private retiringTimers = new Set<ReturnType<typeof setTimeout>>()
  private requestSeq = 0

  private manifestEntries: Map<RoomToneId, RoomToneManifestEntry> | null = null
  private manifestUnavailable = false
  private manifestPromise: Promise<Map<RoomToneId, RoomToneManifestEntry>> | null = null
  private buffers = new Map<RoomToneId, AudioBuffer>()
  private failedTones = new Set<RoomToneId>()
  private inflight = new Map<RoomToneId, Promise<AudioBuffer | null>>()

  constructor(options: RoomTonePlayerOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.crossfadeSeconds = options.crossfadeSeconds ?? DEFAULT_CROSSFADE_SECONDS
  }

  private loadManifest(): Promise<Map<RoomToneId, RoomToneManifestEntry>> {
    if (this.manifestEntries) return Promise.resolve(this.manifestEntries)
    if (this.manifestUnavailable) return Promise.resolve(new Map())
    if (this.manifestPromise) return this.manifestPromise

    this.manifestPromise = (async () => {
      try {
        if (typeof this.fetchImpl !== 'function') {
          this.manifestUnavailable = true
          return new Map<RoomToneId, RoomToneManifestEntry>()
        }
        const response = await fetchWithTimeout(this.manifestUrl, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.manifestUnavailable = true
          return new Map<RoomToneId, RoomToneManifestEntry>()
        }
        const json: unknown = await response.json()
        if (!json || typeof json !== 'object') {
          this.manifestUnavailable = true
          return new Map<RoomToneId, RoomToneManifestEntry>()
        }
        const record = json as Record<string, unknown>
        const rawList = Array.isArray(record.tracks)
          ? record.tracks
          : Array.isArray(record.tones)
            ? record.tones
            : null
        if (record.schemaVersion !== 1 || !rawList) {
          this.manifestUnavailable = true
          return new Map<RoomToneId, RoomToneManifestEntry>()
        }
        const map = new Map<RoomToneId, RoomToneManifestEntry>()
        for (const item of rawList) {
          if (!item || typeof item !== 'object') continue
          const entry = item as Record<string, unknown>
          if (typeof entry.id === 'string' && VALID_TONES.has(entry.id) && typeof entry.url === 'string' && entry.url.length > 0) {
            const durMs = typeof entry.durationMs === 'number'
              ? entry.durationMs
              : typeof entry.durationSeconds === 'number'
                ? Math.round(entry.durationSeconds * 1000)
                : undefined
            map.set(entry.id as RoomToneId, {
              id: entry.id as RoomToneId,
              url: entry.url,
              mimeType: typeof entry.mimeType === 'string' ? entry.mimeType : undefined,
              bytes: typeof entry.bytes === 'number' ? entry.bytes : undefined,
              sha256: typeof entry.sha256 === 'string' ? entry.sha256 : undefined,
              durationMs: durMs,
              gain: typeof entry.gain === 'number' ? entry.gain : undefined,
              integratedLufs: typeof entry.integratedLufs === 'number' ? entry.integratedLufs : undefined,
            })
          }
        }
        this.manifestEntries = map
        return map
      } catch {
        this.manifestUnavailable = true
        return new Map<RoomToneId, RoomToneManifestEntry>()
      } finally {
        this.manifestPromise = null
      }
    })()

    return this.manifestPromise
  }

  private async loadBuffer(context: AudioContext, tone: RoomToneId): Promise<AudioBuffer | null> {
    if (typeof context.decodeAudioData !== 'function') return null

    const cached = this.buffers.get(tone)
    if (cached) return cached
    if (this.failedTones.has(tone) || this.manifestUnavailable) return null

    const inflight = this.inflight.get(tone)
    if (inflight) return inflight

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const entries = await this.loadManifest()
        const entry = entries.get(tone)
        if (!entry) return null
        const response = await fetchWithTimeout(entry.url, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.failedTones.add(tone)
          return null
        }
        const data = await response.arrayBuffer()
        if (data.byteLength === 0) {
          this.failedTones.add(tone)
          return null
        }
        const decoded = await context.decodeAudioData(data.slice(0))
        this.buffers.set(tone, decoded)
        return decoded
      } catch {
        this.failedTones.add(tone)
        return null
      } finally {
        this.inflight.delete(tone)
      }
    })()

    this.inflight.set(tone, promise)
    return promise
  }

  getActiveTone(): RoomToneId | null {
    return this.current?.tone ?? null
  }

  async switchTone(
    context: AudioContext,
    destination: AudioNode,
    tone: RoomToneId | null,
    isStillAllowed?: () => boolean,
  ): Promise<void> {
    if (tone === null) {
      this.stop(context)
      return
    }
    if (!VALID_TONES.has(tone)) return
    if (this.current?.tone === tone) return

    const request = ++this.requestSeq
    const buffer = await this.loadBuffer(context, tone)
    if (request !== this.requestSeq) return
    if (isStillAllowed && !isStillAllowed()) return
    if (context.state !== 'running') return

    if (!buffer) {
      // Missing or failed room tone silently drops out without breaking music.
      this.fadeOutCurrent(context, this.crossfadeSeconds * 0.5)
      return
    }

    this.fadeOutCurrent(context, this.crossfadeSeconds)

    const source = context.createBufferSource()
    const gain = context.createGain()
    const targetGain = this.manifestEntries?.get(tone)?.gain ?? DEFAULT_TONE_GAIN

    source.buffer = buffer
    source.loop = true
    const now = context.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(targetGain, now + this.crossfadeSeconds)

    source.connect(gain)
    gain.connect(destination)
    source.start(0)

    this.current = { tone, source, gain }
  }

  private fadeOutCurrent(context: AudioContext | null, fadeSeconds: number): void {
    const previous = this.current
    if (!previous) return
    this.current = null

    if (context && fadeSeconds > 0) {
      const now = context.currentTime
      previous.gain.gain.cancelScheduledValues(now)
      previous.gain.gain.setValueAtTime(previous.gain.gain.value, now)
      previous.gain.gain.linearRampToValueAtTime(0, now + fadeSeconds)

      const timer = setTimeout(() => {
        this.retiringTimers.delete(timer)
        try { previous.source.stop() } catch { /* Already stopped. */ }
        try { previous.source.disconnect?.() } catch { /* Optional in minimal stubs. */ }
        try { previous.gain.disconnect?.() } catch { /* Optional in minimal stubs. */ }
      }, fadeSeconds * 1000)
      this.retiringTimers.add(timer)
    } else {
      try { previous.source.stop() } catch { /* Already stopped. */ }
      try { previous.source.disconnect?.() } catch { /* Optional in minimal stubs. */ }
      try { previous.gain.disconnect?.() } catch { /* Optional in minimal stubs. */ }
    }
  }

  stop(context: AudioContext | null = null, immediate = false): void {
    ++this.requestSeq
    this.fadeOutCurrent(immediate ? null : context, immediate ? 0 : this.crossfadeSeconds)
  }

  reset(): void {
    ++this.requestSeq
    for (const timer of this.retiringTimers) clearTimeout(timer)
    this.retiringTimers.clear()
    this.stop(null, true)
    this.manifestEntries = null
    this.manifestUnavailable = false
    this.manifestPromise = null
    this.buffers.clear()
    this.failedTones.clear()
    this.inflight.clear()
  }
}

export const roomTonePlayer = new RoomTonePlayer()
