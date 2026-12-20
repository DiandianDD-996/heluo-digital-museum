import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiGet = vi.hoisted(() => vi.fn())
vi.mock('../lib/api', () => ({ apiGet }))

import ExhibitsView from './ExhibitsView.vue'

describe('ExhibitsView CSS reveal & data states', () => {
  beforeEach(() => {
    apiGet.mockReset()
    document.documentElement.dataset.motionTier = 'full'
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete document.documentElement.dataset.motionTier
  })

  it('renders ready exhibit cards with declarative motion markers without static gsap dependency', async () => {
    apiGet.mockResolvedValue([
      { slug: 'first', title: 'First', summary: 'Summary', coverImageUrl: '/first.webp', artifactSlug: 'artifact-first', artifactTitle: 'Artifact first' },
      { slug: 'second', title: 'Second', summary: 'Summary', coverImageUrl: '/second.webp', artifactSlug: 'artifact-second', artifactTitle: 'Artifact second' },
    ])
    const wrapper = mount(ExhibitsView, {
      global: {
        directives: { pointerSurface: {} },
        stubs: { RouterLink: { template: '<a><slot /></a>' }, PointerDotField: true },
      },
    })

    await flushPromises()
    await nextTick()
    expect(wrapper.findAll('[data-motion="item"]')).toHaveLength(2)
    expect(wrapper.findAll('[data-motion="card-media"]')).toHaveLength(2)
    expect(wrapper.findAll('[data-motion="card-copy"]')).toHaveLength(2)
    expect(wrapper.find('.state-panel').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders empty state panel for empty responses', async () => {
    apiGet.mockResolvedValue([])
    const wrapper = mount(ExhibitsView, {
      global: {
        directives: { pointerSurface: {} },
        stubs: { RouterLink: { template: '<a><slot /></a>' }, PointerDotField: true },
      },
    })
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.state-panel').exists()).toBe(true)
    expect(wrapper.findAll('[data-motion="item"]')).toHaveLength(0)
    wrapper.unmount()
  })

  it('does not render the empty gallery alongside a load error', async () => {
    apiGet.mockRejectedValue(new Error('服务暂时不可用'))
    const wrapper = mount(ExhibitsView, {
      global: {
        directives: { pointerSurface: {} },
        stubs: { RouterLink: { template: '<a><slot /></a>' }, PointerDotField: true },
      },
    })
    await flushPromises()
    await nextTick()
    expect(wrapper.find('.inline-status--error').exists()).toBe(true)
    expect(wrapper.find('.exhibit-grid').exists()).toBe(false)
    expect(wrapper.find('.state-panel--action').exists()).toBe(false)
    expect(wrapper.find('.state-panel__action').exists()).toBe(true)
    wrapper.unmount()
  })
})
