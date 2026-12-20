import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomTonePlayer } from './roomTonePlayer'

function createFakeContext() {
  const sources: Array<{ buffer: unknown; loop: boolean; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: (t: unknown) => unknown; disconnect: ReturnType<typeof vi.fn> }> = []
  const gains: Array<{ gain: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; linearRampToValueAtTime: ReturnType<typeof vi.fn>; cancelScheduledValues: ReturnType<typeof vi.fn> }; connect: (t: unknown) => unknown; disconnect: ReturnType<typeof vi.fn> }> = []
  const context = {
    currentTime: 0,
    state: 'running',
    createBufferSource() {
      const source = {
        buffer: null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        connect: (t: unknown) => t,
        disconnect: vi.fn(),
      }
      sources.push(source)
      return source
    },
    createGain() {
      const gain = {
        gain: {
          value: 0,
          setValueAtTime: vi.fn((v: number) => { gain.gain.value = v }),
          linearRampToValueAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
        },
        connect: (t: unknown) => t,
        disconnect: vi.fn(),
      }
      gains.push(gain)
      return gain
    },
    decodeAudioData: vi.fn(async () => ({ duration: 18 }) as unknown as AudioBuffer),
  } as unknown as AudioContext
  return { context, sources, gains, destination: {} as AudioNode }
}

describe('RoomTonePlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('loads room tone lazily, loops seamlessly with crossfade, and stops cleanly', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          tones: [
            { id: 'hall-air', url: '/media/audio/ambience/hall-air.m4a', gain: 0.25 },
            { id: 'darkroom-air', url: '/media/audio/ambience/darkroom-air.m4a', gain: 0.3 },
          ],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
    }) as unknown as typeof fetch

    const player = new RoomTonePlayer({ fetchImpl, crossfadeSeconds: 1.4 })
    const { context, sources, gains, destination } = createFakeContext()

    await player.switchTone(context, destination, 'hall-air')
    expect(player.getActiveTone()).toBe('hall-air')
    expect(sources[0]?.loop).toBe(true)
    expect(sources[0]?.start).toHaveBeenCalledOnce()
    expect(gains[0]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.25, 1.4)

    // Same tone is a no-op.
    await player.switchTone(context, destination, 'hall-air')
    expect(sources).toHaveLength(1)

    // Switch fades out old and fades in new.
    await player.switchTone(context, destination, 'darkroom-air')
    expect(player.getActiveTone()).toBe('darkroom-air')
    expect(sources).toHaveLength(2)
    expect(gains[0]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.4)
    expect(gains[1]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.3, 1.4)
    vi.advanceTimersByTime(1500)
    expect(sources[0]?.stop).toHaveBeenCalledOnce()

    player.stop(context)
    expect(player.getActiveTone()).toBeNull()
    vi.advanceTimersByTime(1500)
    expect(sources[1]?.stop).toHaveBeenCalledOnce()
  })

  it('skips silently when manifest is absent or disallowed before decode completes', async () => {
    const fetch404 = vi.fn(async () => new Response('missing', { status: 404 })) as unknown as typeof fetch
    const player = new RoomTonePlayer({ fetchImpl: fetch404 })
    const { context, sources, destination } = createFakeContext()

    await expect(player.switchTone(context, destination, 'hall-air')).resolves.toBeUndefined()
    expect(player.getActiveTone()).toBeNull()
    expect(sources).toHaveLength(0)

    const fetchOk = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          tones: [{ id: 'reading-air', url: '/media/audio/ambience/reading-air.m4a' }],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([4, 5, 6]), { status: 200 })
    }) as unknown as typeof fetch

    const guarded = new RoomTonePlayer({ fetchImpl: fetchOk })
    await guarded.switchTone(context, destination, 'reading-air', () => false)
    expect(guarded.getActiveTone()).toBeNull()
    expect(sources).toHaveLength(0)
  })

  it('accepts Lane A production ambience manifest format keyed by tracks[]', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          revision: 'room-tone-v1',
          tracks: [
            { id: 'darkroom-air', url: '/media/audio/ambience/darkroom-air.m4a', durationSeconds: 18.0 },
          ],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([7, 8, 9]), { status: 200 })
    }) as unknown as typeof fetch

    const player = new RoomTonePlayer({ fetchImpl })
    const { context, sources, destination } = createFakeContext()
    await player.switchTone(context, destination, 'darkroom-air')
    expect(player.getActiveTone()).toBe('darkroom-air')
    expect(sources).toHaveLength(1)
    player.reset()
  })
})
