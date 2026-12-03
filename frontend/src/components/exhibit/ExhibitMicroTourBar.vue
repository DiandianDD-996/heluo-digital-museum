<script setup lang="ts">
import type { MicroTourStop } from '../../composables/useExhibitTourAndAudio'

defineProps<{
  stop: MicroTourStop
  playing: boolean
  copy: {
    microTourPlaying: string
    microTourPaused: string
    microTourPrev: string
    microTourNext: string
    microTourPause: string
    microTourResume: string
    microTourClose: string
  }
}>()

const emit = defineEmits<{
  step: [delta: number]
  togglePlay: []
  close: []
}>()
</script>

<template>
  <aside
    class="micro-tour-bar"
    data-glass="dark"
    data-testid="micro-tour-bar"
    :data-tour-state="playing ? 'playing' : 'paused'"
    aria-live="polite"
  >
    <div class="micro-tour-bar__copy">
      <div class="micro-tour-bar__head">
        <span class="font-mono micro-tour-bar__step">{{ stop.indexLabel }}</span>
        <strong>{{ stop.title }}</strong>
        <em class="micro-tour-bar__status">
          {{ playing ? copy.microTourPlaying : copy.microTourPaused }}
        </em>
      </div>
      <p>{{ stop.detail }}</p>
    </div>
    <div class="micro-tour-bar__controls">
      <button
        type="button"
        data-testid="micro-tour-prev"
        :aria-label="copy.microTourPrev"
        @click="emit('step', -1)"
      >
        ‹ {{ copy.microTourPrev }}
      </button>
      <button
        type="button"
        data-testid="micro-tour-play"
        :aria-pressed="playing"
        @click="emit('togglePlay')"
      >
        {{ playing ? copy.microTourPause : copy.microTourResume }}
      </button>
      <button
        type="button"
        data-testid="micro-tour-next"
        :aria-label="copy.microTourNext"
        @click="emit('step', 1)"
      >
        {{ copy.microTourNext }} ›
      </button>
      <button
        type="button"
        class="micro-tour-bar__close"
        data-testid="micro-tour-close"
        :aria-label="copy.microTourClose"
        @click="emit('close')"
      >
        ×
      </button>
    </div>
  </aside>
</template>

<style scoped>
.micro-tour-bar {
  position: absolute;
  left: 50%;
  bottom: 118px;
  transform: translateX(-50%);
  z-index: 21;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  width: min(calc(100% - 2rem), 680px);
  padding: 0.65rem 0.9rem 0.65rem 1.1rem;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  color: var(--ink-on-dark);
}

.micro-tour-bar__copy {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
}

.micro-tour-bar__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.micro-tour-bar__step {
  font-size: var(--text-xs);
  letter-spacing: 0.1em;
  color: oklch(82% 0.068 78);
}

.micro-tour-bar__head strong {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink-on-dark);
}

.micro-tour-bar__status {
  font-style: normal;
  font-size: var(--text-xs);
  color: var(--ink-on-dark-muted);
}

.micro-tour-bar[data-tour-state="paused"] .micro-tour-bar__status {
  color: oklch(82% 0.068 78);
}

.micro-tour-bar__copy p {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--ink-on-dark-muted);
}

.micro-tour-bar__controls {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.micro-tour-bar__controls button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 0.75rem;
  border: 1px solid var(--glass-dark-border);
  border-radius: var(--radius-pill);
  background: oklch(16% 0.006 74 / 0.72);
  color: var(--ink-on-dark);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial),
              background-color var(--duration-fast) var(--ease-curatorial);
}

.micro-tour-bar__controls button:hover {
  border-color: oklch(78% 0.062 76 / 0.75);
  background: oklch(78% 0.052 76 / 0.18);
}

.micro-tour-bar__controls .micro-tour-bar__close {
  min-width: 44px;
  padding: 0;
  font-size: var(--text-md);
  color: var(--ink-on-dark-muted);
}

@media (max-width: 760px) {
  .micro-tour-bar {
    left: var(--space-3);
    right: var(--space-3);
    bottom: 68px;
    width: auto;
    transform: none;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-2);
    padding: 0.65rem 0.85rem;
  }

  .micro-tour-bar__controls {
    justify-content: flex-end;
  }
}
</style>
