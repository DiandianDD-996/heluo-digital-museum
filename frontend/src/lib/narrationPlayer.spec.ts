import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { locateActiveCue, NarrationPlayer, type NarrationManifest } from './narrationPlayer'

function createSampleManifest(options: { url?: string } = {}): NarrationManifest {
  return {
    schemaVersion: 1,
    revision: 'test-1',
    voiceSourceDeclaration: 'test fixture',
    totalAudioBytes: 0,
    audioByteBudget: 3_200_000,
    tracks: [
      {
        id: 'ding-discovery',
        locale: 'zh-CN',
        targetKey: 'exhibit:heluo-bronze-ding-3d',
        title: '青铜鼎三足观察',
        url: options.url ?? '',
        mimeType: 'audio/mp4',
        bytes: 0,
        sha256: '',
        durationMs: 4000,
        integratedLufs: -16.5,
        truePeakDbtp: -2,
        editorialBoundaryNote: '仅描述可见数字模型视角',
        cues: [
          { startMs: 0, endMs: 2000, text: '侧面视角可见两足。', anchor: 'side' },
          { startMs: 2000, endMs: 4000, text: '转至背面可见第三足。', anchor: 'back' },
        ],
      },
    ],
  }
}

class FakeMediaElement extends EventTarget {
  src = ''
  preload = ''
  currentTime = 0
  duration = 4
  paused = true
  setAttribute = vi.fn()
  removeAttribute = vi.fn((name: string) => { if (name === 'src') this.src = '' })
  load = vi.fn()
  pause = vi.fn(() => { this.paused = true })
  play = vi.fn(() => {
    this.paused = false
    return Promise.resolve()
  })
}

describe('NarrationPlayer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('locates active subtitle cues by millisecond timestamp', () => {
    const cues = createSampleManifest().tracks[0]!.cues
    expect(locateActiveCue(cues, 0).index).toBe(0)
    expect(locateActiveCue(cues, 1999).index).toBe(0)
    expect(locateActiveCue(cues, 2000).index).toBe(1)
    expect(locateActiveCue(cues, 4000).cue).toBeNull()
  })

  it('runs caption-only progression without ducking when track url is empty', async () => {
    let clock = 1000
    const onDuckChange = vi.fn()
    const createMedia = vi.fn(() => new FakeMediaElement() as unknown as HTMLAudioElement)
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(createSampleManifest({ url: '' })), { status: 200 })) as unknown as typeof fetch

    const player = new NarrationPlayer({
      fetchImpl,
      createMedia,
      onDuckChange,
      now: () => clock,
      pollIntervalMs: 250,
    })

    await player.play('ding-discovery', 'zh-CN')
    expect(createMedia).not.toHaveBeenCalled()
    expect(onDuckChange).not.toHaveBeenCalledWith(true)
    expect(player.getSnapshot()).toMatchObject({
      state: 'caption-only',
      audioAvailable: false,
      activeCueIndex: 0,
      currentTimeMs: 0,
    })

    clock += 2100
    vi.advanceTimersByTime(250)
    expect(player.getSnapshot()).toMatchObject({
      state: 'caption-only',
      activeCueIndex: 1,
    })

    player.pause()
    expect(player.getSnapshot().state).toBe('paused')
    clock += 5000
    vi.advanceTimersByTime(500)
    expect(player.getSnapshot().currentTimeMs).toBe(2100)

    await player.resume()
    expect(player.getSnapshot().state).toBe('caption-only')
    clock += 2000
    vi.advanceTimersByTime(250)
    expect(player.getSnapshot().state).toBe('ended')
    expect(player.getSnapshot().activeCue).toBeNull()
  })

  it('routes audio into voiceBus, ducks music, syncs cues, pauses, seeks, and ends cleanly', async () => {
    const media = new FakeMediaElement()
    const sourceNode = { connect: vi.fn(), disconnect: vi.fn() }
    const voiceBus = { kind: 'voice-bus' } as unknown as GainNode
    const context = { createMediaElementSource: vi.fn(() => sourceNode) } as unknown as AudioContext
    const onDuckChange = vi.fn()
    const fetchImpl = vi.fn(async () => new Response(
      JSON.stringify(createSampleManifest({ url: '/media/audio/narration/ding-discovery-zh.m4a' })),
      { status: 200 },
    )) as unknown as typeof fetch

    const player = new NarrationPlayer({
      fetchImpl,
      createMedia: () => media as unknown as HTMLAudioElement,
      onDuckChange,
      onAcquireVoiceBus: () => ({ context, voiceBus }),
      pollIntervalMs: 250,
    })

    await player.play('ding-discovery', 'zh-CN')
    expect(context.createMediaElementSource).toHaveBeenCalledOnce()
    expect(sourceNode.connect).toHaveBeenCalledWith(voiceBus)
    expect(onDuckChange).toHaveBeenLastCalledWith(true)
    expect(player.getSnapshot()).toMatchObject({ state: 'playing', audioAvailable: true })

    media.currentTime = 2.4
    media.dispatchEvent(new Event('timeupdate'))
    expect(player.getSnapshot().activeCueIndex).toBe(1)

    player.seek(500)
    expect(media.currentTime).toBeCloseTo(0.5, 4)
    expect(player.getSnapshot().activeCueIndex).toBe(0)

    player.pause()
    expect(player.getSnapshot().state).toBe('paused')
    expect(onDuckChange).toHaveBeenLastCalledWith(false)

    await player.resume()
    expect(player.getSnapshot().state).toBe('playing')
    expect(onDuckChange).toHaveBeenLastCalledWith(true)

    media.dispatchEvent(new Event('ended'))
    expect(player.getSnapshot().state).toBe('ended')
    expect(onDuckChange).toHaveBeenLastCalledWith(false)
  })

  it('degrades smoothly to caption-only when play() rejects or media emits error', async () => {
    const media = new FakeMediaElement()
    media.play.mockRejectedValueOnce(new Error('offline'))
    const onDuckChange = vi.fn()
    const fetchImpl = vi.fn(async () => new Response(
      JSON.stringify(createSampleManifest({ url: '/media/audio/narration/ding-discovery-zh.m4a' })),
      { status: 200 },
    )) as unknown as typeof fetch

    const player = new NarrationPlayer({
      fetchImpl,
      createMedia: () => media as unknown as HTMLAudioElement,
      onDuckChange,
    })

    await player.play('ding-discovery', 'zh-CN')
    expect(player.getSnapshot()).toMatchObject({
      state: 'caption-only',
      audioAvailable: false,
      errorMessage: 'audio-playback-failed',
    })
    expect(onDuckChange).not.toHaveBeenCalledWith(true)

    // Mid-playback media error fallback
    await player.play('ding-discovery', 'zh-CN')
    expect(player.getSnapshot().state).toBe('playing')
    media.dispatchEvent(new Event('error'))
    expect(player.getSnapshot()).toMatchObject({
      state: 'caption-only',
      errorMessage: 'audio-load-failed',
    })
    expect(onDuckChange).toHaveBeenLastCalledWith(false)
  })

  it('reports error state when manifest is missing or clip is unknown', async () => {
    const fetch404 = vi.fn(async () => new Response('missing', { status: 404 })) as unknown as typeof fetch
    const player = new NarrationPlayer({ fetchImpl: fetch404 })
    await player.play('ding-discovery', 'zh-CN')
    expect(player.getSnapshot()).toMatchObject({ state: 'error', errorMessage: 'manifest-unavailable' })
  })
})
