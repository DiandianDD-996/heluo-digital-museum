import type { AmbienceScene, ReverbRoomId, RoomToneId } from './audioSystem'

export type MusicScene = 'home' | 'collection' | 'exhibit' | 'story' | 'jade' | 'booking' | 'store' | 'account' | 'quiet'
export type MusicTrack = 'home' | 'reading' | 'bronze' | 'jade'

export interface MusicRecording {
  track: MusicTrack
  src: string
  gain: number
}

// These files already contain the approved R5 stereo-widened scene levels (.8 / .58 / .72 / .67).
// Compensate for the shared .62 music bus once, rather than also applying
// the retired synthesizer's instrument gain and making the recordings dim.
const SCENE_LEVEL = 1 / 0.62
const recording = (track: MusicTrack, level = 1): MusicRecording => ({
  track,
  src: `/media/audio/music-r5/${track}-r5.m4a`,
  gain: SCENE_LEVEL * level,
})

export const SCENE_BY_TRACK: Readonly<Record<MusicTrack, MusicScene>> = {
  home: 'home',
  reading: 'story',
  bronze: 'exhibit',
  jade: 'jade',
}

export const MUSIC_RECORDINGS: Readonly<Record<MusicScene, MusicRecording | null>> = {
  home: recording('home'),
  collection: recording('home', 0.82),
  store: recording('home', 0.72),
  story: recording('reading'),
  jade: recording('jade'),
  booking: recording('reading', 0.48),
  account: recording('reading', 0.64),
  exhibit: recording('bronze'),
  quiet: null,
}

export interface RouteSoundscape {
  /** Retained for legacy tests; always null under R4/R5 mixes. */
  ambience: AmbienceScene | null
  music: MusicScene
  /** Real-time shared IR room preset. */
  reverbRoom: ReverbRoomId
  /** Atonal gallery air bed; null for quiet auth/admin/404 routes. */
  roomTone: RoomToneId | null
}

const r = (music: MusicScene, reverbRoom: ReverbRoomId, roomTone: RoomToneId | null): RouteSoundscape => ({
  ambience: null,
  music,
  reverbRoom,
  roomTone,
})

const C = 'corridor' as const
const D = 'bronze-darkroom' as const
const N = 'catalog-nearfield' as const
const H = 'hall-air' as const
const A = 'darkroom-air' as const
const R = 'reading-air' as const

const SOUNDSCAPES: Record<string, RouteSoundscape> = {
  home: r('home', C, H),
  explore: r('collection', C, H),
  'artifact-detail': r('story', N, R),
  'article-detail': r('story', N, R),
  exhibits: r('exhibit', D, A),
  'exhibit-detail': r('story', D, A),
  appointment: r('booking', C, H),
  shop: r('store', C, H),
  login: r('quiet', N, null),
  'reset-password': r('quiet', N, null),
  profile: r('account', N, R),
  admin: r('quiet', N, null),
  'admin-operations': r('quiet', N, null),
  'not-found': r('quiet', N, null),
}

// Only these content assignments have been auditioned and approved for R4.
const CONTENT_SOUNDSCAPES: Record<string, RouteSoundscape> = {
  'artifact-detail:water-bird-bronze': r('story', N, R),
  'artifact-detail:river-map-jade-bi': r('jade', N, R),
  'artifact-detail:painted-pottery-water-jar': r('jade', N, R),
  'artifact-detail:river-map-pattern-stone': r('jade', N, R),
  'exhibit-detail:heluo-bronze-ding-3d': r('exhibit', D, A),
  'exhibit-detail:river-map-stone-raking': r('story', D, A),
}

export const FALLBACK_SOUNDSCAPE: RouteSoundscape = r('quiet', N, null)

export function soundscapeFor(routeName: unknown, slug?: unknown): RouteSoundscape {
  if (typeof routeName !== 'string') return FALLBACK_SOUNDSCAPE
  const content = typeof slug === 'string' ? CONTENT_SOUNDSCAPES[`${routeName}:${slug}`] : undefined
  return content ?? SOUNDSCAPES[routeName] ?? FALLBACK_SOUNDSCAPE
}

export const SOUNDSCAPE_ROUTE_NAMES = Object.keys(SOUNDSCAPES)
