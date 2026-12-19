import type { MusicTrack } from './audioScenes'
import { MUSIC_CATALOG } from './musicCatalog'

export interface MediaSessionNarrationInfo {
  title: string
  isPlaying: boolean
  isPaused: boolean
  durationMs: number
  currentTimeMs: number
  artwork?: string
}

export interface MediaSessionSyncOptions {
  track: MusicTrack | null
  isPlaying: boolean
  isPaused: boolean
  locale: string
  narration?: MediaSessionNarrationInfo | null
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onSeekTo?: (timeMs: number) => void
}

let handlersBound = false
let latestCallbacks: {
  onPlay: () => void
  onPause: () => void
  onStop: () => void
  onSeekTo?: (timeMs: number) => void
} = {
  onPlay: () => {},
  onPause: () => {},
  onStop: () => {},
}

function bindMediaSessionHandlers(session: MediaSession): void {
  if (handlersBound || typeof session.setActionHandler !== 'function') return
  handlersBound = true
  const register = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    try {
      session.setActionHandler(action, handler)
    } catch {
      // Unsupported MediaSessionAction on this browser.
    }
  }
  register('play', () => latestCallbacks.onPlay())
  register('pause', () => latestCallbacks.onPause())
  register('stop', () => latestCallbacks.onStop())
  register('seekto', (details) => {
    if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      latestCallbacks.onSeekTo?.(Math.max(0, details.seekTime * 1000))
    }
  })
}

export function syncMediaSession(options: MediaSessionSyncOptions): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !navigator.mediaSession) return
  const session = navigator.mediaSession
  latestCallbacks = {
    onPlay: options.onPlay,
    onPause: options.onPause,
    onStop: options.onStop,
    onSeekTo: options.onSeekTo,
  }
  bindMediaSessionHandlers(session)

  const isEn = options.locale === 'en-US'
  const narration = options.narration
  if (narration && (narration.isPlaying || narration.isPaused)) {
    if (typeof MediaMetadata === 'function') {
      session.metadata = new MediaMetadata({
        title: narration.title,
        artist: isEn ? 'Heluo Digital Museum' : '河洛数字博物馆',
        album: isEn ? 'Curatorial Audio Guide' : '策展语音导览',
        artwork: narration.artwork
          ? [{ src: narration.artwork, sizes: '640x640', type: 'image/webp' }]
          : [{ src: MUSIC_CATALOG.bronze.artwork, sizes: '640x640', type: 'image/webp' }],
      })
    }
    session.playbackState = narration.isPlaying ? 'playing' : 'paused'
    if (typeof session.setPositionState === 'function' && narration.durationMs > 0) {
      try {
        const duration = narration.durationMs / 1000
        const position = Math.max(0, Math.min(duration, narration.currentTimeMs / 1000))
        session.setPositionState({ duration, playbackRate: 1, position })
      } catch {
        // Ignore browsers rejecting position state updates for invalid bounds.
      }
    }
    return
  }

  if (!options.track || (!options.isPlaying && !options.isPaused)) {
    session.playbackState = 'none'
    session.metadata = null
    return
  }

  const meta = MUSIC_CATALOG[options.track]
  if (typeof MediaMetadata === 'function') {
    session.metadata = new MediaMetadata({
      title: isEn ? meta.titleEn : `《${meta.titleZh}》`,
      artist: isEn ? 'Heluo Digital Museum' : '河洛数字博物馆',
      album: isEn ? 'Museum Soundscape R4' : '展馆原声 R4',
      artwork: [
        { src: meta.artwork, sizes: '640x640', type: 'image/webp' },
      ],
    })
  }
  session.playbackState = options.isPlaying ? 'playing' : 'paused'
}

export function resetMediaSessionBindingForTests(): void {
  handlersBound = false
}
