import { ref } from 'vue'
import { audioSystem, type CuratorialLightPreset } from '../lib/audioSystem'

export type LightPresetId = CuratorialLightPreset

export interface LightPresetMeta {
  id: LightPresetId
  index: string
  zhName: string
  enName: string
  zhTagline: string
  enTagline: string
}

export const LIGHT_PRESETS: readonly LightPresetMeta[] = [
  {
    id: 'daylight',
    index: '01',
    zhName: '天光素读',
    enName: 'Daylight Study',
    zhTagline: '柔和漫射天光 · 素净展厅反照 · 通透澄明声场',
    enTagline: 'Soft overhead skylight, neutral gallery albedo and open acoustic air',
  },
  {
    id: 'spotlight',
    index: '02',
    zhName: '暗室聚光',
    enName: 'Gallery Spotlight',
    zhTagline: '博物馆轨道聚光 · 平衡主辅轮廓 · 温润厅室混响',
    enTagline: 'Focused museum track beam with balanced rim light and warm resonance',
  },
  {
    id: 'raking',
    index: '03',
    zhName: '斜掠刻痕',
    enName: 'Raking Relief',
    zhTagline: '低仰角侧掠光 · 凸棱与阴刻反差锐化 · 沉静近场声像',
    enTagline: 'Low grazing beam accentuating carved ridges with intimate acoustic focus',
  },
] as const

export const LIGHT_PRESET_EVENT = 'heluo:light-preset-change'
const STORAGE_KEY = 'heluo.lightPreset'
const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined'

export function parseLightPreset(raw: string | null): LightPresetId {
  if (raw === 'daylight' || raw === 'spotlight' || raw === 'raking') return raw
  if (raw === 'luoshui') return 'daylight'
  if (raw === 'kintsugi') return 'raking'
  if (raw === 'celestial') return 'spotlight'
  return 'spotlight'
}

const initialRaw = isBrowser ? window.localStorage.getItem(STORAGE_KEY) : null
const current = ref<LightPresetId>(parseLightPreset(initialRaw))
if (isBrowser && initialRaw && initialRaw !== current.value) {
  try { window.localStorage.setItem(STORAGE_KEY, current.value) } catch { /* ignore storage quota */ }
}

function syncDocument(preset: LightPresetId) {
  if (isBrowser) {
    document.documentElement.dataset.lightPreset = preset
  }
  audioSystem.setLightPresetAcoustic(preset)
}

syncDocument(current.value)

export function useLightPreset() {
  function setPreset(preset: LightPresetId) {
    if (current.value === preset) {
      syncDocument(preset)
      return
    }
    current.value = preset
    if (isBrowser) {
      try { window.localStorage.setItem(STORAGE_KEY, preset) } catch { /* ignore storage quota */ }
    }
    syncDocument(preset)
    if (isBrowser) {
      window.dispatchEvent(new CustomEvent<LightPresetId>(LIGHT_PRESET_EVENT, { detail: preset }))
    }
  }

  return {
    preset: current,
    presets: LIGHT_PRESETS,
    setPreset,
  }
}
