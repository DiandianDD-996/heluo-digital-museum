import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import RakingLightViewer from './RakingLightViewer.vue'

describe('RakingLightViewer optical stage', () => {
  it('gracefully falls back when WebGL is unavailable, supports loupe and ink-rubbing mode, and emits user-interact', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    })

    const wrapper = mount(RakingLightViewer, {
      props: {
        imageUrl: '/media/editorial/explore-river-map-stone-user-v2.webp',
        alt: '河洛图纹石板 · 斜射光刻痕检视',
      },
    })
    await flushPromises()

    expect(wrapper.emitted('state-change')?.at(-1)).toEqual(['ready'])
    expect(wrapper.find('[data-testid="raking-light-viewer"]').exists()).toBe(true)
    expect(wrapper.get('.raking-telemetry').text()).toContain('034°')
    expect(wrapper.get('.raking-telemetry').text()).toContain('14°')

    // Toggle 2.4x optical loupe
    await wrapper.get('[data-testid="raking-loupe-toggle"]').trigger('click')
    expect(wrapper.emitted('user-interact')).toBeTruthy()
    expect(wrapper.get('[data-testid="raking-loupe-toggle"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.classes()).toContain('is-loupe')

    // Programmatic controller methods (ink-rubbing relief + light angle preset)
    const vm = wrapper.vm as unknown as {
      setMode: (mode: 'solid' | 'points') => void
      setView: (view: 'front' | 'left' | 'right' | 'back' | 'top') => void
      rotate: () => void
    }
    vm.setMode('points')
    await flushPromises()
    expect(wrapper.classes()).toContain('is-rubbing')
    expect(wrapper.emitted('mode-change')?.at(-1)).toEqual(['points'])

    vm.setView('top')
    await flushPromises()
    expect(wrapper.get('.raking-telemetry').text()).toContain('090°')
    expect(wrapper.get('.raking-telemetry').text()).toContain('62°')

    wrapper.unmount()
  })

  it('emits optical-feedback events, supports curatorial light presets, and exposes baked/sobel fallback state', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    })

    const wrapper = mount(RakingLightViewer, {
      props: {
        imageUrl: '/media/editorial/explore-river-map-stone-user-v2.webp',
        normalMapUrl: '/media/exhibits/stone/river-map-stone-normal.webp',
        reliefAoMapUrl: '/media/exhibits/stone/river-map-stone-relief-ao.webp',
        alt: '河洛图纹石板',
        lightPreset: 'raking',
      },
    })
    await flushPromises()

    expect(wrapper.attributes('data-relief-source')).toBe('sobel')
    expect(wrapper.attributes('data-light-preset')).toBe('raking')

    await wrapper.get('[data-testid="raking-loupe-toggle"]').trigger('click')
    expect(wrapper.emitted('optical-feedback')?.at(-1)).toEqual([{ kind: 'loupe-toggle', open: true }])

    const vm = wrapper.vm as unknown as {
      setMode: (mode: 'solid' | 'points') => void
      setLightPreset: (preset: 'daylight' | 'spotlight' | 'raking') => void
    }
    vm.setMode('points')
    await flushPromises()
    expect(wrapper.emitted('optical-feedback')?.at(-1)).toEqual([{ kind: 'rubbing-toggle', rubbing: true }])

    vm.setLightPreset('daylight')
    await flushPromises()
    expect(wrapper.attributes('data-light-preset')).toBe('daylight')
    expect(wrapper.get('.raking-telemetry').text()).toContain('052°')
    expect(wrapper.get('.raking-telemetry').text()).toContain('56°')

    vm.setLightPreset('spotlight')
    await flushPromises()
    expect(wrapper.attributes('data-light-preset')).toBe('spotlight')
    expect(wrapper.get('.raking-telemetry').text()).toContain('28°')

    wrapper.unmount()
  })

  it('loads baked normal and relief-ao maps into TEXTURE1/TEXTURE2 when WebGL is active and releases them on unmount', async () => {
    const deleteTexture = vi.fn()
    const texImage2D = vi.fn()
    const activeTexture = vi.fn()
    const uniform1f = vi.fn()
    const uniformLocations = new Map<string, object>()
    let texSeq = 0
    const mockGl = {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      COMPILE_STATUS: 3,
      LINK_STATUS: 4,
      ARRAY_BUFFER: 5,
      STATIC_DRAW: 6,
      FLOAT: 7,
      TEXTURE_2D: 8,
      TEXTURE0: 100,
      TEXTURE1: 101,
      TEXTURE2: 102,
      TEXTURE_WRAP_S: 9,
      TEXTURE_WRAP_T: 10,
      TEXTURE_MIN_FILTER: 11,
      TEXTURE_MAG_FILTER: 12,
      CLAMP_TO_EDGE: 13,
      LINEAR: 14,
      RGBA: 15,
      UNSIGNED_BYTE: 16,
      TRIANGLES: 17,
      isContextLost: () => false,
      createShader: () => ({}),
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: () => true,
      deleteShader: vi.fn(),
      createProgram: () => ({}),
      attachShader: vi.fn(),
      linkProgram: vi.fn(),
      getProgramParameter: () => true,
      deleteProgram: vi.fn(),
      createBuffer: () => ({}),
      bindBuffer: vi.fn(),
      bufferData: vi.fn(),
      deleteBuffer: vi.fn(),
      getAttribLocation: () => 0,
      enableVertexAttribArray: vi.fn(),
      vertexAttribPointer: vi.fn(),
      getUniformLocation: (_prog: unknown, name: string) => {
        const loc = { name }
        uniformLocations.set(name, loc)
        return loc
      },
      createTexture: () => ({ id: ++texSeq }),
      bindTexture: vi.fn(),
      texParameteri: vi.fn(),
      texImage2D,
      deleteTexture,
      activeTexture,
      viewport: vi.fn(),
      useProgram: vi.fn(),
      uniform1i: vi.fn(),
      uniform1f,
      uniform2f: vi.fn(),
      uniform3f: vi.fn(),
      drawArrays: vi.fn(),
      getExtension: () => null,
    }
    const getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockGl as unknown as WebGLRenderingContext)
    const OriginalImage = window.Image
    class MockImage {
      crossOrigin = ''
      decoding = ''
      naturalWidth = 900
      naturalHeight = 347
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', MockImage)

    const wrapper = mount(RakingLightViewer, {
      props: {
        imageUrl: '/stone.webp',
        normalMapUrl: '/stone-normal.webp',
        reliefAoMapUrl: '/stone-relief-ao.webp',
        alt: '河洛图纹石板',
      },
    })
    await flushPromises()
    await flushPromises()

    expect(wrapper.attributes('data-relief-source')).toBe('baked')
    expect(activeTexture).toHaveBeenCalledWith(mockGl.TEXTURE1)
    expect(activeTexture).toHaveBeenCalledWith(mockGl.TEXTURE2)
    expect(uniform1f).toHaveBeenCalledWith(uniformLocations.get('uUseBakedMaps'), 1)

    wrapper.unmount()
    expect(deleteTexture).toHaveBeenCalledTimes(3)

    getContextSpy.mockRestore()
    vi.stubGlobal('Image', OriginalImage)
  })
})
