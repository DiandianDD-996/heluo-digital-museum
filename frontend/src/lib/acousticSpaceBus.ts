/**
 * Real-time shared hall convolution bus with dual A/B crossfade slots,
 * distance low-pass filtering, and azimuth stereo panning offset.
 *
 * Designed to degrade cleanly to a pure dry pass-through whenever the
 * host lacks `ConvolverNode`, the device is constrained, or an IR asset
 * is missing / fails to decode.
 */

export type ReverbRoomId = 'corridor' | 'bronze-darkroom' | 'catalog-nearfield'

export interface SpatialListenerParams {
  /** Camera azimuth in radians (0 = front, -PI/2 = left, +PI/2 = right). */
  azimuthRad: number
  /** Normalized distance: 0 = closest macro shot, 1 = farthest wide view. */
  distanceNorm: number
  /** Optional angular speed (rad/s) for subtle air movement cues. */
  angularSpeed?: number
}

export interface IrManifestEntry {
  id: ReverbRoomId
  url: string
  mimeType?: string
  bytes?: number
  sha256?: string
  durationSec?: number
  wetGain?: number
}

export interface IrManifest {
  schemaVersion: 1
  revision?: string
  rooms?: IrManifestEntry[]
  items?: IrManifestEntry[]
}

export interface AcousticSpaceBusOptions {
  manifestUrl?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
  baseWetGain?: number
  crossfadeSeconds?: number
  isConstrained?: () => boolean
}

const DEFAULT_IR_MANIFEST_URL = '/media/audio/ir/manifest.json'
const DEFAULT_TIMEOUT_MS = 4_000
const DEFAULT_CROSSFADE_SECONDS = 0.9
const DEFAULT_BASE_WET_GAIN = 0.16
const MAX_PAN_OFFSET = 0.35
const MIN_SPATIAL_FREQ = 5_500
const MAX_SPATIAL_FREQ = 16_000
const DEFAULT_ROOM_WET: Record<ReverbRoomId, number> = {
  corridor: 0.16,
  'bronze-darkroom': 0.2,
  'catalog-nearfield': 0.1,
}

const VALID_ROOMS: ReadonlySet<string> = new Set<ReverbRoomId>([
  'corridor',
  'bronze-darkroom',
  'catalog-nearfield',
])

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function defaultIsConstrained(): boolean {
  if (typeof document !== 'undefined' && document.documentElement?.dataset?.performanceTier === 'constrained') {
    return true
  }
  return false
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

function rampParam(ctx: AudioContext, param: AudioParam, target: number, duration: number): void {
  const now = ctx.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  if (duration <= 0) {
    param.setValueAtTime(target, now)
    return
  }
  param.linearRampToValueAtTime(target, now + duration)
}

interface ConvolverSlot {
  convolver: ConvolverNode
  gain: GainNode
  room: ReverbRoomId | null
}

export class AcousticSpaceBus {
  private readonly manifestUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly baseWetGain: number
  private readonly crossfadeSeconds: number
  private readonly isConstrained: () => boolean

  private context: AudioContext | null = null
  private inputNode: GainNode | null = null
  private wetSendGain: GainNode | null = null
  private spatialFilter: BiquadFilterNode | null = null
  private slots: [ConvolverSlot, ConvolverSlot] | null = null
  private activeSlotIndex: 0 | 1 = 0
  private wetEnabled = true

  private currentRoom: ReverbRoomId = 'corridor'
  private spatialPanOffset = 0
  private spatialFrequency = MAX_SPATIAL_FREQ
  private roomRequestSeq = 0

  private manifestEntries: Map<ReverbRoomId, IrManifestEntry> | null = null
  private manifestUnavailable = false
  private manifestPromise: Promise<Map<ReverbRoomId, IrManifestEntry>> | null = null
  private irBuffers = new Map<ReverbRoomId, AudioBuffer>()
  private failedRooms = new Set<ReverbRoomId>()
  private irInflight = new Map<ReverbRoomId, Promise<AudioBuffer | null>>()

  constructor(options: AcousticSpaceBusOptions = {}) {
    this.manifestUrl = options.manifestUrl ?? DEFAULT_IR_MANIFEST_URL
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args))
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.baseWetGain = options.baseWetGain ?? DEFAULT_BASE_WET_GAIN
    this.crossfadeSeconds = options.crossfadeSeconds ?? DEFAULT_CROSSFADE_SECONDS
    this.isConstrained = options.isConstrained ?? defaultIsConstrained
  }

  attach(context: AudioContext, destination: AudioNode): boolean {
    if (this.context === context && this.inputNode) {
      return this.slots !== null
    }
    this.detach()
    this.context = context

    const input = context.createGain()
    input.gain.value = 1

    const hasFilter = typeof context.createBiquadFilter === 'function'
    let dryTail: AudioNode = input
    if (hasFilter) {
      const filter = context.createBiquadFilter()
      filter.type = 'lowpass'
      if (filter.frequency) filter.frequency.value = this.spatialFrequency
      if (filter.Q) filter.Q.value = 0.707
      input.connect(filter)
      dryTail = filter
      this.spatialFilter = filter
    }
    dryTail.connect(destination)
    this.inputNode = input

    const canConvolve = typeof context.createConvolver === 'function'
      && typeof context.decodeAudioData === 'function'
      && !this.isConstrained()

    if (canConvolve) {
      const wetSend = context.createGain()
      wetSend.gain.value = this.wetEnabled ? 1 : 0
      dryTail.connect(wetSend)

      const makeSlot = (): ConvolverSlot => {
        const convolver = context.createConvolver()
        convolver.normalize = true
        const gain = context.createGain()
        gain.gain.value = 0
        wetSend.connect(convolver)
        convolver.connect(gain)
        gain.connect(destination)
        return { convolver, gain, room: null }
      }

      this.wetSendGain = wetSend
      this.slots = [makeSlot(), makeSlot()]
      this.activeSlotIndex = 0
      void this.loadAndActivateRoom(this.currentRoom)
      return true
    }

    return false
  }

  getInput(): GainNode | null {
    return this.inputNode
  }

  getWetSendGain(): GainNode | null {
    return this.wetSendGain
  }

  getSpatialFilter(): BiquadFilterNode | null {
    return this.spatialFilter
  }

  getReverbRoom(): ReverbRoomId {
    return this.currentRoom
  }

  getSpatialPanOffset(): number {
    return this.spatialPanOffset
  }

  getSpatialFrequency(): number {
    return this.spatialFrequency
  }

  isConvolutionActive(): boolean {
    return this.slots !== null && this.wetEnabled
  }

  setWetEnabled(enabled: boolean): void {
    this.wetEnabled = enabled
    if (this.context && this.wetSendGain) {
      rampParam(this.context, this.wetSendGain.gain, enabled ? 1 : 0, 0.25)
    }
  }

  setReverbRoom(room: ReverbRoomId): void {
    if (!VALID_ROOMS.has(room)) return
    const changed = this.currentRoom !== room
    this.currentRoom = room
    if (!this.context || !this.slots) return
    if (!changed && this.slots[this.activeSlotIndex].room === room) return
    void this.loadAndActivateRoom(room)
  }

  setSpatialListener(params: SpatialListenerParams | null): void {
    if (!params) {
      this.spatialPanOffset = 0
      this.spatialFrequency = MAX_SPATIAL_FREQ
    } else {
      const azimuth = Number.isFinite(params.azimuthRad) ? params.azimuthRad : 0
      const distance = Number.isFinite(params.distanceNorm) ? clamp(params.distanceNorm, 0, 1) : 0
      this.spatialPanOffset = clamp(Math.sin(azimuth) * MAX_PAN_OFFSET, -MAX_PAN_OFFSET, MAX_PAN_OFFSET)
      // 0 = closest macro shot (bright 16kHz), 1 = farthest view (softer 5.5kHz).
      this.spatialFrequency = MAX_SPATIAL_FREQ + (MIN_SPATIAL_FREQ - MAX_SPATIAL_FREQ) * distance
    }

    if (this.context && this.spatialFilter) {
      rampParam(this.context, this.spatialFilter.frequency, this.spatialFrequency, 0.12)
    }
  }

  /** Computes the clamped stereo pan for a spatial cue given an optional offset. */
  resolveCuePan(panOffset = 0): number {
    return clamp(this.spatialPanOffset + panOffset, -1, 1)
  }

  private loadManifest(): Promise<Map<ReverbRoomId, IrManifestEntry>> {
    if (this.manifestEntries) return Promise.resolve(this.manifestEntries)
    if (this.manifestUnavailable) return Promise.resolve(new Map())
    if (this.manifestPromise) return this.manifestPromise

    this.manifestPromise = (async () => {
      try {
        if (typeof this.fetchImpl !== 'function') {
          this.manifestUnavailable = true
          return new Map<ReverbRoomId, IrManifestEntry>()
        }
        const response = await fetchWithTimeout(this.manifestUrl, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.manifestUnavailable = true
          return new Map<ReverbRoomId, IrManifestEntry>()
        }
        const json: unknown = await response.json()
        if (!json || typeof json !== 'object') {
          this.manifestUnavailable = true
          return new Map<ReverbRoomId, IrManifestEntry>()
        }
        const record = json as Record<string, unknown>
        const rawList = Array.isArray(record.items)
          ? record.items
          : Array.isArray(record.rooms)
            ? record.rooms
            : null
        if (record.schemaVersion !== 1 || !rawList) {
          this.manifestUnavailable = true
          return new Map<ReverbRoomId, IrManifestEntry>()
        }
        const map = new Map<ReverbRoomId, IrManifestEntry>()
        for (const item of rawList) {
          if (!item || typeof item !== 'object') continue
          const entry = item as Record<string, unknown>
          if (typeof entry.id === 'string' && VALID_ROOMS.has(entry.id) && typeof entry.url === 'string' && entry.url.length > 0) {
            const dur = typeof entry.durationSeconds === 'number'
              ? entry.durationSeconds
              : typeof entry.durationSec === 'number'
                ? entry.durationSec
                : undefined
            map.set(entry.id as ReverbRoomId, {
              id: entry.id as ReverbRoomId,
              url: entry.url,
              mimeType: typeof entry.mimeType === 'string' ? entry.mimeType : undefined,
              bytes: typeof entry.bytes === 'number' ? entry.bytes : undefined,
              sha256: typeof entry.sha256 === 'string' ? entry.sha256 : undefined,
              durationSec: dur,
              wetGain: typeof entry.wetGain === 'number' ? entry.wetGain : undefined,
            })
          }
        }
        this.manifestEntries = map
        return map
      } catch {
        this.manifestUnavailable = true
        return new Map<ReverbRoomId, IrManifestEntry>()
      } finally {
        this.manifestPromise = null
      }
    })()

    return this.manifestPromise
  }

  private async loadIrBuffer(context: AudioContext, room: ReverbRoomId): Promise<AudioBuffer | null> {
    const cached = this.irBuffers.get(room)
    if (cached) return cached
    if (this.failedRooms.has(room) || this.manifestUnavailable) return null

    const inflight = this.irInflight.get(room)
    if (inflight) return inflight

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const entries = await this.loadManifest()
        const entry = entries.get(room)
        if (!entry) return null
        const response = await fetchWithTimeout(entry.url, this.fetchImpl, this.timeoutMs)
        if (!response.ok) {
          this.failedRooms.add(room)
          return null
        }
        const data = await response.arrayBuffer()
        if (data.byteLength === 0) {
          this.failedRooms.add(room)
          return null
        }
        const buffer = await context.decodeAudioData(data.slice(0))
        this.irBuffers.set(room, buffer)
        return buffer
      } catch {
        this.failedRooms.add(room)
        return null
      } finally {
        this.irInflight.delete(room)
      }
    })()

    this.irInflight.set(room, promise)
    return promise
  }

  private async loadAndActivateRoom(room: ReverbRoomId): Promise<void> {
    const ctx = this.context
    const slots = this.slots
    if (!ctx || !slots) return

    const requestId = ++this.roomRequestSeq
    const buffer = await this.loadIrBuffer(ctx, room)
    if (requestId !== this.roomRequestSeq || this.context !== ctx || !this.slots) return

    if (!buffer) {
      // Missing or failed IR gracefully fades wet slots down to dry pass-through.
      for (const slot of this.slots) {
        rampParam(ctx, slot.gain.gain, 0, this.crossfadeSeconds * 0.5)
      }
      return
    }

    const activeSlot = this.slots[this.activeSlotIndex]
    const targetGain = this.manifestEntries?.get(room)?.wetGain ?? DEFAULT_ROOM_WET[room] ?? this.baseWetGain
    if (activeSlot.room === room) {
      rampParam(ctx, activeSlot.gain.gain, targetGain, this.crossfadeSeconds * 0.5)
      return
    }

    const nextIndex: 0 | 1 = this.activeSlotIndex === 0 ? 1 : 0
    const nextSlot = this.slots[nextIndex]

    try {
      nextSlot.convolver.buffer = buffer
    } catch {
      return
    }
    nextSlot.room = room

    rampParam(ctx, activeSlot.gain.gain, 0, this.crossfadeSeconds)
    rampParam(ctx, nextSlot.gain.gain, targetGain, this.crossfadeSeconds)
    this.activeSlotIndex = nextIndex
  }

  detach(): void {
    ++this.roomRequestSeq
    try { this.inputNode?.disconnect() } catch { /* Already disconnected. */ }
    try { this.spatialFilter?.disconnect() } catch { /* Already disconnected. */ }
    try { this.wetSendGain?.disconnect() } catch { /* Already disconnected. */ }
    if (this.slots) {
      for (const slot of this.slots) {
        try { slot.convolver.disconnect() } catch { /* Already disconnected. */ }
        try { slot.gain.disconnect() } catch { /* Already disconnected. */ }
      }
    }
    this.inputNode = null
    this.spatialFilter = null
    this.wetSendGain = null
    this.slots = null
    this.context = null
  }

  reset(): void {
    this.detach()
    this.currentRoom = 'corridor'
    this.spatialPanOffset = 0
    this.spatialFrequency = MAX_SPATIAL_FREQ
    this.wetEnabled = true
    this.manifestEntries = null
    this.manifestUnavailable = false
    this.manifestPromise = null
    this.irBuffers.clear()
    this.failedRooms.clear()
    this.irInflight.clear()
  }
}

export const acousticSpaceBus = new AcousticSpaceBus()
