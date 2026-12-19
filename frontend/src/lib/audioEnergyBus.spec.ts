import { describe, expect, it, vi } from 'vitest'
import {
  AudioEnergyBus,
  computeLowBandBinRange,
  computeLowBandRms,
  mapLowBandEnergy,
  smoothLowBandEnvelope,
} from './audioEnergyBus'

describe('AudioEnergyBus', () => {
  it('computes 60–240 Hz bin range, RMS, exponential smoothing, and clamped envelope', () => {
    expect(computeLowBandBinRange(44100, 2048)).toEqual([2, 11])
    const bins = new Uint8Array(32)
    for (let i = 2; i <= 11; i++) bins[i] = 128
    const rms = computeLowBandRms(bins, 2, 11)
    expect(rms).toBeCloseTo(128 / 255, 4)

    const s1 = smoothLowBandEnvelope(0, 0.5, 0.1)
    expect(s1).toBeCloseTo(0.5 * (1 - Math.exp(-0.1 / 0.45)), 4)
    // dt is clamped at 0.25s to prevent abrupt jumps after tab wake-up.
    const sClamped = smoothLowBandEnvelope(0, 0.5, 0.45)
    expect(sClamped).toBeCloseTo(0.5 * (1 - Math.exp(-0.25 / 0.45)), 4)
    expect(mapLowBandEnergy(0.01)).toBe(0)
    expect(mapLowBandEnergy(0.8)).toBe(1)
  })

  it('runs zero RAF loops when muted, reduced-motion, hidden, non-full tier, or unsubscribed', () => {
    let nextId = 1
    const callbacks = new Map<number, FrameRequestCallback>()
    const requestFrame = vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    })
    const cancelFrame = vi.fn((id: number) => { callbacks.delete(id) })
    const releaseAnalyser = vi.fn()
    const acquireAnalyser = vi.fn(() => ({
      fftSize: 2048,
      frequencyBinCount: 1024,
      getByteFrequencyData: (arr: Uint8Array) => { arr.fill(180) },
    }) as unknown as AnalyserNode)

    let audible = false
    let reduced = false
    let hidden = false
    let full = true

    const bus = new AudioEnergyBus({
      requestFrame,
      cancelFrame,
      now: () => 0,
      isReducedMotion: () => reduced,
      isDocumentHidden: () => hidden,
      isFullPerformanceTier: () => full,
    })
    bus.bindSource({
      isAudible: () => audible,
      acquireAnalyser,
      releaseAnalyser,
      sampleRate: () => 44100,
    })

    const received: Array<{ lowBand: number; active: boolean }> = []
    const unsub = bus.subscribe((s) => received.push(s))
    expect(requestFrame).not.toHaveBeenCalled()
    expect(bus.isLoopRunning()).toBe(false)
    expect(received.at(-1)).toEqual({ lowBand: 0, active: false })

    // Become audible -> starts single RAF loop and samples smoothed energy
    audible = true
    bus.notifyStateChange()
    expect(requestFrame).toHaveBeenCalledTimes(1)
    expect(acquireAnalyser).toHaveBeenCalledTimes(1)
    const cb = callbacks.values().next().value!
    callbacks.clear()
    cb(450)
    expect(received.at(-1)?.active).toBe(true)
    expect(received.at(-1)!.lowBand).toBeGreaterThan(0)
    expect(received.at(-1)!.lowBand).toBeLessThanOrEqual(1)

    // Reduced motion immediately cancels RAF and resets to zero
    reduced = true
    bus.notifyStateChange()
    expect(cancelFrame).toHaveBeenCalled()
    expect(releaseAnalyser).toHaveBeenCalledTimes(1)
    expect(received.at(-1)).toEqual({ lowBand: 0, active: false })

    // Hidden tab and non-full tier also block loop startup
    reduced = false
    hidden = true
    bus.notifyStateChange()
    expect(bus.isLoopRunning()).toBe(false)

    hidden = false
    full = false
    bus.notifyStateChange()
    expect(bus.isLoopRunning()).toBe(false)

    // Unsubscribing the last listener releases resources
    full = true
    bus.notifyStateChange()
    expect(bus.isLoopRunning()).toBe(true)
    unsub()
    expect(bus.isLoopRunning()).toBe(false)
    expect(releaseAnalyser).toHaveBeenCalledTimes(2)
  })
})
