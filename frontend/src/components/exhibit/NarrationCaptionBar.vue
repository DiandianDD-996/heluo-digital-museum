<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { NarrationClipId, NarrationLocale } from '../../lib/audioSystem'
import { useAudio } from '../../stores/audio'
import { useLocale } from '../../stores/locale'

const props = withDefaults(defineProps<{
  clipId: NarrationClipId
  variant?: 'floating' | 'inline'
  darkroom?: boolean
  open?: boolean
  labelZh?: string
  labelEn?: string
}>(), {
  variant: 'inline',
  darkroom: false,
  open: false,
  labelZh: '策展导览字幕',
  labelEn: 'Curatorial Guide',
})

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'started', clipId: NarrationClipId): void
}>()

const audio = useAudio()
const { locale } = useLocale()

const isEn = computed(() => locale.value === 'en-US')
const narrationLocale = computed<NarrationLocale>(() => (isEn.value ? 'en-US' : 'zh-CN'))
const snap = computed(() => audio.narration.value)
const isCurrentClip = computed(() => snap.value.clipId === props.clipId && snap.value.state !== 'idle')
const isPlaying = computed(() => (
  isCurrentClip.value && (snap.value.state === 'playing' || snap.value.state === 'caption-only')
))
const isPaused = computed(() => isCurrentClip.value && snap.value.state === 'paused')
const isEnded = computed(() => isCurrentClip.value && snap.value.state === 'ended')
const isLoading = computed(() => isCurrentClip.value && snap.value.state === 'loading')

const progressRatio = computed(() => {
  if (!isCurrentClip.value || snap.value.durationMs <= 0) return 0
  return Math.max(0, Math.min(1, snap.value.currentTimeMs / snap.value.durationMs))
})

const timeLabel = computed(() => {
  const format = (ms: number) => {
    const totalSec = Math.max(0, Math.floor(ms / 1000))
    const m = Math.floor(totalSec / 60)
    const s = totalSec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }
  return `${format(snap.value.currentTimeMs)} / ${format(snap.value.durationMs)}`
})

// Only update aria-live region when the cue index changes, avoiding constant chatter.
const announcedCueText = ref('')
watch(
  () => [isCurrentClip.value, snap.value.activeCueIndex, snap.value.activeCue?.text ?? ''] as const,
  ([active, index, text], prev) => {
    if (!active) {
      announcedCueText.value = ''
      return
    }
    if (!prev || prev[0] !== active || prev[1] !== index) {
      announcedCueText.value = text
    }
  },
  { immediate: true },
)

const displayTitle = computed(() => {
  if (isCurrentClip.value && snap.value.title) return snap.value.title
  return isEn.value ? props.labelEn : props.labelZh
})

const modeBadge = computed(() => {
  if (isCurrentClip.value && snap.value.audioAvailable) {
    return isEn.value ? 'Audio + Captions' : '语音与同步字幕'
  }
  return isEn.value ? 'Caption Guide' : '策展同步字幕'
})

const displayText = computed(() => {
  if (!isCurrentClip.value) {
    return isEn.value
      ? 'Follow synchronized curatorial notes while inspecting the object.'
      : '跟随同步策展字幕，循序细看器物轮廓与细节。'
  }
  if (isLoading.value) {
    return isEn.value ? 'Preparing curatorial guide…' : '正在准备策展导览…'
  }
  if (snap.value.state === 'error') {
    return snap.value.errorMessage || (isEn.value ? 'Guide temporarily unavailable.' : '导览字幕暂时无法加载。')
  }
  if (snap.value.activeCue?.text) return snap.value.activeCue.text
  if (isEnded.value) {
    return isEn.value ? 'Guide complete. Replay anytime.' : '本段策展导览已结束，可随时重播。'
  }
  return isEn.value ? 'Ready to begin curatorial guide.' : '导览就绪，点击播放开始阅读。'
})

async function startOrToggle() {
  if (!isCurrentClip.value || isEnded.value) {
    await audio.playNarration(props.clipId, narrationLocale.value)
    emit('started', props.clipId)
    return
  }
  if (isPlaying.value) {
    audio.pauseNarration()
  } else if (isPaused.value) {
    audio.resumeNarration()
  }
}

async function replay() {
  await audio.playNarration(props.clipId, narrationLocale.value)
  emit('started', props.clipId)
}

function handleSeek(event: MouseEvent) {
  if (!isCurrentClip.value || snap.value.durationMs <= 0) return
  const target = event.currentTarget as HTMLElement | null
  if (!target) return
  const rect = target.getBoundingClientRect()
  if (rect.width <= 0) return
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
  audio.seekNarration(Math.round(ratio * snap.value.durationMs))
}

function closeGuide() {
  if (isCurrentClip.value) {
    audio.stopNarration()
  }
  emit('close')
}

// Re-localize active narration when user switches site language mid-session.
watch(narrationLocale, (nextLocale) => {
  if (isCurrentClip.value && snap.value.locale !== nextLocale && (isPlaying.value || isPaused.value)) {
    void audio.playNarration(props.clipId, nextLocale)
  }
})
</script>

<template>
  <section
    v-if="variant === 'inline' || open || isCurrentClip"
    class="narration-bar"
    :class="[
      `narration-bar--${variant}`,
      { 'is-darkroom': darkroom, 'is-active': isCurrentClip },
    ]"
    data-testid="narration-caption-bar"
    :data-narration-state="isCurrentClip ? snap.state : 'idle'"
    :data-narration-clip="clipId"
    :aria-label="isEn ? 'Curatorial narration and captions' : '策展语音与字幕导览'"
  >
    <div class="narration-bar__head">
      <div class="narration-bar__meta">
        <span class="narration-bar__badge font-mono">{{ modeBadge }}</span>
        <strong class="narration-bar__title">{{ displayTitle }}</strong>
      </div>
      <div class="narration-bar__controls">
        <button
          type="button"
          class="narration-bar__btn narration-bar__btn--primary"
          data-testid="narration-toggle-btn"
          :aria-pressed="isPlaying"
          @click="startOrToggle"
        >
          <span v-if="isPlaying">{{ isEn ? 'Pause' : '暂停' }}</span>
          <span v-else-if="isPaused">{{ isEn ? 'Resume' : '继续' }}</span>
          <span v-else-if="isEnded">{{ isEn ? 'Replay' : '重播' }}</span>
          <span v-else>{{ isEn ? 'Play Guide' : '开始导览' }}</span>
        </button>
        <button
          v-if="isCurrentClip && !isEnded"
          type="button"
          class="narration-bar__btn"
          data-testid="narration-replay-btn"
          :aria-label="isEn ? 'Replay from beginning' : '从头重播'"
          @click="replay"
        >
          {{ isEn ? 'Restart' : '重播' }}
        </button>
        <button
          v-if="variant === 'floating' || isCurrentClip"
          type="button"
          class="narration-bar__btn narration-bar__btn--close"
          data-testid="narration-close-btn"
          :aria-label="isEn ? 'Close curatorial guide' : '关闭策展导览'"
          @click="closeGuide"
        >
          ×
        </button>
      </div>
    </div>

    <p class="narration-bar__caption" data-testid="narration-caption-text">
      {{ displayText }}
    </p>
    <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ announcedCueText }}</span>

    <div v-if="isCurrentClip" class="narration-bar__timeline">
      <button
        type="button"
        class="narration-bar__rail"
        :aria-label="isEn ? 'Seek curatorial guide progress' : '调整策展导览进度'"
        @click="handleSeek"
      >
        <span class="narration-bar__fill" :style="{ transform: `scaleX(${progressRatio})` }"></span>
      </button>
      <span class="narration-bar__time font-mono">{{ timeLabel }}</span>
    </div>
  </section>
</template>

<style scoped>
@layer views {
.narration-bar {
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem 0.95rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--glass-light-bg);
  color: var(--ink-primary);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: var(--shadow-md);
}

.narration-bar.is-darkroom {
  border-color: var(--glass-dark-border);
  background: oklch(13% 0.006 238 / 0.86);
  color: var(--ink-on-dark);
}

.narration-bar--floating {
  position: absolute;
  left: 50%;
  bottom: 132px;
  transform: translateX(-50%);
  z-index: 19;
  width: min(580px, calc(100% - 2rem));
}

.narration-bar--inline {
  margin-top: var(--space-3);
  background: var(--surface-subtle);
  box-shadow: none;
}

.narration-bar__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.narration-bar__meta {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  flex-wrap: wrap;
}

.narration-bar__badge {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.5rem;
  border: 1px solid color-mix(in oklch, var(--accent-bronze) 48%, transparent);
  border-radius: var(--radius-pill);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--accent-bronze);
  white-space: nowrap;
}

.narration-bar.is-darkroom .narration-bar__badge {
  border-color: oklch(78% 0.058 78 / 0.45);
  color: oklch(84% 0.056 78);
}

.narration-bar__title {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  font-weight: 600;
  line-height: 1.35;
}

.narration-bar__controls {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.narration-bar__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-min);
  padding: 0 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial),
              background-color var(--duration-fast) var(--ease-curatorial);
}

.narration-bar.is-darkroom .narration-bar__btn {
  border-color: var(--glass-dark-border);
}

.narration-bar__btn:hover {
  border-color: var(--accent-bronze);
}

.narration-bar__btn--primary {
  border-color: var(--accent-jade);
  background: var(--accent-jade);
  color: var(--accent-jade-ink);
}

.narration-bar.is-darkroom .narration-bar__btn--primary {
  border-color: oklch(81% 0.048 78);
  background: oklch(81% 0.048 78);
  color: oklch(14% 0.006 74);
}

.narration-bar__btn--close {
  min-width: var(--control-min);
  padding: 0;
  font-size: var(--text-md);
}

.narration-bar__caption {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.65;
  color: var(--ink-primary);
}

.narration-bar.is-darkroom .narration-bar__caption {
  color: var(--ink-on-dark);
}

.narration-bar__timeline {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.narration-bar__rail {
  position: relative;
  flex: 1 1 auto;
  height: 10px;
  padding: 3px 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.narration-bar__rail::before {
  content: '';
  display: block;
  width: 100%;
  height: 4px;
  border-radius: var(--radius-pill);
  background: color-mix(in oklch, var(--ink-muted) 28%, transparent);
}

.narration-bar__fill {
  position: absolute;
  left: 0;
  top: 3px;
  width: 100%;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--accent-bronze);
  transform-origin: left center;
  transition: transform 200ms linear;
}

.narration-bar__time {
  font-size: var(--text-xs);
  color: var(--ink-muted);
  white-space: nowrap;
}

.narration-bar.is-darkroom .narration-bar__time {
  color: var(--ink-on-dark-muted);
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 760px) {
  .narration-bar--floating {
    bottom: 64px;
    width: calc(100% - 1rem);
    padding: 0.65rem 0.75rem;
  }
}

@media (forced-colors: active) {
  .narration-bar,
  .narration-bar__btn,
  .narration-bar__badge {
    border: 1px solid ButtonText;
    forced-color-adjust: auto;
  }
}
}
</style>
