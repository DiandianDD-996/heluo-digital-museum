/**
 * Lazy CC0 dry-sample Foley bank with transparent fallback to soundSynthesis.
 *
 * Never issues a network request until the caller explicitly requests a clip
 * (which only happens after the user opts into sound). Missing manifests,
 * 404 entries, timeouts, or decode errors silently fall back to `null` so the
 * audio engine seamlessly renders the procedural sound instead.
 */

export interface FoleyManifestEntry {
  id: string
  url: string
  mimeType?: string
  bytes?: number
  sha256?: string
  gain?: number
  durationMs?: number
  maxRateDrift?: number
}

export interface FoleyManifest {
  schemaVersion: 1
  revision?: string
  entries?: FoleyManifestEntry[]
  items?: FoleyManifestEntry[]
}

export interface FoleyBankOptions {
  manifestUrl?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

const DEFAULT_MANIFEST_URL = '/media/audio/foley/manifest.json'
const DEFAULT_TIMEOUT_MS = 4_000

async function fetchWithTimeout(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<Response> {
  if (typeof AbortController !== 'function') {
    return fetchImpl(url)
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function isValidEntry(value: unknown): value is FoleyManifestEntry {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string'
    && record.id.length > 0
    && typeof record.url === 'string'
    && record.url.length > 0
}

function extractManifestEntries(value: unknown): FoleyManifestEntry[] | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (record.schemaVersion !== 1) return null
  const list = Array.isArray(record.items) ? record.items : Array.isArray(record.entries) ? record.entries : null
  return list ? list.filter(isValidEntry) : null
}

export class FoleyBank {
  private readonly manifestUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number

  private manifestPromise: Promise<Map<string, FoleyManifestEntry>> | null = null
  private manifestEntries: Map<string, FoleyManifestEntry> | null = null
  private manifestUnavailable = false
  private buffers = new Map<string, AudioBuffer>()
  private failedIds = new Set<string>()
  private inflight = new Map<string, Promise<AudioBuffer | null>>()
  private bufferSampleRate: number | null = null

  constructor(options: FoleyBankOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  }

  private loadManifest(): Promise<Map<string, FoleyManifestEntry>> {
    if (this.manifestEntries) return Promise.resolve(this.manifestEntries)
    if (this.manifestUnavailable) return Promise.resolve(new Map())
    if (this.manifestPromise) return this.manifestPromise

    this.manifestPromise = (async () => {
      try {
        if (typeof this.fetchImpl !== 'function') {
          this.manifestUnavailable = true
          return new Map<string, FoleyManifestEntry>()
        }
        const response = await fetchWithTimeout(this.manifestUrl, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.manifestUnavailable = true
          return new Map<string, FoleyManifestEntry>()
        }
        const json: unknown = await response.json()
        const list = extractManifestEntries(json)
        if (!list) {
          this.manifestUnavailable = true
          return new Map<string, FoleyManifestEntry>()
        }
        const map = new Map<string, FoleyManifestEntry>()
        for (const item of list) {
          map.set(item.id, item)
        }
        this.manifestEntries = map
        return map
      } catch {
        this.manifestUnavailable = true
        return new Map<string, FoleyManifestEntry>()
      } finally {
        this.manifestPromise = null
      }
    })()

    return this.manifestPromise
  }

  async getEntry(id: string): Promise<FoleyManifestEntry | null> {
    const entries = await this.loadManifest()
    return entries.get(id) ?? null
  }

  async loadBuffer(context: AudioContext, id: string): Promise<AudioBuffer | null> {
    if (typeof context.decodeAudioData !== 'function') return null

    if (this.bufferSampleRate !== null && this.bufferSampleRate !== context.sampleRate) {
      this.buffers.clear()
      this.failedIds.clear()
    }
    this.bufferSampleRate = context.sampleRate

    const cached = this.buffers.get(id)
    if (cached) return cached
    if (this.failedIds.has(id) || this.manifestUnavailable) return null

    const pending = this.inflight.get(id)
    if (pending) return pending

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const entries = await this.loadManifest()
        const entry = entries.get(id)
        if (!entry) return null

        const response = await fetchWithTimeout(entry.url, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.failedIds.add(id)
          return null
        }
        const arrayBuffer = await response.arrayBuffer()
        if (arrayBuffer.byteLength === 0) {
          this.failedIds.add(id)
          return null
        }
        const decoded = await context.decodeAudioData(arrayBuffer.slice(0))
        this.buffers.set(id, decoded)
        return decoded
      } catch {
        this.failedIds.add(id)
        return null
      } finally {
        this.inflight.delete(id)
      }
    })()

    this.inflight.set(id, promise)
    return promise
  }

  async preloadGroup(context: AudioContext, ids: readonly string[]): Promise<void> {
    const entries = await this.loadManifest()
    if (entries.size === 0) return
    await Promise.all(ids.map((id) => this.loadBuffer(context, id).catch(() => null)))
  }

  hasBuffer(id: string): boolean {
    return this.buffers.has(id)
  }

  isManifestUnavailable(): boolean {
    return this.manifestUnavailable
  }

  reset(): void {
    this.manifestPromise = null
    this.manifestEntries = null
    this.manifestUnavailable = false
    this.buffers.clear()
    this.failedIds.clear()
    this.inflight.clear()
    this.bufferSampleRate = null
  }
}

export const foleyBank = new FoleyBank()
