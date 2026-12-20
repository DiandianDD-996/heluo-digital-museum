<script setup lang="ts">
import { computed } from 'vue'

export interface AdminSelectOption {
  label: string
  value: string | number
  disabled?: boolean
}

const props = defineProps<{
  modelValue: string | number | null | undefined
  options: AdminSelectOption[]
  placeholder?: string
  required?: boolean
  disabled?: boolean
  ariaLabel?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string | number | null]
}>()

const stringValue = computed(() => {
  if (props.modelValue === null || props.modelValue === undefined) return ''
  return String(props.modelValue)
})

function handleChange(event: Event) {
  const raw = (event.target as HTMLSelectElement).value
  if (raw === '') {
    emit('update:modelValue', null)
    return
  }
  const matched = props.options.find(option => String(option.value) === raw)
  emit('update:modelValue', matched ? matched.value : raw)
}
</script>

<template>
  <div class="admin-select" :class="{ 'is-disabled': disabled, 'is-placeholder': stringValue === '' }">
    <select
      class="admin-select__control"
      :value="stringValue"
      :required="required"
      :disabled="disabled"
      :aria-label="ariaLabel"
      @change="handleChange"
    >
      <option v-if="placeholder" disabled value="">{{ placeholder }}</option>
      <option
        v-for="option in options"
        :key="String(option.value)"
        :value="String(option.value)"
        :disabled="option.disabled"
      >
        {{ option.label }}
      </option>
    </select>
    <svg class="admin-select__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  </div>
</template>

<style scoped>
.admin-select {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
}

.admin-select__control {
  width: 100%;
  appearance: none;
  padding-right: 34px;
  cursor: pointer;
}

.admin-select.is-placeholder .admin-select__control {
  color: var(--ink-muted);
}

.admin-select__arrow {
  position: absolute;
  right: 11px;
  width: 15px;
  height: 15px;
  color: var(--ink-secondary);
  pointer-events: none;
}

.admin-select.is-disabled .admin-select__control {
  cursor: not-allowed;
  opacity: 0.65;
}
</style>
