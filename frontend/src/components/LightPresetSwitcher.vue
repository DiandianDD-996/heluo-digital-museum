<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLocale } from '../stores/locale'
import { useLightPreset, type LightPresetId } from '../stores/lightPreset'
import { audioSystem } from '../lib/audioSystem'

const props = withDefaults(defineProps<{
  variant?: 'dock' | 'inline'
  darkroom?: boolean
}>(), {
  variant: 'dock',
  darkroom: false,
})

const emit = defineEmits<{
  (event: 'select', preset: LightPresetId): void
}>()

const { locale } = useLocale()
const { preset, presets, setPreset } = useLightPreset()
const collapsed = ref(true)

const activeMeta = computed(() => presets.find((item) => item.id === preset.value) ?? presets[0]!)
const isZh = computed(() => locale.value === 'zh-CN')

function choose(id: LightPresetId) {
  if (preset.value !== id) {
    setPreset(id)
    void audioSystem.playInteraction('toggle', { volume: 0.16 })
  }
  emit('select', id)
}
</script>

<template>
  <div
    v-if="variant === 'inline'"
    class="curatorial-light-switch"
    :class="{ 'is-darkroom': darkroom }"
    role="radiogroup"
    data-testid="curatorial-light-presets"
    :aria-label="isZh ? '策展打光预设' : 'Curatorial lighting preset'"
  >
    <button
      v-for="item in presets"
      :key="item.id"
      type="button"
      role="radio"
      class="curatorial-light-switch__btn"
      :class="{ 'is-active': preset === item.id }"
      :data-light-option="item.id"
      :aria-checked="preset === item.id"
      :title="isZh ? `${item.zhName} · ${item.zhTagline}` : `${item.enName} · ${item.enTagline}`"
      @click="choose(item.id)"
    >
      <span class="curatorial-light-switch__dot" aria-hidden="true"></span>
      <span>{{ isZh ? item.zhName : item.enName }}</span>
    </button>
  </div>

  <aside
    v-else
    class="light-preset-dock"
    :class="{ 'is-collapsed': collapsed }"
    data-testid="light-preset-dock"
    :aria-label="isZh ? '策展打光方案切换' : 'Curatorial lighting preset switcher'"
  >
    <button
      v-if="collapsed"
      type="button"
      class="light-preset-dock__expand"
      @click="collapsed = false"
    >
      <span class="light-preset-dock__spark" aria-hidden="true"></span>
      <span>{{ isZh ? `策展光效 · ${activeMeta.zhName}` : `Lighting · ${activeMeta.enName}` }}</span>
    </button>

    <div v-else class="light-preset-dock__panel">
      <div class="light-preset-dock__head">
        <span class="light-preset-dock__eyebrow">
          <span class="light-preset-dock__spark" aria-hidden="true"></span>
          {{ isZh ? '策展打光方案' : 'Curatorial Lighting' }}
        </span>
        <button
          type="button"
          class="light-preset-dock__collapse"
          :aria-label="isZh ? '收起光效切换条' : 'Collapse switcher'"
          @click="collapsed = true"
        >
          {{ isZh ? '收起' : 'Hide' }}
        </button>
      </div>

      <div class="light-preset-dock__tabs" role="radiogroup" :aria-label="isZh ? '选择打光方案' : 'Choose lighting preset'">
        <button
          v-for="item in presets"
          :key="item.id"
          type="button"
          role="radio"
          class="light-preset-dock__tab"
          :class="{ 'is-active': preset === item.id }"
          :data-light-option="item.id"
          :aria-checked="preset === item.id"
          @click="choose(item.id)"
        >
          <span class="light-preset-dock__idx font-mono">{{ item.index }}</span>
          <span>{{ isZh ? item.zhName : item.enName }}</span>
        </button>
      </div>

      <p class="light-preset-dock__desc">
        {{ isZh ? activeMeta.zhTagline : activeMeta.enTagline }}
      </p>
    </div>
  </aside>
</template>

<style scoped>
@layer views {
.curatorial-light-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--glass-light-bg);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.curatorial-light-switch.is-darkroom {
  border-color: var(--glass-dark-border);
  background: oklch(12% 0.006 238 / 0.78);
}

.curatorial-light-switch__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 36px;
  padding: 0 0.7rem;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial),
              background-color var(--duration-fast) var(--ease-curatorial),
              color var(--duration-fast) var(--ease-curatorial);
}

.curatorial-light-switch.is-darkroom .curatorial-light-switch__btn {
  color: var(--ink-on-dark-muted);
}

.curatorial-light-switch__btn:hover {
  color: var(--ink-primary);
}

.curatorial-light-switch.is-darkroom .curatorial-light-switch__btn:hover {
  color: var(--ink-on-dark);
}

.curatorial-light-switch__btn.is-active {
  border-color: var(--accent-bronze);
  background: color-mix(in oklch, var(--accent-bronze) 16%, var(--surface-elevated));
  color: var(--ink-primary);
}

.curatorial-light-switch.is-darkroom .curatorial-light-switch__btn.is-active {
  border-color: oklch(78% 0.068 76 / 0.78);
  background: oklch(78% 0.052 76 / 0.24);
  color: var(--ink-on-dark);
}

.curatorial-light-switch__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.45;
  flex-shrink: 0;
}

.curatorial-light-switch__btn.is-active .curatorial-light-switch__dot {
  background: var(--accent-bronze);
  opacity: 1;
}

.light-preset-dock {
  position: fixed;
  left: 24px;
  bottom: 68px;
  z-index: 90;
  max-width: min(calc(100vw - 120px), 488px);
}

.light-preset-dock__panel,
.light-preset-dock__expand {
  border: 1px solid var(--border-strong);
  background: color-mix(in oklch, var(--surface-elevated) 86%, transparent);
  color: var(--ink-primary);
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
  box-shadow: 0 14px 36px -14px oklch(12% 0.01 80 / 0.28);
}

.light-preset-dock__panel {
  border-radius: 16px;
  padding: 10px 12px 9px;
  display: grid;
  gap: 8px;
}

.light-preset-dock__expand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 16px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
}

.light-preset-dock__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.light-preset-dock__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--ink-secondary);
}

.light-preset-dock__spark {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent-bronze);
  box-shadow: 0 0 8px color-mix(in oklch, var(--accent-bronze) 78%, transparent);
}

.light-preset-dock__collapse {
  border: 0;
  background: transparent;
  color: var(--ink-secondary);
  font-size: var(--text-xs);
  min-height: 36px;
  padding: 4px 10px;
  border-radius: 6px;
  cursor: pointer;
}

.light-preset-dock__collapse:hover {
  color: var(--ink-primary);
}

.light-preset-dock__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.light-preset-dock__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  background: color-mix(in oklch, var(--surface-subtle) 78%, transparent);
  color: var(--ink-secondary);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
  transition: border-color 180ms var(--ease-curatorial),
              background-color 180ms var(--ease-curatorial),
              color 180ms var(--ease-curatorial);
}

.light-preset-dock__tab:hover {
  border-color: var(--accent-bronze);
  color: var(--ink-primary);
}

.light-preset-dock__tab.is-active {
  border-color: var(--accent-bronze);
  background: color-mix(in oklch, var(--accent-bronze) 18%, var(--surface-elevated));
  color: var(--ink-primary);
}

.light-preset-dock__idx {
  font-size: var(--text-xs);
  color: var(--accent-bronze);
}

.light-preset-dock__desc {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.5;
  color: var(--ink-secondary);
}

@media (pointer: coarse) {
  .curatorial-light-switch__btn {
    min-height: var(--control-min);
  }
}

@media (max-width: 760px), (pointer: coarse), (hover: none), (prefers-reduced-motion: reduce) {
  .light-preset-dock {
    display: none;
  }
}
}
</style>
