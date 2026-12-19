/**
 * Once-per-session opening ceremony arbiter triggered exclusively from the
 * visitor's first valid user gesture (`ruler` | `control` | `darkroom-invite` | `enter-3d`).
 *
 * Plays the opening bronze chime through the host callback and notifies any
 * registered visual listeners (e.g., HeluoPattern shimmer or AcousticRuler ripple)
 * exactly once per session. Respects `prefers-reduced-motion` and silent mode.
 */

export type OpeningCeremonySource = 'ruler' | 'control' | 'darkroom-invite' | 'enter-3d'

export interface OpeningCeremonyEvent {
  source: OpeningCeremonySource
  timestampMs: number
}

export interface OpeningCeremonyOptions {
  playOpening?: () => Promise<void> | void
  isAudioEnabled?: () => boolean
  isReducedMotion?: () => boolean
  now?: () => number
}

function defaultReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

export class OpeningCeremonyController {
  private triggered = false
  private triggeredSource: OpeningCeremonySource | null = null
  private listeners = new Set<(event: OpeningCeremonyEvent) => void>()

  private readonly playOpening: (() => Promise<void> | void) | undefined
  private readonly isAudioEnabled: () => boolean
  private readonly isReducedMotion: () => boolean
  private readonly now: () => number

  constructor(options: OpeningCeremonyOptions = {}) {
    this.playOpening = options.playOpening
    this.isAudioEnabled = options.isAudioEnabled ?? (() => true)
    this.isReducedMotion = options.isReducedMotion ?? defaultReducedMotion
    this.now = options.now ?? (() => Date.now())
  }

  subscribe(listener: (event: OpeningCeremonyEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  hasTriggered(): boolean {
    return this.triggered
  }

  getTriggeredSource(): OpeningCeremonySource | null {
    return this.triggeredSource
  }

  trigger(source: OpeningCeremonySource): boolean {
    if (this.triggered) return false
    if (this.isReducedMotion() || !this.isAudioEnabled()) return false

    this.triggered = true
    this.triggeredSource = source
    const event: OpeningCeremonyEvent = { source, timestampMs: this.now() }

    if (this.playOpening) {
      void Promise.resolve(this.playOpening()).catch(() => {})
    }

    for (const listener of this.listeners) {
      listener(event)
    }
    return true
  }

  reset(): void {
    this.triggered = false
    this.triggeredSource = null
  }
}

export const openingCeremony = new OpeningCeremonyController()
