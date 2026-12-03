import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  token: 'admin-token',
  user: { roles: ['ADMIN'] },
}))

vi.mock('../stores/auth', () => ({ useAuthStore: () => auth }))

import AdminMediaUploader from './AdminMediaUploader.vue'

describe('AdminMediaUploader', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects disguised or oversized svg files before network upload and applies uploaded URL on valid webp', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        code: 'OK',
        message: 'admin-media-upload',
        data: {
          url: '/uploads/2026/11/aabbccdd.webp',
          mediaKind: 'IMAGE',
          mimeType: 'image/webp',
          sizeBytes: 2048,
          originalFilename: 'ding-cover.webp',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )

    const wrapper = mount(AdminMediaUploader, {
      props: {
        modelValue: '',
        kind: 'IMAGE',
        label: '封面图片路径',
      },
    })

    const fileInput = wrapper.get('input[type="file"]')
    const svgFile = new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' })
    Object.defineProperty(fileInput.element, 'files', { value: [svgFile], configurable: true })
    await fileInput.trigger('change')
    await flushPromises()

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(wrapper.get('[role="alert"]').text()).toContain('SVG')

    const validWebp = new File([new Uint8Array(2048)], 'ding-cover.webp', { type: 'image/webp' })
    Object.defineProperty(fileInput.element, 'files', { value: [validWebp], configurable: true })
    await fileInput.trigger('change')
    await flushPromises()

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['/uploads/2026/11/aabbccdd.webp'])
    expect(wrapper.emitted('update:sizeBytes')?.[0]).toEqual([2048])
    await wrapper.setProps({ modelValue: '/uploads/2026/11/aabbccdd.webp' })
    expect(wrapper.get('[role="status"]').text()).toContain('ding-cover.webp')
    expect(wrapper.find('img.admin-media-uploader__thumb').attributes('src')).toBe('/uploads/2026/11/aabbccdd.webp')
  })
})
