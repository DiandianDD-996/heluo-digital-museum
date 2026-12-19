import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoleyBank } from './foleyBank'

function createFakeBuffer(tag: string): AudioBuffer {
  return { tag, duration: 0.25, sampleRate: 44100 } as unknown as AudioBuffer
}

function createFakeContext(sampleRate = 44100) {
  return {
    sampleRate,
    decodeAudioData: vi.fn(async () => createFakeBuffer(`sr:${sampleRate}`)),
  } as unknown as AudioContext
}

describe('FoleyBank', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads manifest lazily, decodes once, and caches buffers per clip id', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          entries: [{ id: 'click', url: '/media/audio/foley/click.m4a', gain: 0.9 }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } })
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }) as unknown as typeof fetch

    const bank = new FoleyBank({ fetchImpl })
    const ctx = createFakeContext()

    expect(fetchImpl).not.toHaveBeenCalled()

    const [first, second] = await Promise.all([
      bank.loadBuffer(ctx, 'click'),
      bank.loadBuffer(ctx, 'click'),
    ])
    expect(first).not.toBeNull()
    expect(second).toBe(first)
    expect(bank.hasBuffer('click')).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1)

    const cached = await bank.loadBuffer(ctx, 'click')
    expect(cached).toBe(first)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns null gracefully when manifest is missing (404) without retrying repeatedly', async () => {
    const fetchImpl = vi.fn(async () => new Response('missing', { status: 404 })) as unknown as typeof fetch
    const bank = new FoleyBank({ fetchImpl })
    const ctx = createFakeContext()

    await expect(bank.loadBuffer(ctx, 'click')).resolves.toBeNull()
    await expect(bank.loadBuffer(ctx, 'hover')).resolves.toBeNull()
    expect(bank.isManifestUnavailable()).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('returns null for unknown ids, empty payloads, and decode failures', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          entries: [
            { id: 'empty', url: '/media/audio/foley/empty.m4a' },
            { id: 'corrupt', url: '/media/audio/foley/corrupt.m4a' },
          ],
        }), { status: 200 })
      }
      if (url.endsWith('empty.m4a')) return new Response(new Uint8Array(0), { status: 200 })
      return new Response(new Uint8Array([9, 8, 7]), { status: 200 })
    }) as unknown as typeof fetch

    const ctx = {
      sampleRate: 44100,
      decodeAudioData: vi.fn(async () => { throw new Error('decode error') }),
    } as unknown as AudioContext

    const bank = new FoleyBank({ fetchImpl })
    await expect(bank.loadBuffer(ctx, 'missing-id')).resolves.toBeNull()
    await expect(bank.loadBuffer(ctx, 'empty')).resolves.toBeNull()
    await expect(bank.loadBuffer(ctx, 'corrupt')).resolves.toBeNull()
    expect(bank.hasBuffer('corrupt')).toBe(false)
  })

  it('aborts hung requests after timeoutMs and clears cache on sample rate change', async () => {
    vi.useFakeTimers()
    try {
      const fetchHang = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })) as unknown as typeof fetch

      const bank = new FoleyBank({ fetchImpl: fetchHang, timeoutMs: 200 })
      const promise = bank.loadBuffer(createFakeContext(), 'click')
      vi.advanceTimersByTime(250)
      await expect(promise).resolves.toBeNull()
      expect(bank.isManifestUnavailable()).toBe(true)
    } finally {
      vi.useRealTimers()
    }

    const fetchOk = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          entries: [{ id: 'toggle', url: '/media/audio/foley/toggle.m4a' }],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
    }) as unknown as typeof fetch

    const bank = new FoleyBank({ fetchImpl: fetchOk })
    const buf44 = await bank.loadBuffer(createFakeContext(44100), 'toggle')
    const buf48 = await bank.loadBuffer(createFakeContext(48000), 'toggle')
    expect(buf44).not.toBeNull()
    expect(buf48).not.toBeNull()
    expect(buf48).not.toBe(buf44)
  })

  it('preloads a group safely and returns null when decodeAudioData is unavailable', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          entries: [
            { id: 'click', url: '/media/audio/foley/click.m4a' },
            { id: 'toggle', url: '/media/audio/foley/toggle.m4a' },
          ],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2]), { status: 200 })
    }) as unknown as typeof fetch

    const bank = new FoleyBank({ fetchImpl })
    await expect(bank.loadBuffer({ sampleRate: 44100 } as unknown as AudioContext, 'click')).resolves.toBeNull()
    await bank.preloadGroup(createFakeContext(), ['click', 'toggle'])
    expect(bank.hasBuffer('click')).toBe(true)
    expect(bank.hasBuffer('toggle')).toBe(true)
  })

  it('accepts Lane A production manifest format keyed by items[]', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          revision: 'foley-cc0-v1',
          items: [{ id: 'observation-chime', url: '/media/audio/foley/observation-chime.m4a', bytes: 5120 }],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 })
    }) as unknown as typeof fetch

    const bank = new FoleyBank({ fetchImpl })
    const buf = await bank.loadBuffer(createFakeContext(), 'observation-chime')
    expect(buf).not.toBeNull()
    expect(bank.hasBuffer('observation-chime')).toBe(true)
  })
})
