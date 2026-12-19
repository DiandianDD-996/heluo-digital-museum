/**
 * Museum Audio System
 * 河洛数字博物馆音效系统
 *
 * Manages interaction sounds, transitions, ambience, room tone, narrative
 * audio, spatial acoustics, and curatorial narration with user preferences.
 *
 * All heavy sub-engines (soundSynthesis + its lazy delegates: foleyBank,
 * acousticSpaceBus, roomTonePlayer, narrationPlayer, audioEnergyBus,
 * openingCeremony) sit behind ONE dynamic `import()` boundary so the entry
 * chunk stays well inside the initial JS gzip budget.
 */
let extPromise: Promise<typeof import('./soundSynthesis')> | null = null
const loadExt = () => (extPromise ??= import('./soundSynthesis'))

export type { ReverbRoomId, SpatialListenerParams } from './acousticSpaceBus'
export type { RoomToneId } from './roomTonePlayer'
export type { AudioEnergySample } from './audioEnergyBus'
export type {
  NarrationClipId,
  NarrationLocale,
  NarrationPlayState,
  NarrationSnapshot,
} from './narrationPlayer'
export type { OpeningCeremonySource } from './openingCeremony'

import type { ReverbRoomId, SpatialListenerParams } from './acousticSpaceBus'
import type { RoomToneId } from './roomTonePlayer'
import type { AudioEnergySample } from './audioEnergyBus'
import type { NarrationClipId, NarrationLocale, NarrationSnapshot } from './narrationPlayer'
import type { OpeningCeremonySource } from './openingCeremony'
import type { AudioRuntimeHost } from './soundSynthesis'

export type CuratorialLightPreset = 'daylight' | 'spotlight' | 'raking'

export type InteractionSound =
  | 'click'
  | 'hover'
  | 'toggle'
  | 'error'
  | 'success'
  | 'awaken-bronze'
  | 'awaken-jade'
  | 'awaken-ink'
  | 'raking-tick'
  | 'loupe-latch'
  | 'rubbing-brush'
  | 'observation-chime'

export type TransitionSound = 'pageChange' | 'reveal' | 'dismiss'
export type AmbienceScene = 'hall' | 'bronze' | 'jade' | 'river'
export type NarrativeSound = 'opening' | 'discovery' | 'ending'
export type VolumeTier = 'silent' | 'quiet' | 'normal' | 'rich'

export const VOLUME_TIER_GAIN: Record<VolumeTier, number> = {
  silent: 0,
  quiet: 0.45,
  normal: 1,
  rich: 1.45,
}

export const VOLUME_TIER_ORDER: VolumeTier[] = ['silent', 'quiet', 'normal', 'rich']

export interface BusLevels {
  sfx: number
  music: number
  ambience: number
}

export const DEFAULT_BUS_LEVELS: BusLevels = {
  sfx: 1,
  music: 0.62,
  ambience: 0.32,
}

const STORAGE_KEYS = {
  master: 'museum-audio-enabled',
  sfx: 'museum-audio-sfx',
  music: 'museum-audio-music',
  roomTone: 'museum-audio-room-tone',
  tier: 'museum-audio-volume-tier',
} as const

// Four-level ducking priority (lowest multiplier wins):
// 1. narration (0.24 music / 0.55 roomTone) > 2. focusDuck (0.72) > 3. chime (0.42) > 4. baseline (1.0)
const DUCK_DEPTH = 0.42
const DUCK_ATTACK = 0.18
const DUCK_RELEASE = 1.6
const LIGHT_SHELF: Record<CuratorialLightPreset, number> = { daylight: 0.8, spotlight: 0, raking: -1.6 }

interface PlayOptions {
  volume?: number
  pan?: number
  rate?: number
}

export const IDLE_NARRATION: NarrationSnapshot = {
  state: 'idle',
  clipId: null,
  locale: 'zh-CN',
  currentTimeMs: 0,
  durationMs: 0,
  activeCue: null,
  activeCueIndex: -1,
  audioAvailable: false,
  errorMessage: null,
  title: null,
}

class MuseumAudioSystem {
  private context: AudioContext | null = null
  private sounds = new Map<string, AudioBuffer>()
  private currentAmbience: AudioBufferSourceNode | null = null
  private currentAmbienceGain: GainNode | null = null
  private currentAmbienceScene: AmbienceScene | null = null
  private enabled = false
  private sfxEnabled = true
  private musicEnabled = true
  private roomToneEnabled = true
  private volumeTier: VolumeTier = 'normal'
  private busLevels: BusLevels = { ...DEFAULT_BUS_LEVELS }
  private lastPlayTime = new Map<string, number>()
  private loadingPromises = new Map<string, Promise<AudioBuffer>>()
  private sfxEpoch = 0

  private masterGain: GainNode | null = null
  private sfxBus: GainNode | null = null
  private musicBus: GainNode | null = null
  private ambienceBus: GainNode | null = null
  private duckGain: GainNode | null = null
  private ambienceDuckGain: GainNode | null = null
  private voiceBus: GainNode | null = null
  private themeFilter: BiquadFilterNode | null = null
  private spaceFilter: BiquadFilterNode | null = null
  private musicAnalyser: AnalyserNode | null = null
  private analyserConsumers = 0
  private duckReleaseTimer: ReturnType<typeof setTimeout> | null = null
  private narrativeDuckFactor = 1
  private narrationDuckActive = false
  private focusDuckSources = new Map<string, number>()
  private currentDuckTarget = 1
  private acousticTheme: 'light' | 'dark' = 'light'
  private acousticSpace: 'default' | 'pointcloud' = 'default'
  private lightPreset: CuratorialLightPreset | null = null
  private listenedContext: AudioContext | null = null
  private contextStateCallbacks = new Set<(state: string) => void>()

  private spatialListenerSeq = 0
  private extMod: typeof import('./soundSynthesis') | null = null
  private reverbRoom: ReverbRoomId = 'corridor'
  private currentRoomTone: RoomToneId | null = null
  private ambienceRequest = 0
  private narrationSubs = new Set<(s: NarrationSnapshot) => void>()
  private latestNarration: NarrationSnapshot = IDLE_NARRATION

  private readonly host: AudioRuntimeHost = {
    getContext: () => this.context,
    ensureContext: () => { try { this.ensureContext(); return this.context } catch { return null } },
    getSfxBus: () => this.sfxBus,
    getAmbienceDuckGain: () => this.ensureAmbienceDuckGain(),
    ensureVoiceBus: () => this.ensureVoiceBus(),
    isEnabled: () => this.enabled,
    isMusicAudible: () => this.enabled && this.musicEnabled && this.volumeTier !== 'silent',
    isSfxEnabled: () => this.isSfxEnabled(),
    isRoomToneEnabled: () => this.roomToneEnabled,
    acquireMusicAnalyser: () => this.acquireMusicAnalyser(),
    releaseMusicAnalyser: () => this.releaseMusicAnalyser(),
    setNarrationDuck: (a) => this.setNarrationDuck(a),
    playOpeningChime: () => this.playNarrative('opening', { volume: 0.28 }),
    emitNarration: (s) => {
      this.latestNarration = s
      for (const cb of this.narrationSubs) cb(s)
    },
  }

  constructor() {
    this.volumeTier = this.loadTier()
    this.sfxEnabled = this.loadFlag(STORAGE_KEYS.sfx, true)
    this.musicEnabled = this.loadFlag(STORAGE_KEYS.music, true)
    this.roomToneEnabled = this.loadFlag(STORAGE_KEYS.roomTone, true)
    this.enabled = this.loadPreference()

    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.enabled = false
    }
  }

  private async getExt() {
    if (this.extMod) return this.extMod
    try {
      this.extMod = await loadExt()
      return this.extMod
    } catch (e) {
      extPromise = null
      throw e
    }
  }

  // -------------------------------------------------------------------
  // Preferences
  // -------------------------------------------------------------------

  private loadPreference(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEYS.master) === 'true'
    } catch { return false }
  }

  private saveFlag(key: string, value: string): void {
    try { localStorage.setItem(key, value) } catch { /* Non-fatal. */ }
  }

  private loadFlag(key: string, fallback: boolean): boolean {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
      return raw === null ? fallback : raw === 'true'
    } catch { return fallback }
  }

  private loadTier(): VolumeTier {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.tier) : null
      return raw && (VOLUME_TIER_ORDER as string[]).includes(raw) ? raw as VolumeTier : 'normal'
    } catch { return 'normal' }
  }

  // -------------------------------------------------------------------
  // Graph construction
  // -------------------------------------------------------------------

  private ensureContext(): void {
    if (!this.context) this.context = new AudioContext()

    if (this.listenedContext !== this.context && typeof this.context.addEventListener === 'function') {
      const ctx = this.context
      this.listenedContext = ctx
      ctx.addEventListener('statechange', () => {
        if (this.context !== ctx) return
        const state = ctx.state as string
        const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
        if (this.enabled && !hidden && (state === 'suspended' || state === 'interrupted')) {
          void ctx.resume().catch(() => {})
        }
        for (const cb of this.contextStateCallbacks) cb(state)
      })
    }

    if (!this.masterGain) this.buildBuses(this.context)
    const state = this.context.state as string
    if (state === 'suspended' || state === 'interrupted') {
      void this.context.resume().catch(() => {})
    }
  }

  private buildBuses(context: AudioContext): void {
    const master = context.createGain()
    master.gain.value = this.masterGainValue()
    master.connect(context.destination)

    const sfx = context.createGain()
    const ambience = context.createGain()
    const music = context.createGain()
    const duck = context.createGain()

    sfx.gain.value = this.sfxEnabled ? this.busLevels.sfx : 0
    ambience.gain.value = this.busLevels.ambience
    music.gain.value = this.musicEnabled ? this.busLevels.music : 0
    this.currentDuckTarget = this.computeDuckTarget()
    duck.gain.value = this.currentDuckTarget

    sfx.connect(master)
    ambience.connect(master)

    if (typeof context.createBiquadFilter === 'function') {
      const themeFilter = context.createBiquadFilter()
      themeFilter.type = 'highshelf'
      themeFilter.frequency.value = 7500
      themeFilter.gain.value = this.themeShelfGain()

      const spaceFilter = context.createBiquadFilter()
      spaceFilter.type = 'lowshelf'
      spaceFilter.frequency.value = 220
      spaceFilter.gain.value = this.acousticSpace === 'pointcloud' ? -3.5 : 0

      music.connect(themeFilter)
      themeFilter.connect(spaceFilter)
      spaceFilter.connect(duck)
      this.themeFilter = themeFilter
      this.spaceFilter = spaceFilter
    } else {
      music.connect(duck)
    }

    duck.connect(master)

    this.masterGain = master
    this.sfxBus = sfx
    this.musicBus = music
    this.ambienceBus = ambience
    this.duckGain = duck
    this.musicAnalyser = null
  }

  private themeShelfGain(): number {
    return (this.acousticTheme === 'dark' ? -1.2 : 0) + (this.lightPreset ? LIGHT_SHELF[this.lightPreset] : 0)
  }

  private masterGainValue(): number {
    return this.enabled ? VOLUME_TIER_GAIN[this.volumeTier] : 0
  }

  private rampParam(param: AudioParam, target: number, duration: number): void {
    if (!this.context) return
    const now = this.context.currentTime
    param.cancelScheduledValues(now)
    param.setValueAtTime(param.value, now)
    param.linearRampToValueAtTime(target, now + duration)
  }

  private rampMaster(duration = 0.25): void {
    if (this.masterGain) this.rampParam(this.masterGain.gain, this.masterGainValue(), duration)
  }

  private ensureAmbienceDuckGain(): GainNode | null {
    if (!this.context || !this.ambienceBus) return null
    if (!this.ambienceDuckGain) {
      const g = this.context.createGain()
      g.gain.value = this.narrationDuckActive ? 0.55 : 1
      g.connect(this.ambienceBus)
      this.ambienceDuckGain = g
    }
    return this.ambienceDuckGain
  }

  private async loadSound(name: string): Promise<AudioBuffer> {
    if (this.sounds.has(name)) return this.sounds.get(name)!
    if (this.loadingPromises.has(name)) return this.loadingPromises.get(name)!

    this.ensureContext()
    const ctx = this.context!
    const promise = this.getExt()
      .then(async (ext) => (await ext.loadFoleySample(ctx, name)) ?? ext.synthesizeSound(ctx.sampleRate, name))
      .then((buf) => {
        this.sounds.set(name, buf)
        this.loadingPromises.delete(name)
        return buf
      })
      .catch((err) => {
        this.loadingPromises.delete(name)
        throw err
      })

    this.loadingPromises.set(name, promise)
    return promise
  }

  // -------------------------------------------------------------------
  // Bus access
  // -------------------------------------------------------------------

  getContext(): AudioContext | null { return this.context }

  ensureMusicBus(): GainNode | null {
    if (!this.enabled || !this.musicEnabled) return null
    try { this.ensureContext() } catch { return null }
    return this.musicBus
  }

  /** Dedicated non-ducked narration bus routed straight to masterGain. */
  ensureVoiceBus(): GainNode | null {
    try { this.ensureContext() } catch { return null }
    if (!this.context || !this.masterGain) return null
    if (!this.voiceBus) {
      const v = this.context.createGain()
      v.gain.value = 1
      v.connect(this.masterGain)
      this.voiceBus = v
    }
    return this.voiceBus
  }

  /** Gets the latest narration snapshot without creating a subscription. */
  getNarrationSnapshot(): NarrationSnapshot { return this.latestNarration }

  isMusicEnabled(): boolean { return this.enabled && this.musicEnabled }
  isSfxEnabled(): boolean { return this.enabled && this.sfxEnabled }
  isRoomToneToggleOn(): boolean { return this.roomToneEnabled }

  onContextStateChange(listener: (state: string) => void): () => void {
    this.contextStateCallbacks.add(listener)
    return () => { this.contextStateCallbacks.delete(listener) }
  }

  acquireMusicAnalyser(): AnalyserNode | null {
    this.analyserConsumers += 1
    if (!this.context || !this.duckGain || typeof this.context.createAnalyser !== 'function') return null
    if (!this.musicAnalyser) {
      const analyser = this.context.createAnalyser()
      analyser.fftSize = 2048
      analyser.minDecibels = -90
      analyser.maxDecibels = -18
      analyser.smoothingTimeConstant = 0.82
      this.duckGain.connect(analyser)
      this.musicAnalyser = analyser
    }
    return this.musicAnalyser
  }

  releaseMusicAnalyser(): void {
    this.analyserConsumers = Math.max(0, this.analyserConsumers - 1)
  }

  getAnalyserConsumerCount(): number { return this.analyserConsumers }

  setThemeAcoustic(theme: 'light' | 'dark'): void {
    this.acousticTheme = theme
    if (this.themeFilter) this.rampParam(this.themeFilter.gain, this.themeShelfGain(), 0.8)
  }

  setSpaceAcoustic(mode: 'default' | 'pointcloud'): void {
    this.acousticSpace = mode
    if (this.spaceFilter) this.rampParam(this.spaceFilter.gain, mode === 'pointcloud' ? -3.5 : 0, 0.6)
  }

  setLightPresetAcoustic(preset: CuratorialLightPreset): void {
    this.lightPreset = preset
    if (this.themeFilter) this.rampParam(this.themeFilter.gain, this.themeShelfGain(), 0.6)
  }

  setReverbRoom(room: ReverbRoomId): void {
    this.reverbRoom = room
    this.extMod?.setSpaceRoom(this.host, room)
  }

  getReverbRoom(): ReverbRoomId { return this.reverbRoom }

  setSpatialListener(params: SpatialListenerParams | null): void {
    const seq = ++this.spatialListenerSeq
    this.extMod?.setSpaceListener(this.host, params)
    if (params && !this.extMod && this.context) {
      void this.getExt().then((m) => {
        if (seq === this.spatialListenerSeq) m.setSpaceListener(this.host, params)
      }).catch(() => {})
    }
  }

  setFocusDuck(sourceId: string, active: boolean, depth = 0.72): void {
    if (active) this.focusDuckSources.set(sourceId, Math.max(0.1, Math.min(1, depth)))
    else this.focusDuckSources.delete(sourceId)
    this.recomputeDuckGain(0.35, 1.6)
  }

  setNarrationDuck(active: boolean): void {
    this.narrationDuckActive = active
    this.recomputeDuckGain(active ? 0.22 : DUCK_ATTACK, active ? 1.4 : DUCK_RELEASE)
    if (this.ambienceDuckGain) this.rampParam(this.ambienceDuckGain.gain, active ? 0.55 : 1, active ? 0.22 : 1.4)
  }

  // -------------------------------------------------------------------
  // Playback
  // -------------------------------------------------------------------

  async preloadEssentials(): Promise<void> {
    if (!this.isSfxEnabled()) return
    await Promise.all(['click', 'hover', 'toggle'].map(name => this.loadSound(name).catch(() => {})))
  }

  private playBuffer(
    buffer: AudioBuffer,
    volume: number,
    rate: number,
    pan: number | null,
    target: AudioNode,
  ): void {
    const ctx = this.context!
    const source = ctx.createBufferSource()
    const gainNode = ctx.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    gainNode.gain.value = volume
    if (pan !== null) {
      const panNode = ctx.createStereoPanner()
      panNode.pan.value = Math.max(-1, Math.min(1, pan))
      source.connect(gainNode).connect(panNode).connect(target)
    } else {
      source.connect(gainNode).connect(target)
    }
    source.start(0)
  }

  private sfxTarget(): AudioNode {
    return this.extMod?.getAttachedSpaceInput() ?? this.sfxBus ?? this.context!.destination
  }

  async playInteraction(soundName: InteractionSound, options: PlayOptions = {}): Promise<void> {
    if (!this.isSfxEnabled()) return
    const epoch = this.sfxEpoch
    try {
      const buffer = await this.loadSound(soundName)
      if (epoch !== this.sfxEpoch || !this.isSfxEnabled() || this.context?.state !== 'running') return
      this.playBuffer(
        buffer,
        (options.volume ?? 0.3) * (0.92 + Math.random() * 0.16),
        (options.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.03),
        options.pan ?? (Math.random() - 0.5) * 0.14,
        this.sfxTarget(),
      )
    } catch (error) {
      console.warn(`Failed to play interaction sound "${soundName}":`, error)
    }
  }

  async playSpatialCue(
    soundName: InteractionSound,
    options: { volume?: number; panOffset?: number; rate?: number; wetSend?: number } = {},
  ): Promise<void> {
    if (!this.isSfxEnabled()) return
    const epoch = this.sfxEpoch
    try {
      const buffer = await this.loadSound(soundName)
      const ext = await this.getExt()
      const space = await ext.ensureSpaceBus(this.host)
      if (epoch !== this.sfxEpoch || !this.isSfxEnabled() || this.context?.state !== 'running') return
      this.playBuffer(
        buffer,
        (options.volume ?? 0.28) * (0.94 + Math.random() * 0.12),
        (options.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.025),
        space ? space.resolveCuePan(options.panOffset ?? 0) : (options.panOffset ?? 0),
        space?.getInput() ?? this.sfxBus ?? this.context.destination,
      )
    } catch (error) {
      console.warn(`Failed to play spatial cue "${soundName}":`, error)
    }
  }

  async playTransition(soundName: TransitionSound, options: PlayOptions = {}): Promise<void> {
    if (!this.isSfxEnabled()) return
    const epoch = this.sfxEpoch
    try {
      const buffer = await this.loadSound(soundName)
      if (epoch !== this.sfxEpoch || !this.isSfxEnabled() || this.context?.state !== 'running') return
      this.playBuffer(
        buffer,
        (options.volume ?? 0.25) * (0.94 + Math.random() * 0.12),
        (options.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.02),
        null,
        this.sfxTarget(),
      )
    } catch (error) {
      console.warn(`Failed to play transition sound "${soundName}":`, error)
    }
  }

  async playNarrative(soundName: NarrativeSound, options: PlayOptions = {}): Promise<void> {
    if (!this.isSfxEnabled()) return
    const epoch = this.sfxEpoch
    try {
      const buffer = await this.loadSound(soundName)
      if (epoch !== this.sfxEpoch || !this.isSfxEnabled() || this.context?.state !== 'running') return
      this.duckMusic()
      this.playBuffer(
        buffer,
        (options.volume ?? 0.3) * (this.narrationDuckActive ? 0.65 : 1) * (0.94 + Math.random() * 0.12),
        (options.rate ?? 1) * (1 + (Math.random() - 0.5) * 0.02),
        options.pan ?? 0,
        this.sfxTarget(),
      )
    } catch (error) {
      console.warn(`Failed to play narrative sound "${soundName}":`, error)
    }
  }

  private computeDuckTarget(): number {
    let target = Math.min(this.narrationDuckActive ? 0.24 : 1, this.narrativeDuckFactor)
    for (const depth of this.focusDuckSources.values()) target = Math.min(target, depth)
    return Math.max(0, Math.min(1, target))
  }

  private recomputeDuckGain(attackSeconds = DUCK_ATTACK, releaseSeconds = DUCK_RELEASE): void {
    const target = this.computeDuckTarget()
    const duration = target < this.currentDuckTarget ? attackSeconds : releaseSeconds
    this.currentDuckTarget = target
    if (this.duckGain) this.rampParam(this.duckGain.gain, target, duration)
  }

  private duckMusic(): void {
    if (!this.duckGain || !this.context) return
    this.narrativeDuckFactor = DUCK_DEPTH
    this.recomputeDuckGain(DUCK_ATTACK, DUCK_RELEASE)
    if (this.duckReleaseTimer) clearTimeout(this.duckReleaseTimer)
    this.duckReleaseTimer = setTimeout(() => {
      this.narrativeDuckFactor = 1
      this.recomputeDuckGain(DUCK_ATTACK, DUCK_RELEASE)
      this.duckReleaseTimer = null
    }, 900)
  }

  // -------------------------------------------------------------------
  // Ambience & Room Tone
  // -------------------------------------------------------------------

  async switchAmbience(sceneName: AmbienceScene): Promise<void> {
    const request = ++this.ambienceRequest
    if (!this.enabled) return
    if (this.currentAmbienceScene === sceneName && this.currentAmbience) return
    this.ensureContext()
    const context = this.context!
    try {
      const buffer = await this.loadSound(`ambience-${sceneName}`)
      if (request !== this.ambienceRequest || !this.enabled || context.state !== 'running') return
      if (this.currentAmbience && this.currentAmbienceGain) {
        const oldGain = this.currentAmbienceGain
        const oldSource = this.currentAmbience
        oldGain.gain.setValueAtTime(oldGain.gain.value, context.currentTime)
        oldGain.gain.linearRampToValueAtTime(0, context.currentTime + 1)
        setTimeout(() => { try { oldSource.stop() } catch { /* Already stopped. */ } }, 1000)
      }
      const source = context.createBufferSource()
      const gainNode = context.createGain()
      source.buffer = buffer
      source.loop = true
      gainNode.gain.setValueAtTime(0, context.currentTime)
      gainNode.gain.linearRampToValueAtTime(0.15, context.currentTime + 1.5)
      source.connect(gainNode).connect(this.ambienceBus ?? context.destination)
      source.start(0)
      this.currentAmbience = source
      this.currentAmbienceGain = gainNode
      this.currentAmbienceScene = sceneName
    } catch (error) {
      console.warn(`Failed to switch ambience to "${sceneName}":`, error)
    }
  }

  getAmbienceScene(): AmbienceScene | null { return this.currentAmbienceScene }

  stopAmbience(): void {
    ++this.ambienceRequest
    if (this.currentAmbience && this.currentAmbienceGain && this.context) {
      this.currentAmbienceGain.gain.setValueAtTime(this.currentAmbienceGain.gain.value, this.context.currentTime)
      this.currentAmbienceGain.gain.linearRampToValueAtTime(0, this.context.currentTime + 1)
      const source = this.currentAmbience
      this.currentAmbience = null
      this.currentAmbienceGain = null
      this.currentAmbienceScene = null
      setTimeout(() => { try { source.stop() } catch { /* Already stopped. */ } }, 1000)
    }
  }

  async switchRoomTone(tone: RoomToneId | null): Promise<void> {
    this.currentRoomTone = tone
    if (!this.enabled || !this.roomToneEnabled || tone === null) {
      this.extMod?.stopRoomToneExt(this.host)
      return
    }
    try { await (await this.getExt()).switchRoomToneExt(this.host, tone) } catch { /* Non-fatal. */ }
  }

  pauseRoomTone(): void { this.extMod?.stopRoomToneExt(this.host, true) }

  setRoomToneEnabled(value: boolean): void {
    this.roomToneEnabled = value
    this.saveFlag(STORAGE_KEYS.roomTone, String(value))
    if (!value) this.extMod?.stopRoomToneExt(this.host)
    else if (this.enabled && this.currentRoomTone) void this.switchRoomTone(this.currentRoomTone)
  }

  async adaptivePlay(soundName: InteractionSound): Promise<void> {
    const now = Date.now()
    const elapsed = now - (this.lastPlayTime.get(soundName) ?? 0)
    await this.playInteraction(soundName, { volume: elapsed < 100 ? 0.1 : elapsed < 300 ? 0.2 : 0.3 })
    this.lastPlayTime.set(soundName, now)
  }

  // -------------------------------------------------------------------
  // Lazy extension bridges
  // -------------------------------------------------------------------

  subscribeLowBandEnergy(listener: (sample: AudioEnergySample) => void): () => void {
    let disposed = false
    let unsub: (() => void) | null = null
    void this.getExt()
      .then((m) => m.subscribeEnergyExt(this.host, listener))
      .then((fn) => { if (disposed) fn(); else unsub = fn })
      .catch(() => {})
    return () => { disposed = true; unsub?.() }
  }

  subscribeNarration(listener: (snapshot: NarrationSnapshot) => void): () => void {
    this.narrationSubs.add(listener)
    listener(this.latestNarration)
    return () => { this.narrationSubs.delete(listener) }
  }

  async playNarration(clipId: NarrationClipId, locale: NarrationLocale = 'zh-CN'): Promise<void> {
    try { await (await this.getExt()).playNarrationExt(this.host, clipId, locale) } catch { /* Non-fatal. */ }
  }

  pauseNarration(): void { this.extMod?.pauseNarrationExt() }
  resumeNarration(): void { this.extMod?.resumeNarrationExt() }
  stopNarration(): void { this.extMod?.stopNarrationExt() }
  seekNarration(ms: number): void { this.extMod?.seekNarrationExt(ms) }

  async triggerOpeningCeremony(source: OpeningCeremonySource): Promise<boolean> {
    try { return await (await this.getExt()).triggerOpeningCeremonyExt(this.host, source) } catch { return false }
  }

  // -------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------

  toggle(): boolean {
    if (this.enabled) this.disable()
    else this.enable()
    return this.enabled
  }

  isEnabled(): boolean { return this.enabled }

  enable(): void {
    this.enabled = true
    this.saveFlag(STORAGE_KEYS.master, 'true')
    try { this.ensureContext() } catch {
      this.enabled = false
      this.saveFlag(STORAGE_KEYS.master, 'false')
      return
    }
    this.rampMaster()
    this.extMod?.notifyEnergyExt()
    if (this.roomToneEnabled && this.currentRoomTone) void this.switchRoomTone(this.currentRoomTone)
  }

  disable(): void {
    ++this.sfxEpoch
    this.enabled = false
    this.saveFlag(STORAGE_KEYS.master, 'false')
    this.rampMaster(0.4)
    this.stopAmbience()
    this.extMod?.stopRoomToneExt(this.host)
    this.extMod?.pauseNarrationExt()
    this.extMod?.notifyEnergyExt()
  }

  setSfxEnabled(value: boolean): void {
    if (!value) ++this.sfxEpoch
    this.sfxEnabled = value
    this.saveFlag(STORAGE_KEYS.sfx, String(value))
    if (this.sfxBus) this.rampParam(this.sfxBus.gain, value ? this.busLevels.sfx : 0, 0.25)
  }

  setMusicEnabled(value: boolean): void {
    this.musicEnabled = value
    this.saveFlag(STORAGE_KEYS.music, String(value))
    if (this.musicBus) this.rampParam(this.musicBus.gain, value ? this.busLevels.music : 0, 0.25)
    this.extMod?.notifyEnergyExt()
  }

  isSfxToggleOn(): boolean { return this.sfxEnabled }
  isMusicToggleOn(): boolean { return this.musicEnabled }

  setVolumeTier(tier: VolumeTier): void {
    this.volumeTier = tier
    this.saveFlag(STORAGE_KEYS.tier, tier)
    this.rampMaster()
    this.extMod?.notifyEnergyExt()
  }

  getVolumeTier(): VolumeTier { return this.volumeTier }
}

export const audioSystem = new MuseumAudioSystem()

let preloaded = false
const preloadOnInteraction = () => {
  if (!preloaded) {
    preloaded = true
    void audioSystem.preloadEssentials()
    document.removeEventListener('click', preloadOnInteraction)
    document.removeEventListener('keydown', preloadOnInteraction)
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', preloadOnInteraction, { once: true })
  document.addEventListener('keydown', preloadOnInteraction, { once: true })
}
