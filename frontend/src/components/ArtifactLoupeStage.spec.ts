import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ArtifactLoupeStage from './ArtifactLoupeStage.vue'
import { MAX_ACTIVE_PARTICLES, MATERIAL_PARTICLE_PRESETS, ParticleSystem } from '../lib/particleSystem'

describe('ArtifactLoupeStage optics and feedback', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders 24-tick brass vernier optics and emits loupe-feedback across toggle, zoom, and lightbox lifecycle', async () => {
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
      matches: query.includes('hover: hover') && query.includes('pointer: fine'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })))

    const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', '') })
    const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open') })
    HTMLDialogElement.prototype.showModal = showModal
    HTMLDialogElement.prototype.close = close

    const wrapper = mount(ArtifactLoupeStage, {
      props: { src: '/artifact.webp', alt: '河洛青铜鼎' },
      attachTo: document.body,
    })

    const stage = wrapper.get('[data-testid="artifact-loupe-stage"]')
    Object.defineProperty(stage.element, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }),
    })

    const moveEvent = new MouseEvent('pointermove', { clientX: 200, clientY: 150 })
    Object.defineProperty(moveEvent, 'pointerType', { value: 'mouse' })
    stage.element.dispatchEvent(moveEvent)
    await flushPromises()

    const lens = wrapper.get('[data-testid="artifact-loupe-lens"]')
    expect(lens.findAll('.loupe-lens__vernier line')).toHaveLength(24)
    expect(lens.find('.loupe-lens__glass').exists()).toBe(true)
    expect(lens.find('.loupe-lens__bezel').exists()).toBe(true)

    await wrapper.get('.loupe-pill--desktop').trigger('click')
    expect(wrapper.emitted('loupe-feedback')?.at(-1)).toEqual([{ kind: 'toggle' }])
    expect(wrapper.find('[data-testid="artifact-loupe-lens"]').exists()).toBe(false)

    await wrapper.get('[data-testid="artifact-fullscreen-btn"]').trigger('click')
    expect(wrapper.emitted('loupe-feedback')?.at(-1)).toEqual([{ kind: 'lightbox-open', zoom: 1.8 }])

    const zoomButtons = document.body.querySelectorAll('.loupe-zoom-group button')
    expect(zoomButtons).toHaveLength(3)
    ;(zoomButtons[2] as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('loupe-feedback')?.at(-1)).toEqual([{ kind: 'zoom', zoom: 2.8 }])

    ;(document.body.querySelector('[data-testid="artifact-lightbox-close"]') as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('loupe-feedback')?.at(-1)).toEqual([{ kind: 'lightbox-close' }])

    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})

describe('particleSystem quiet museum cap', () => {
  it('caps active particles at <= 10 and keeps saturation restrained', () => {
    expect(MAX_ACTIVE_PARTICLES).toBeLessThanOrEqual(10)
    expect(MATERIAL_PARTICLE_PRESETS.bronze.saturation).toBeLessThanOrEqual(40)
    expect(MATERIAL_PARTICLE_PRESETS.jade.saturation).toBeLessThanOrEqual(30)
    expect(MATERIAL_PARTICLE_PRESETS.ink.saturation).toBeLessThanOrEqual(24)

    const canvas = document.createElement('canvas')
    const mockCtx = {
      scale: vi.fn(),
      clearRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
    }
    vi.spyOn(canvas, 'getContext').mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D)
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      width: 200, height: 200, top: 0, left: 0, right: 200, bottom: 200, x: 0, y: 0, toJSON: () => ({}),
    })
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    const sys = new ParticleSystem(canvas, { particleCount: 40 })
    sys.emit(25)
    expect((sys as unknown as { particles: unknown[] }).particles.length).toBeLessThanOrEqual(MAX_ACTIVE_PARTICLES)
    sys.destroy()
    vi.unstubAllGlobals()
  })
})
