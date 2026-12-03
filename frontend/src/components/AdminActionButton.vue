<script setup lang="ts">
import { computed } from 'vue'
import MuseumIcon, { type MuseumIconName } from './MuseumIcon.vue'

type AdminAction = 'edit' | 'publish' | 'withdraw' | 'delete' | 'restore' | 'disable' | 'email' | 'confirm' | 'cancel' | 'complete' | 'shelf' | 'unshelf' | 'stock'

const props = defineProps<{ action: AdminAction; disabled?: boolean }>()
const emit = defineEmits<{ (event: 'click', payload: MouseEvent): void }>()
const icons: Record<AdminAction, MuseumIconName> = {
  edit: 'edit',
  publish: 'check',
  withdraw: 'refresh-left',
  delete: 'delete',
  restore: 'refresh-left',
  disable: 'close',
  email: 'message',
  confirm: 'check',
  cancel: 'close',
  complete: 'check',
  shelf: 'check',
  unshelf: 'refresh-left',
  stock: 'plus',
}
const tone = computed(() => {
  if (['publish', 'restore', 'confirm', 'complete', 'shelf'].includes(props.action)) return 'primary'
  if (['delete', 'disable', 'cancel'].includes(props.action)) return 'danger'
  return 'secondary'
})
</script>

<template>
  <button type="button" class="admin-action-button" :class="`admin-action-button--${tone}`" :data-glass="tone === 'secondary' ? 'compact' : undefined" :data-glass-interactive="tone === 'secondary' ? '' : undefined" :data-tactile-variant="tone" data-galaxy-button data-tactile-button :disabled="disabled" @click="emit('click', $event)">
    <MuseumIcon :name="icons[action]" />
    <span><slot /></span>
  </button>
</template>
