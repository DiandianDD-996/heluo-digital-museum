<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { SheetSnapPoint } from '../lib/motion'
import { useLocale } from '../stores/locale'
import MuseumIcon from './MuseumIcon.vue'

const { locale } = useLocale()

const props = withDefaults(defineProps<{
  open: boolean
  title: string
  snapPoint?: Exclude<SheetSnapPoint, 'closed'>
  panelClass?: string
}>(), { snapPoint: 'medium' })

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'update:snapPoint', value: Exclude<SheetSnapPoint, 'closed'>): void
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const dragging = ref(false)
const dragOffsetY = ref(0)

let activePointerId: number | null = null
let startY = 0
let lastSample = { y: 0, t: 0 }
let prevSample = { y: 0, t: 0 }
let suppressNextClick = false
let closeFallbackTimer: number | null = null

const sheetStyle = computed(() => (
  dragOffsetY.value !== 0
    ? { transform: `translate3d(0, ${dragOffsetY.value}px, 0)` }
    : undefined
))

function clearFallbackTimer() {
  if (closeFallbackTimer !== null) {
    window.clearTimeout(closeFallbackTimer)
    closeFallbackTimer = null
  }
}

function openDialog() {
  clearFallbackTimer()
  if (!props.open || !dialog.value) return
  if (!dialog.value.open) dialog.value.showModal()
  closeButton.value?.focus({ preventScroll: true })
}

function closeAfterExit() {
  clearFallbackTimer()
  dragging.value = false
  dragOffsetY.value = 0
  activePointerId = null
  if (!props.open && dialog.value?.open) {
    dialog.value.close()
  }
}

function requestClose() {
  if (props.open) emit('close')
}

function containTab(event: KeyboardEvent) {
  const currentDialog = dialog.value
  if (event.key !== 'Tab' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !currentDialog) return
  const focusable = [...currentDialog.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, [tabindex]')]
    .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]')
      && element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible')
  event.preventDefault()
  if (!focusable.length) return
  // Some WebKit keyboard settings skip links on Tab; keep all sheet actions reachable.
  const activeIndex = focusable.findIndex(element => element === document.activeElement)
  const direction = event.shiftKey ? -1 : 1
  const next = activeIndex < 0 ? (event.shiftKey ? focusable.length - 1 : 0)
    : (activeIndex + direction + focusable.length) % focusable.length
  focusable[next]?.focus()
}

function onHandlePointerDown(event: PointerEvent) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const target = event.currentTarget as HTMLElement | null
  activePointerId = event.pointerId
  startY = event.clientY
  const now = performance.now()
  lastSample = { y: event.clientY, t: now }
  prevSample = { y: event.clientY, t: now }
  dragging.value = true
  dragOffsetY.value = 0
  suppressNextClick = false
  try {
    target?.setPointerCapture?.(event.pointerId)
  } catch {
    // Fallback cleanly when synthetic pointer events lack an active pointer target.
  }
}

function onHandlePointerMove(event: PointerEvent) {
  if (!dragging.value || activePointerId !== event.pointerId) return
  const rawDelta = event.clientY - startY
  if (Math.abs(rawDelta) > 8) suppressNextClick = true
  // Gentle upward elastic resistance, linear follow when pulling down to dismiss.
  dragOffsetY.value = rawDelta < 0
    ? Math.max(-44, Math.round(rawDelta * 0.28))
    : Math.min(340, Math.round(rawDelta))
  const now = performance.now()
  if (now > lastSample.t) {
    prevSample = lastSample
    lastSample = { y: event.clientY, t: now }
  }
}

function finishPointerGesture(event: PointerEvent, cancelled = false) {
  if (!dragging.value || activePointerId !== event.pointerId) return
  const rawDelta = event.clientY - startY
  const dt = Math.max(16, lastSample.t - prevSample.t)
  const velocityY = ((lastSample.y - prevSample.y) / dt) * 1000
  dragging.value = false
  activePointerId = null
  dragOffsetY.value = 0

  if (cancelled) return
  if (velocityY > 650 || rawDelta > 150) {
    requestClose()
  } else if (velocityY < -500 || rawDelta < -110) {
    emit('update:snapPoint', 'full')
  }
}

function onHandleClick() {
  if (suppressNextClick) {
    suppressNextClick = false
    return
  }
  emit('update:snapPoint', props.snapPoint === 'full' ? 'medium' : 'full')
}

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    openDialog()
    return
  }
  clearFallbackTimer()
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  if (reduced) {
    closeAfterExit()
  } else {
    closeFallbackTimer = window.setTimeout(closeAfterExit, 280)
  }
}, { flush: 'post' })

onMounted(openDialog)

onBeforeUnmount(() => {
  clearFallbackTimer()
  if (dialog.value?.open) dialog.value.close()
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="bottom-sheet-root" :aria-label="title" @cancel.prevent="requestClose" @keydown="containTab">
      <Transition name="bottom-sheet-transition" @after-leave="closeAfterExit">
        <div v-if="open" key="sheet" class="bottom-sheet-layer">
          <div class="bottom-sheet-scrim" aria-hidden="true" @click="requestClose" />
          <section
            class="bottom-sheet"
            :class="[panelClass, { 'is-dragging': dragging }]"
            :style="sheetStyle"
            data-glass="light"
            data-glass-controls
            :data-snap-point="snapPoint"
          >
            <button
              class="bottom-sheet-handle"
              type="button"
              :aria-label="locale === 'en-US' ? (snapPoint === 'full' ? 'Collapse panel' : 'Expand panel') : (snapPoint === 'full' ? '收起面板' : '展开面板')"
              @pointerdown="onHandlePointerDown"
              @pointermove="onHandlePointerMove"
              @pointerup="finishPointerGesture($event)"
              @pointercancel="finishPointerGesture($event, true)"
              @click="onHandleClick"
            ><i aria-hidden="true" /></button>
            <header class="bottom-sheet-header">
              <h2>{{ title }}</h2>
              <button
                ref="closeButton"
                class="bottom-sheet-close"
                type="button"
                :aria-label="locale === 'en-US' ? 'Close panel' : '关闭面板'"
                @click="requestClose"
              >
                <MuseumIcon name="close" />
              </button>
            </header>
            <div class="bottom-sheet-content"><slot /></div>
          </section>
        </div>
      </Transition>
    </dialog>
  </Teleport>
</template>
