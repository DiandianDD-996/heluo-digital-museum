<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import MuseumIcon from '../MuseumIcon.vue'
import MuseumPassCard from '../MuseumPassCard.vue'

interface IssuedPass {
  appointmentNo: string
  verificationCode?: string
  visitDate: string
  startTime: string
  endTime: string
  visitorCount: number
  contactName: string
  status: 'PENDING'
}

const props = defineProps<{
  open: boolean
  pass: IssuedPass | null
  message: string
  copy: {
    eyebrow: string
    title: string
    hint: string
    viewBookings: string
    stayHere: string
    closeAria: string
  }
}>()

const emit = defineEmits<{
  close: []
  closed: []
}>()

const passDialog = ref<HTMLDialogElement | null>(null)
const passCloseButton = ref<HTMLButtonElement | null>(null)

watch(passDialog, (dialog) => {
  if (!dialog || !props.open || dialog.open) return
  dialog.showModal?.()
  passCloseButton.value?.focus({ preventScroll: true })
}, { flush: 'post' })

function finishPassClose(element: Element) {
  const dialog = element as HTMLDialogElement
  if (dialog.open) dialog.close()
  if (props.open) return
  emit('closed')
}

function containPassTab(event: KeyboardEvent) {
  const dialog = event.currentTarget as HTMLDialogElement
  if (event.key !== 'Tab' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  const stops = [...dialog.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, [tabindex]')]
    .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[inert]')
      && element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible')
  event.preventDefault()
  if (!stops.length) return
  const current = stops.findIndex(element => element === document.activeElement)
  const step = event.shiftKey ? -1 : 1
  const next = current < 0 ? (event.shiftKey ? stops.length - 1 : 0) : (current + step + stops.length) % stops.length
  stops[next]?.focus()
}

function closeModal() {
  if (passDialog.value?.open) passDialog.value.close()
  emit('close')
}

defineExpose({ closeModal })
</script>

<template>
  <Teleport to="body">
    <Transition name="pass-modal-fade" @after-leave="finishPassClose">
      <dialog
        v-if="open && pass"
        ref="passDialog"
        class="pass-modal-backdrop"
        data-testid="museum-pass-modal"
        aria-labelledby="pass-modal-title"
        @cancel.prevent="emit('close')"
        @click.self="emit('close')"
        @keydown="containPassTab"
      >
        <div class="pass-modal-stage">
          <header class="pass-modal-head">
            <div class="pass-modal-head__copy">
              <p class="pass-modal-head__eyebrow font-mono">{{ copy.eyebrow }}</p>
              <h2 id="pass-modal-title">{{ copy.title }}</h2>
              <p class="pass-modal-head__msg">{{ message }}</p>
            </div>
            <button
              ref="passCloseButton"
              type="button"
              class="pass-modal-close"
              :aria-label="copy.closeAria"
              @click="emit('close')"
            >
              ×
            </button>
          </header>

          <div class="pass-modal-body">
            <MuseumPassCard :pass="pass" surface="velvet" />
          </div>

          <footer class="pass-modal-foot">
            <p class="pass-modal-foot__hint">{{ copy.hint }}</p>
            <div class="pass-modal-foot__actions">
              <button
                type="button"
                class="pass-modal-stay"
                @click="emit('close')"
              >
                {{ copy.stayHere }}
              </button>
              <RouterLink
                class="pass-modal-profile"
                to="/profile"
                @click="emit('close')"
              >
                {{ copy.viewBookings }}<MuseumIcon name="arrow-right" />
              </RouterLink>
            </div>
          </footer>
        </div>
      </dialog>
    </Transition>
  </Teleport>
</template>

<style scoped>
.pass-modal-backdrop {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  border: 0;
  display: grid;
  place-items: center;
  padding: clamp(1rem, 3.5vw, 2.5rem);
  background:
    radial-gradient(ellipse 68% 58% at 50% 42%, oklch(17% 0.008 238 / 0.90), oklch(9% 0.006 238 / 0.95) 75%);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.pass-modal-backdrop:not([open]) { display: none; }
.pass-modal-backdrop::backdrop { background: transparent; }
:global(html:has(.pass-modal-backdrop[open])) { overflow: hidden; }

.pass-modal-stage {
  width: min(100%, 940px);
  display: grid;
  gap: var(--space-3);
  padding: 0.25rem clamp(0.5rem, 1.5vw, 1rem);
  color: oklch(95% 0.012 86);
}

.pass-modal-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid oklch(86% 0.03 80 / 0.16);
}

.pass-modal-head__copy {
  display: grid;
  gap: 0.25rem;
}

.pass-modal-head__eyebrow {
  margin: 0;
  font-size: var(--text-xs);
  letter-spacing: 0.18em;
  color: oklch(82% 0.072 78);
}

.pass-modal-head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.35rem, 2.4vw, 1.85rem);
  font-weight: 500;
  letter-spacing: 0.06em;
  color: oklch(97% 0.008 86);
}

.pass-modal-head__msg {
  margin: 0;
  font-size: var(--text-sm);
  color: oklch(80% 0.012 82);
}

.pass-modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  border: 1px solid oklch(86% 0.02 80 / 0.22);
  border-radius: var(--radius-sm);
  background: transparent;
  color: oklch(84% 0.01 82);
  font-size: 1.35rem;
  line-height: 1;
  cursor: pointer;
  transition: border-color 180ms var(--ease-curatorial), color 180ms var(--ease-curatorial);
}

.pass-modal-close:hover {
  border-color: oklch(84% 0.075 78);
  color: oklch(98% 0.008 86);
}

.pass-modal-body {
  min-width: 0;
}

.pass-modal-body :deep(.exlibris-plate) {
  min-height: 296px;
}

.pass-modal-body :deep(.exlibris-plate__stage img) {
  max-height: 196px;
  width: auto;
}

.pass-modal-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-top: var(--space-2);
  border-top: 1px solid oklch(86% 0.03 80 / 0.14);
}

.pass-modal-foot__hint {
  margin: 0;
  font-size: var(--text-xs);
  line-height: 1.65;
  color: oklch(82% 0.008 228);
  max-width: 50ch;
}

.pass-modal-foot__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.pass-modal-stay {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 0.75rem;
  border: 0;
  background: transparent;
  color: oklch(86% 0.008 228);
  font-size: var(--text-xs);
  font-weight: 500;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: color 180ms var(--ease-curatorial);
}

.pass-modal-stay:hover {
  color: oklch(97% 0.006 86);
}

.pass-modal-profile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  padding: 0 1.4rem;
  border-radius: var(--radius-sm);
  background: oklch(95% 0.008 86);
  color: oklch(13% 0.006 238);
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  transition: opacity 180ms var(--ease-curatorial);
}

.pass-modal-profile:hover {
  opacity: 0.92;
}

.pass-modal-profile svg {
  width: 15px;
  height: 15px;
}

.pass-modal-fade-enter-active,
.pass-modal-fade-leave-active {
  transition: opacity 260ms var(--ease-curatorial);
}

.pass-modal-fade-enter-active .pass-modal-stage,
.pass-modal-fade-leave-active .pass-modal-stage {
  transition: transform 320ms var(--ease-curatorial), opacity 260ms var(--ease-curatorial);
}

.pass-modal-fade-enter-from,
.pass-modal-fade-leave-to {
  opacity: 0;
}

.pass-modal-fade-enter-from .pass-modal-stage,
.pass-modal-fade-leave-to .pass-modal-stage {
  opacity: 0;
  transform: translateY(16px) scale(0.975);
}

@media (prefers-reduced-motion: reduce) {
  .pass-modal-fade-enter-active,
  .pass-modal-fade-leave-active,
  .pass-modal-fade-enter-active .pass-modal-stage,
  .pass-modal-fade-leave-active .pass-modal-stage {
    transition: none;
  }
}

@media (max-width: 760px) {
  .pass-modal-backdrop {
    align-items: start;
    padding: 0.75rem;
  }

  .pass-modal-foot {
    flex-direction: column;
    align-items: stretch;
  }

  .pass-modal-foot__actions {
    justify-content: stretch;
  }

  .pass-modal-stay,
  .pass-modal-profile {
    flex: 1 1 auto;
  }
}
</style>
