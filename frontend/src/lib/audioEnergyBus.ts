/**
 * Shared low-band audio energy envelope bus (contract §5.4).
 *
 * Reads the single 2048-pt FFT side-tap from `audioSystem.acquireMusicAnalyser()`
 * over 60–240 Hz, applies a 450 ms first-order exponential smoothing filter, and
 * emits clamped `[0, 1]` samples. Zero RAF overhead when there are no
 * subscribers, sound is muted/paused, the tab is hidden, performance tier is
 * not `full`, or `prefers-reduced-motion: reduce` is active.
 */

export interface AudioEnergySample {
  /** Strongly smoothed 60–240 Hz low-band breathing envelope clamped to [0, 1]. */
  lowBand: number
  /** True only while audible playback drives live sampling. */
  active: boolean
}

export interface AudioEnergyBusSource {
  isAudible: () => boolean
  acquireAnalyser: () => AnalyserNode | null
  releaseAnalyser: () => void
  sampleRate: () => number
  onStateChange?: (listener: () => void) => () => void
}

export interface AudioEnergyBusOptions {
  requestFrame?: (cb: FrameRequestCallback) => number
  cancelFrame?: (id: number) => void
  now?: () => number
  isReducedMotion?: () => boolean
  isDocumentHidden?: () => boolean
  isFullPerformanceTier?: () => boolean
}

const LOW_FREQ_HZ = 60
const HIGH_FREQ_HZ = 240
const SMOOTH_TAU_SECONDS = 0.45
const NOISE_FLOOR = 0.04
const DYNAMIC_RANGE = 0.42
const DEFAULT_SAMPLE_RATE = 44_100
const FFT_SIZE = 2048

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function computeLowBandBinRange(sampleRate: number, fftSize = FFT_SIZE): [number, number] {
  const safeRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : DEFAULT_SAMPLE_RATE
  const binHz = safeRate / fftSize
  const maxBin = Math.max(0, Math.floor(fftSize / 2) - 1)
  const start = clamp(Math.floor(LOW_FREQ_HZ / binHz), 0, maxBin)
  const end = clamp(Math.floor(HIGH_FREQ_HZ / binHz), start, maxBin)
  return [start, end]
}

export function computeLowBandRms(bins: Uint8Array, startBin: number, endBin: number): number {
  if (bins.length === 0) return 0
  const lo = clamp(startBin, 0, bins.length - 1)
  const hi = clamp(endBin, lo, bins.length - 1)
  let sumSq = 0
  const count = hi - lo + 1
  for (let i = lo; i <= hi; i++) {
    const normalized = (bins[i] ?? 0) / 255
    sumSq += normalized * normalized
  }
  return Math.sqrt(sumSq / count)
}

export function smoothLowBandEnvelope(previous: number, raw: number, dtSeconds: number): number {
  const safeDt = Math.max(0, Math.min(dtSeconds, 0.25))
  const alpha = 1 - Math.exp(-safeDt / SMOOTH_TAU_SECONDS)
  return previous + (raw - previous) * alpha
}

export function mapLowBandEnergy(smoothed: number): number {
  return clamp((smoothed - NOISE_FLOOR) / DYNAMIC_RANGE, 0, 1)
}

function defaultReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function defaultDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function defaultFullTier(): boolean {
  if (typeof document === 'undefined') return true
  const tier = document.documentElement?.dataset?.performanceTier
  return tier === undefined || tier === 'full'
}

export class AudioEnergyBus {
  private source: AudioEnergyBusSource | null = null
  private listeners = new Set<(sample: AudioEnergySample) => void>()
  private rafId: number | null = null
  private lastTimestampMs = 0
  private smoothed = 0
  private analyser: AnalyserNode | null = null
  private analyserHeld = false
  private frequencyData: Uint8Array<ArrayBuffer> | null = null
  private visibilityBound = false
  private stopSourceObserver: (() => void) | null = null
  private lastEmitted: AudioEnergySample = { lowBand: 0, active: false }

  private readonly requestFrame: (cb: FrameRequestCallback) => number
  private readonly cancelFrame: (id: number) => void
  private readonly now: () => number
  private readonly isReducedMotion: () => boolean
  private readonly isDocumentHidden: () => boolean
  private readonly isFullPerformanceTier: () => boolean

  private readonly handleVisibilityChange = () => {
    this.reconcile()
  }

  constructor(options: AudioEnergyBusOptions = {}) {
    this.requestFrame = options.requestFrame ?? ((cb) => requestAnimationFrame(cb))
    this.cancelFrame = options.cancelFrame ?? ((id) => cancelAnimationFrame(id))
    this.now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))
    this.isReducedMotion = options.isReducedMotion ?? defaultReducedMotion
    this.isDocumentHidden = options.isDocumentHidden ?? defaultDocumentHidden
    this.isFullPerformanceTier = options.isFullPerformanceTier ?? defaultFullTier
  }

  bindSource(source: AudioEnergyBusSource): void {
    this.stopSourceObserver?.()
    this.stopSourceObserver = null
    this.source = source
    if (source.onStateChange) {
      this.stopSourceObserver = source.onStateChange(() => this.reconcile())
    }
    this.reconcile()
  }

  subscribe(listener: (sample: AudioEnergySample) => void): () => void {
    this.listeners.add(listener)
    this.ensureVisibilityListener()
    this.reconcile()
    // Deliver current safe sample immediately so consumers stay synchronized.
    listener(this.lastEmitted)
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size === 0) {
        this.stopLoop(true)
        this.removeVisibilityListener()
      }
    }
  }

  getSample(): AudioEnergySample {
    return this.lastEmitted
  }

  isLoopRunning(): boolean {
    return this.rafId !== null
  }

  notifyStateChange(): void {
    this.reconcile()
  }

  private ensureVisibilityListener(): void {
    if (this.visibilityBound || typeof document === 'undefined') return
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.visibilityBound = true
  }

  private removeVisibilityListener(): void {
    if (!this.visibilityBound || typeof document === 'undefined') return
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.visibilityBound = false
  }

  private canSample(): boolean {
    return this.listeners.size > 0
      && this.source !== null
      && this.source.isAudible()
      && !this.isDocumentHidden()
      && !this.isReducedMotion()
      && this.isFullPerformanceTier()
  }

  private emit(sample: AudioEnergySample): void {
    this.lastEmitted = sample
    for (const listener of this.listeners) {
      listener(sample)
    }
  }

  private releaseAnalyser(): void {
    if (this.analyserHeld && this.source) {
      this.source.releaseAnalyser()
    }
    this.analyserHeld = false
    this.analyser = null
  }

  private stopLoop(emitZero: boolean): void {
    if (this.rafId !== null) {
      this.cancelFrame(this.rafId)
      this.rafId = null
    }
    this.lastTimestampMs = 0
    this.smoothed = 0
    this.releaseAnalyser()
    if (emitZero && (this.lastEmitted.active || this.lastEmitted.lowBand !== 0)) {
      this.emit({ lowBand: 0, active: false })
    } else if (emitZero) {
      this.lastEmitted = { lowBand: 0, active: false }
    }
  }

  private reconcile(): void {
    if (!this.canSample()) {
      this.stopLoop(true)
      return
    }
    if (!this.analyserHeld && this.source) {
      this.analyser = this.source.acquireAnalyser()
      this.analyserHeld = true
    }
    if (!this.analyser || typeof this.analyser.getByteFrequencyData !== 'function') {
      this.stopLoop(true)
      return
    }
    if (!this.frequencyData || this.frequencyData.length !== this.analyser.frequencyBinCount) {
      this.frequencyData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount))
    }
    if (this.rafId === null) {
      this.lastTimestampMs = this.now()
      this.rafId = this.requestFrame(this.tick)
    }
  }

  private readonly tick = (timestampMs: number): void => {
    this.rafId = null
    if (!this.canSample() || !this.analyser || !this.frequencyData || !this.source) {
      this.stopLoop(true)
      return
    }

    const nowMs = Number.isFinite(timestampMs) ? timestampMs : this.now()
    const dtSeconds = Math.max(0, (nowMs - this.lastTimestampMs) / 1000)
    this.lastTimestampMs = nowMs

    this.analyser.getByteFrequencyData(this.frequencyData)
    const fftSize = this.analyser.fftSize || FFT_SIZE
    const [startBin, endBin] = computeLowBandBinRange(this.source.sampleRate(), fftSize)
    const raw = computeLowBandRms(this.frequencyData, startBin, endBin)
    this.smoothed = smoothLowBandEnvelope(this.smoothed, raw, dtSeconds)
    const lowBand = mapLowBandEnergy(this.smoothed)

    this.emit({ lowBand, active: true })
    this.rafId = this.requestFrame(this.tick)
  }

  reset(): void {
    this.stopLoop(true)
    this.removeVisibilityListener()
    this.stopSourceObserver?.()
    this.stopSourceObserver = null
    this.listeners.clear()
    this.source = null
  }
}

export const audioEnergyBus = new AudioEnergyBus()
