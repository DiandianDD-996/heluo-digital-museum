import { describe, expect, it, vi } from 'vitest'
import { OpeningCeremonyController } from './openingCeremony'

describe('OpeningCeremonyController', () => {
  it('triggers only once per session and notifies subscribers', () => {
    const playOpening = vi.fn()
    const listener = vi.fn()
    const controller = new OpeningCeremonyController({
      playOpening,
      isAudioEnabled: () => true,
      isReducedMotion: () => false,
      now: () => 1234,
    })

    const unsub = controller.subscribe(listener)
    expect(controller.trigger('ruler')).toBe(true)
    expect(controller.trigger('control')).toBe(false)
    expect(controller.trigger('enter-3d')).toBe(false)

    expect(controller.hasTriggered()).toBe(true)
    expect(controller.getTriggeredSource()).toBe('ruler')
    expect(playOpening).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledOnce()
    expect(listener).toHaveBeenCalledWith({ source: 'ruler', timestampMs: 1234 })

    unsub()
    controller.reset()
    expect(controller.hasTriggered()).toBe(false)
    expect(controller.trigger('darkroom-invite')).toBe(true)
    expect(listener).toHaveBeenCalledOnce()
  })

  it('refuses to trigger when muted or reduced-motion is active', () => {
    let enabled = false
    let reduced = false
    const playOpening = vi.fn()
    const controller = new OpeningCeremonyController({
      playOpening,
      isAudioEnabled: () => enabled,
      isReducedMotion: () => reduced,
    })

    expect(controller.trigger('control')).toBe(false)
    expect(controller.hasTriggered()).toBe(false)

    enabled = true
    reduced = true
    expect(controller.trigger('enter-3d')).toBe(false)
    expect(controller.hasTriggered()).toBe(false)
    expect(playOpening).not.toHaveBeenCalled()

    reduced = false
    expect(controller.trigger('enter-3d')).toBe(true)
    expect(playOpening).toHaveBeenCalledOnce()
  })
})
