import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import NarrationCaptionBar from './NarrationCaptionBar.vue'
import type { NarrationSnapshot } from '../../lib/audioSystem'

const narrationState = ref<NarrationSnapshot>({
  state: 'idle',
  clipId: null,
  locale: 'zh-CN',
  currentTimeMs: 0,
  durationMs: 0,
  activeCue: null,
  activeCueIndex: -1,
  audioAvailable: false,
  errorMessage: null,
  title: null,
})

const playNarration = vi.fn(async () => {
  narrationState.value = {
    state: 'playing',
    clipId: 'ding-discovery',
    locale: 'zh-CN',
    currentTimeMs: 6500,
    durationMs: 26000,
    activeCue: { startMs: 6200, endMs: 12400, text: '这一视角下，你能辨认出两只足，第三只藏在器身后。', anchor: 'side' },
    activeCueIndex: 1,
    audioAvailable: false,
    errorMessage: null,
    title: '侧视与背视：发现被遮挡的足',
  }
})
const pauseNarration = vi.fn(() => {
  narrationState.value = { ...narrationState.value, state: 'paused' }
})
const resumeNarration = vi.fn(() => {
  narrationState.value = { ...narrationState.value, state: 'playing' }
})
const stopNarration = vi.fn(() => {
  narrationState.value = {
    state: 'idle',
    clipId: null,
    locale: 'zh-CN',
    currentTimeMs: 0,
    durationMs: 0,
    activeCue: null,
    activeCueIndex: -1,
    audioAvailable: false,
    errorMessage: null,
    title: null,
  }
})
const seekNarration = vi.fn()

vi.mock('../../stores/audio', () => ({
  useAudio: () => ({
    narration: narrationState,
    playNarration,
    pauseNarration,
    resumeNarration,
    stopNarration,
    seekNarration,
  }),
}))

describe('NarrationCaptionBar', () => {
  it('plays, pauses, resumes, and closes synchronized caption narration cleanly', async () => {
    stopNarration()
    playNarration.mockClear()
    pauseNarration.mockClear()
    resumeNarration.mockClear()
    stopNarration.mockClear()

    const wrapper = mount(NarrationCaptionBar, {
      props: {
        clipId: 'ding-discovery',
        variant: 'floating',
        darkroom: true,
        open: true,
      },
    })

    expect(wrapper.get('[data-testid="narration-caption-bar"]').attributes('data-narration-state')).toBe('idle')
    await wrapper.get('[data-testid="narration-toggle-btn"]').trigger('click')
    expect(playNarration).toHaveBeenCalledWith('ding-discovery', 'zh-CN')
    expect(wrapper.get('[data-testid="narration-caption-text"]').text()).toContain('两只足')

    await wrapper.get('[data-testid="narration-toggle-btn"]').trigger('click')
    expect(pauseNarration).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-testid="narration-toggle-btn"]').trigger('click')
    expect(resumeNarration).toHaveBeenCalledTimes(1)

    await wrapper.get('[data-testid="narration-close-btn"]').trigger('click')
    expect(stopNarration).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('treats caption-only state as active playback so toggle pauses and resumes properly', async () => {
    pauseNarration.mockClear()
    resumeNarration.mockClear()
    narrationState.value = {
      state: 'caption-only',
      clipId: 'ding-discovery',
      locale: 'zh-CN',
      currentTimeMs: 1200,
      durationMs: 26000,
      activeCue: { startMs: 0, endMs: 6200, text: '先从侧面静静看这件青铜鼎数字模型。', anchor: 'side' },
      activeCueIndex: 0,
      audioAvailable: false,
      errorMessage: null,
      title: '侧视与背视：发现被遮挡的足',
    }

    const wrapper = mount(NarrationCaptionBar, {
      props: {
        clipId: 'ding-discovery',
        variant: 'floating',
        darkroom: true,
        open: true,
      },
    })

    expect(wrapper.get('[data-testid="narration-toggle-btn"]').text()).toBe('暂停')
    await wrapper.get('[data-testid="narration-toggle-btn"]').trigger('click')
    expect(pauseNarration).toHaveBeenCalledTimes(1)
    expect(wrapper.get('[data-testid="narration-toggle-btn"]').text()).toBe('继续')

    await wrapper.get('[data-testid="narration-toggle-btn"]').trigger('click')
    expect(resumeNarration).toHaveBeenCalledTimes(1)
  })
})
