import { describe, expect, it, vi } from 'vitest'
import { AcousticSpaceBus } from './acousticSpaceBus'

function createParam(initial = 0) {
  return {
    value: initial,
    scheduled: [] as Array<{ at: number; value: number }>,
    setValueAtTime: vi.fn(function (this: { scheduled: Array<{ at: number; value: number }>; value: number }, value: number, at: number) {
      this.scheduled.push({ at, value })
      this.value = value
    }),
    linearRampToValueAtTime: vi.fn(function (this: { scheduled: Array<{ at: number; value: number }> }, value: number, at: number) {
      this.scheduled.push({ at, value })
    }),
    cancelScheduledValues: vi.fn(function (this: { scheduled: Array<{ at: number; value: number }> }) {
      this.scheduled = []
    }),
  }
}

function createRichContext() {
  const gains: Array<{ gain: ReturnType<typeof createParam>; connections: unknown[]; connect: (t: unknown) => unknown; disconnect: ReturnType<typeof vi.fn> }> = []
  const convolvers: Array<{ buffer: unknown; normalize: boolean; connections: unknown[]; connect: (t: unknown) => unknown; disconnect: ReturnType<typeof vi.fn> }> = []
  const filters: Array<{ type: string; frequency: ReturnType<typeof createParam>; Q: { value: number }; connections: unknown[]; connect: (t: unknown) => unknown; disconnect: ReturnType<typeof vi.fn> }> = []

  const context = {
    currentTime: 0,
    sampleRate: 44100,
    createGain() {
      const node = {
        gain: createParam(1),
        connections: [] as unknown[],
        connect(target: unknown) { node.connections.push(target); return target },
        disconnect: vi.fn(),
      }
      gains.push(node)
      return node
    },
    createBiquadFilter() {
      const filter = {
        type: 'lowpass',
        frequency: createParam(16000),
        Q: { value: 0.707 },
        connections: [] as unknown[],
        connect(target: unknown) { filter.connections.push(target); return target },
        disconnect: vi.fn(),
      }
      filters.push(filter)
      return filter
    },
    createConvolver() {
      const conv = {
        buffer: null as unknown,
        normalize: true,
        connections: [] as unknown[],
        connect(target: unknown) { conv.connections.push(target); return target },
        disconnect: vi.fn(),
      }
      convolvers.push(conv)
      return conv
    },
    decodeAudioData: vi.fn(async () => ({ duration: 1.2 }) as unknown as AudioBuffer),
  } as unknown as AudioContext

  const destination = { kind: 'sfx-bus' } as unknown as AudioNode
  return { context, destination, gains, convolvers, filters }
}

const flushAsync = async () => {
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
  await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

describe('AcousticSpaceBus', () => {
  it('degrades cleanly to dry pass-through when createConvolver is unavailable or constrained', () => {
    const basicContext = {
      currentTime: 0,
      createGain: () => ({ gain: createParam(1), connect: (t: unknown) => t, disconnect: vi.fn() }),
    } as unknown as AudioContext
    const bus = new AcousticSpaceBus()
    expect(bus.attach(basicContext, {} as AudioNode)).toBe(false)
    expect(bus.isConvolutionActive()).toBe(false)
    expect(bus.getInput()).not.toBeNull()
    bus.detach()

    const rich = createRichContext()
    const constrainedBus = new AcousticSpaceBus({ isConstrained: () => true })
    expect(constrainedBus.attach(rich.context, rich.destination)).toBe(false)
    expect(rich.convolvers).toHaveLength(0)
  })

  it('clamps spatial azimuth pan to [-0.35, 0.35] and maps distance to [16kHz, 5.5kHz]', () => {
    const { context, destination, filters } = createRichContext()
    const bus = new AcousticSpaceBus({ isConstrained: () => true })
    bus.attach(context, destination)

    bus.setSpatialListener({ azimuthRad: Math.PI / 2, distanceNorm: 0 })
    expect(bus.getSpatialPanOffset()).toBeCloseTo(0.35, 5)
    expect(bus.getSpatialFrequency()).toBeCloseTo(16000, 1)
    expect(bus.resolveCuePan(0.2)).toBeCloseTo(0.55, 5)

    bus.setSpatialListener({ azimuthRad: -Math.PI / 2, distanceNorm: 1 })
    expect(bus.getSpatialPanOffset()).toBeCloseTo(-0.35, 5)
    expect(bus.getSpatialFrequency()).toBeCloseTo(5500, 1)
    expect(filters[0]?.frequency.linearRampToValueAtTime).toHaveBeenLastCalledWith(5500, expect.any(Number))

    bus.setSpatialListener({ azimuthRad: 0, distanceNorm: 0.5 })
    expect(bus.getSpatialPanOffset()).toBeCloseTo(0, 5)
    expect(bus.getSpatialFrequency()).toBeCloseTo(10750, 1)

    bus.setSpatialListener(null)
    expect(bus.getSpatialPanOffset()).toBe(0)
    expect(bus.getSpatialFrequency()).toBe(16000)
  })

  it('crossfades dual A/B ConvolverNode slots when switching rooms and handles missing IR gracefully', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          rooms: [
            { id: 'corridor', url: '/media/audio/ir/corridor.m4a', wetGain: 0.16 },
            { id: 'bronze-darkroom', url: '/media/audio/ir/bronze-darkroom.m4a', wetGain: 0.22 },
          ],
        }), { status: 200 })
      }
      if (url.includes('corridor') || url.includes('bronze-darkroom')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
      }
      return new Response('missing', { status: 404 })
    }) as unknown as typeof fetch

    const { context, destination, convolvers, gains } = createRichContext()
    const bus = new AcousticSpaceBus({ fetchImpl, crossfadeSeconds: 0.9 })
    expect(bus.attach(context, destination)).toBe(true)
    expect(convolvers).toHaveLength(2)

    await flushAsync()
    // gains: [input, wetSend, slot0Gain, slot1Gain]
    expect(gains[3]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.16, 0.9)

    bus.setReverbRoom('bronze-darkroom')
    await flushAsync()
    expect(bus.getReverbRoom()).toBe('bronze-darkroom')
    expect(gains[3]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.9)
    expect(gains[2]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.22, 0.9)

    // Room absent from manifest gently fades wet gain to 0 (dry pass-through).
    bus.setReverbRoom('catalog-nearfield')
    await flushAsync()
    expect(gains[2]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.45)

    bus.setWetEnabled(false)
    expect(bus.isConvolutionActive()).toBe(false)
    expect(gains[1]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.25)

    bus.reset()
    expect(convolvers[0]?.disconnect).toHaveBeenCalled()
    expect(convolvers[1]?.disconnect).toHaveBeenCalled()
  })

  it('accepts Lane A production IR manifest format keyed by items[] and durationSeconds', async () => {
    const { context, destination, gains } = createRichContext()
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('manifest.json')) {
        return new Response(JSON.stringify({
          schemaVersion: 1,
          revision: 'ir-v1',
          items: [
            { id: 'corridor', url: '/media/audio/ir/corridor.m4a', durationSeconds: 1.35 },
            { id: 'bronze-darkroom', url: '/media/audio/ir/bronze-darkroom.m4a', durationSeconds: 1.85 },
          ],
        }), { status: 200 })
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }) as unknown as typeof fetch

    const bus = new AcousticSpaceBus({ fetchImpl, crossfadeSeconds: 0.9 })
    expect(bus.attach(context, destination)).toBe(true)
    await flushAsync()
    expect(gains[3]?.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.16, 0.9)
    bus.reset()
  })
})
