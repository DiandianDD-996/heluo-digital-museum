<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { uploadAdminMedia, type MediaKind } from '../lib/mediaUpload'

const props = withDefaults(defineProps<{
  modelValue: string
  kind: MediaKind
  label: string
  hint?: string
  placeholder?: string
  required?: boolean
  maxlength?: number
}>(), {
  hint: '',
  placeholder: '',
  required: false,
  maxlength: 500,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:sizeBytes': [value: number]
}>()

const auth = useAuthStore()
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const statusText = ref('')
const errorText = ref('')

const acceptAttr = computed(() => (
  props.kind === 'IMAGE'
    ? 'image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg'
    : '.glb,model/gltf-binary'
))

const specHint = computed(() => (
  props.kind === 'IMAGE'
    ? 'WebP / PNG / JPG ≤10MB（禁传 SVG），或直接填 /media/…'
    : '二进制 GLB ≤25MB（自动填充字节数），或直接填 /media/models/…'
))

function pickFile() {
  if (uploading.value) return
  fileInput.value?.click()
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  uploading.value = true
  errorText.value = ''
  statusText.value = ''
  try {
    const stored = await uploadAdminMedia(file, props.kind, auth.token)
    emit('update:modelValue', stored.url)
    emit('update:sizeBytes', stored.sizeBytes)
    const sizeKb = Math.max(1, Math.round(stored.sizeBytes / 1024))
    statusText.value = `已上传 ${stored.originalFilename}（${sizeKb} KB）`
  } catch (reason) {
    errorText.value = reason instanceof Error ? reason.message : '上传失败，请检查文件格式与大小'
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="admin-media-uploader">
    <label>
      <span>{{ label }} <em v-if="hint">{{ hint }}</em></span>
      <input
        :value="modelValue"
        :placeholder="placeholder"
        :required="required"
        :maxlength="maxlength"
        @input="emit('update:modelValue', ($event.target as HTMLInputElement).value.trim())"
      />
    </label>
    <div class="admin-media-uploader__bar">
      <input
        ref="fileInput"
        class="admin-media-uploader__file"
        type="file"
        :accept="acceptAttr"
        :aria-label="`上传${label}`"
        @change="onFileSelected"
      />
      <button
        type="button"
        class="admin-text-button admin-text-button--compact"
        :disabled="uploading"
        @click="pickFile"
      >
        {{ uploading ? '上传中…' : kind === 'IMAGE' ? '本地上传图片' : '上传 GLB 模型' }}
      </button>
      <img
        v-if="kind === 'IMAGE' && modelValue && (modelValue.startsWith('/') || modelValue.startsWith('http'))"
        :src="modelValue"
        alt="封面预览"
        class="admin-media-uploader__thumb"
      />
      <small class="admin-media-uploader__spec">{{ specHint }}</small>
    </div>
    <p v-if="statusText" class="admin-media-uploader__ok" role="status">{{ statusText }}</p>
    <p v-if="errorText" class="admin-media-uploader__err" role="alert">{{ errorText }}</p>
  </div>
</template>

<style scoped>
.admin-media-uploader {
  display: grid;
  gap: 0.35rem;
}

.admin-media-uploader__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.admin-media-uploader__file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.admin-media-uploader__thumb {
  width: 32px;
  height: 32px;
  object-fit: cover;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-hairline);
  background: var(--surface-subtle);
}

.admin-media-uploader__spec {
  font-size: var(--text-xs);
  color: var(--ink-muted);
}

.admin-media-uploader__ok {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--accent-jade);
}

.admin-media-uploader__err {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--status-negative);
}
</style>
