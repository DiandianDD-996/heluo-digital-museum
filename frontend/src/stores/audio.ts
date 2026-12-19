/**
 * Reactive view over the audio system's preferences and playback state.
 *
 * `audioSystem` is a plain singleton — the browser owns the AudioContext
 * and it has to outlive any component tree, so making it reactive itself
 * would mean fighting the lifecycle it is deliberately outside of. This
 * store is the translation layer instead: Vue reads and writes here, and
 * every setter forwards to the singleton, which remains the single source
 * of truth for persistence.
 */
import { computed, readonly, ref, watch } from 'vue'
import {
  audioSystem,
  IDLE_NARRATION,
  VOLUME_TIER_ORDER,
  type NarrationClipId,
  type NarrationLocale,
  type NarrationSnapshot,
  type OpeningCeremonySource,
  type VolumeTier,
} from '../lib/audioSystem'
import type { MusicTrack } from '../lib/audioScenes'
import { musicDirector } from '../lib/musicDirector'
import { useLocale } from './locale'

const enabled = ref(audioSystem.isEnabled())
const sfxEnabled = ref(audioSystem.isSfxToggleOn())
const musicEnabled = ref(audioSystem.isMusicToggleOn())
const roomToneEnabled = ref(audioSystem.isRoomToneToggleOn())
const volumeTier = ref<VolumeTier>(audioSystem.getVolumeTier())
const narrationState = ref<NarrationSnapshot>(IDLE_NARRATION)

audioSystem.subscribeNarration((snapshot) => {
  narrationState.value = snapshot
})

const initialDirector = musicDirector.getState()
const activeTrack = ref<MusicTrack | null>(initialDirector.activeTrack)
const isPausedByVisibility = ref(initialDirector.isPausedByVisibility)
const isMusicPlaying = ref(initialDirector.isPlaying)
const manualTrack = ref<MusicTrack | null>(initialDirector.manualTrack)

musicDirector.subscribe((state) => {
  activeTrack.value = state.activeTrack
  isPausedByVisibility.value = state.isPausedByVisibility
  isMusicPlaying.value = state.isPlaying
  manualTrack.value = state.manualTrack
})

function syncDirectorSnapshot() {
  const state = musicDirector.getState()
  activeTrack.value = state.activeTrack
  isPausedByVisibility.value = state.isPausedByVisibility
  isMusicPlaying.value = state.isPlaying
  manualTrack.value = state.manualTrack
}

/** Mirrors state after the singleton has been mutated, so a caller never
 *  has to remember which of the two is authoritative. */
function sync() {
  enabled.value = audioSystem.isEnabled()
  sfxEnabled.value = audioSystem.isSfxToggleOn()
  musicEnabled.value = audioSystem.isMusicToggleOn()
  roomToneEnabled.value = audioSystem.isRoomToneToggleOn()
  volumeTier.value = audioSystem.getVolumeTier()
  musicDirector.refresh()
  syncDirectorSnapshot()
}

let mediaSessionWired = false
let mediaSessionMod: typeof import('../lib/mediaSession') | null = null
let mediaSessionPromise: Promise<typeof import('../lib/mediaSession')> | null = null

function ensureMediaSessionSync() {
  if (mediaSessionWired) return
  mediaSessionWired = true
  const { locale } = useLocale()
  watch(
    [enabled, musicEnabled, volumeTier, activeTrack, isPausedByVisibility, isMusicPlaying, narrationState, locale],
    () => {
      const playing = enabled.value && musicEnabled.value && volumeTier.value !== 'silent' && isMusicPlaying.value
      const paused = enabled.value && musicEnabled.value && isPausedByVisibility.value
      const snap = narrationState.value
      const narrationActive = snap.state === 'playing' || snap.state === 'paused'
      if (!playing && !paused && !narrationActive && !mediaSessionMod) return
      const payload = {
        track: activeTrack.value,
        isPlaying: playing,
        isPaused: paused,
        locale: locale.value,
        narration: narrationActive
          ? {
            title: snap.title ?? snap.clipId ?? (locale.value === 'en-US' ? 'Curatorial Guide' : '策展语音导览'),
            isPlaying: snap.state === 'playing',
            isPaused: snap.state === 'paused',
            durationMs: snap.durationMs,
            currentTimeMs: snap.currentTimeMs,
          }
          : null,
        onPlay: () => {
          if (narrationActive && snap.state === 'paused') {
            audioSystem.resumeNarration()
            return
          }
          if (!audioSystem.isEnabled()) audioSystem.enable()
          if (!audioSystem.isMusicToggleOn()) audioSystem.setMusicEnabled(true)
          sync()
        },
        onPause: () => {
          if (narrationActive && snap.state === 'playing') {
            audioSystem.pauseNarration()
            return
          }
          audioSystem.setMusicEnabled(false)
          sync()
        },
        onStop: () => {
          if (narrationActive) {
            audioSystem.stopNarration()
          }
          audioSystem.disable()
          sync()
        },
        onSeekTo: (timeMs: number) => {
          if (narrationActive) audioSystem.seekNarration(timeMs)
        },
      }
      if (mediaSessionMod) {
        mediaSessionMod.syncMediaSession(payload)
        return
      }
      mediaSessionPromise ??= import('../lib/mediaSession')
      void mediaSessionPromise.then((mod) => {
        mediaSessionMod = mod
        mod.syncMediaSession(payload)
      }).catch(() => { mediaSessionPromise = null })
    },
    { immediate: true },
  )
}

export function useAudio() {
  ensureMediaSessionSync()

  const isEnabled = computed(() => enabled.value)
  const isSfxOn = computed(() => sfxEnabled.value)
  const isMusicOn = computed(() => musicEnabled.value)
  const isRoomToneOn = computed(() => roomToneEnabled.value)
  const narration = readonly(narrationState)
  const tier = computed(() => volumeTier.value)
  /** True when sound is on but nothing can currently be heard — the header
   *  uses this to show a "muted" state that is distinct from "off". */
  const isAudible = computed(() => enabled.value && volumeTier.value !== 'silent')
  const isMusicAudible = computed(
    () => enabled.value && musicEnabled.value && volumeTier.value !== 'silent' && isMusicPlaying.value,
  )
  const isPaused = computed(() => enabled.value && musicEnabled.value && isPausedByVisibility.value)
  const currentTrack = computed(() => activeTrack.value)

  function toggle() {
    audioSystem.toggle()
    sync()
  }

  function enable() {
    audioSystem.enable()
    sync()
  }

  function disable() {
    audioSystem.disable()
    sync()
  }

  function setSfxEnabled(value: boolean) {
    audioSystem.setSfxEnabled(value)
    sync()
  }

  function setMusicEnabled(value: boolean) {
    audioSystem.setMusicEnabled(value)
    sync()
  }

  function setRoomToneEnabled(value: boolean) {
    audioSystem.setRoomToneEnabled(value)
    sync()
  }

  function setVolumeTier(value: VolumeTier) {
    audioSystem.setVolumeTier(value)
    sync()
  }

  function setManualTrack(track: MusicTrack | null) {
    musicDirector.setManualTrack(track)
    syncDirectorSnapshot()
  }

  function resumePlayback() {
    musicDirector.refresh({ viaGesture: true })
    syncDirectorSnapshot()
  }

  function playNarration(clipId: NarrationClipId, locale: NarrationLocale = 'zh-CN') {
    return audioSystem.playNarration(clipId, locale)
  }

  function pauseNarration() {
    audioSystem.pauseNarration()
  }

  function resumeNarration() {
    audioSystem.resumeNarration()
  }

  function stopNarration() {
    audioSystem.stopNarration()
  }

  function seekNarration(ms: number) {
    audioSystem.seekNarration(ms)
  }

  function triggerOpeningCeremony(source: OpeningCeremonySource) {
    return audioSystem.triggerOpeningCeremony(source)
  }

  return {
    enabled,
    isEnabled,
    isAudible,
    isMusicAudible,
    isMusicPlaying,
    isPaused,
    currentTrack,
    manualTrack,
    sfxEnabled,
    isSfxOn,
    musicEnabled,
    isMusicOn,
    roomToneEnabled,
    isRoomToneOn,
    narration,
    volumeTier,
    tier,
    tierOrder: VOLUME_TIER_ORDER,
    toggle,
    enable,
    disable,
    setSfxEnabled,
    setMusicEnabled,
    setRoomToneEnabled,
    setVolumeTier,
    setManualTrack,
    resumePlayback,
    playNarration,
    pauseNarration,
    resumeNarration,
    stopNarration,
    seekNarration,
    triggerOpeningCeremony,
    sync,
  }
}
