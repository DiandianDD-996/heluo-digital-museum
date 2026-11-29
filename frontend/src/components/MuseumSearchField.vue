<script setup lang="ts">
import { computed, useId } from 'vue'
import MuseumIcon from './MuseumIcon.vue'

const props = withDefaults(defineProps<{
  modelValue: string
  label: string
  placeholder?: string
  submitLabel?: string
  loadingLabel?: string
  clearLabel?: string
  loading?: boolean
  error?: string
  disabled?: boolean
}>(), {
  placeholder: '',
  submitLabel: '搜索',
  loadingLabel: '搜索中',
  clearLabel: '清除搜索',
  loading: false,
  error: '',
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: []
  clear: []
}>()

const inputId = `museum-search-${useId()}`
const describedBy = computed(() => props.error ? `${inputId}-error` : undefined)

function clear() {
  if (props.disabled || props.loading) return
  emit('update:modelValue', '')
  emit('clear')
}
</script>

<template>
  <form class="museum-search-field" data-tactile-search :data-state="loading ? 'loading' : error ? 'error' : 'idle'" @submit.prevent="emit('submit')">
    <label class="museum-search-field__label" :for="inputId">{{ label }}</label>
    <div class="museum-search-field__control" :class="{ 'has-clear': Boolean(modelValue) }" data-glass="compact" data-tactile-field>
      <span class="museum-search-field__leading" aria-hidden="true"><MuseumIcon name="search" /></span>
      <input
        :id="inputId"
        :value="modelValue"
        type="search"
        maxlength="100"
        autocomplete="off"
        enterkeyhint="search"
        :placeholder="placeholder"
        :disabled="disabled || loading"
        :aria-label="label"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        :aria-busy="loading ? 'true' : undefined"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      />
      <button v-if="modelValue" class="museum-search-field__clear" type="button" :aria-label="clearLabel" :disabled="disabled || loading" @click="clear">
        <MuseumIcon name="close" />
      </button>
      <button class="museum-search-field__submit" type="submit" data-tactile-button data-tactile-variant="primary" :disabled="disabled || loading">
        <MuseumIcon v-if="loading" name="loading" class="is-loading" />
        <span>{{ loading ? loadingLabel : submitLabel }}</span>
        <MuseumIcon v-if="!loading" name="search" />
      </button>
    </div>
    <p v-if="error" :id="`${inputId}-error`" class="museum-search-field__error" role="alert">{{ error }}</p>
  </form>
</template>
