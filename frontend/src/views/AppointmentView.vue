<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import MuseumIcon from '../components/MuseumIcon.vue'
import { ApiRequestError, apiGet, apiRequest } from '../lib/api'
import { readPrefetchCache, writePrefetchCache } from '../lib/prefetch'
import { useAuthStore } from '../stores/auth'
import { clearAppointmentDraft, readAppointmentDraft, saveAppointmentDraft } from '../stores/appointmentDraft'
import { useLocale } from '../stores/locale'
import { useTheme } from '../stores/theme'
import InlineStatus from '../components/InlineStatus.vue'
import FluidButton from '../components/FluidButton.vue'
import AppointmentContactFields from '../components/AppointmentContactFields.vue'
import MuseumPassCard from '../components/MuseumPassCard.vue'
import PointerDotField from '../components/PointerDotField.vue'
import { isPublicSlotDate, shanghaiDay } from '../lib/publicSlotDate'
import { guideEnabled, useLuoshengStore } from '../stores/luoshengStore'
import AppointmentPassModal from '../components/appointment/AppointmentPassModal.vue'
import AppointmentVenueInfo from '../components/appointment/AppointmentVenueInfo.vue'
import {
  type AppointmentSlot as Slot,
  type CalendarDay,
  type CalendarMonthOption,
  type CreatedAppointment,
  bookingErrorText,
  buildAvailableMonths,
  buildCalendarDays,
  clampVisitorCount,
  getAppointmentPageCopy,
  getAppointmentPassModalCopy,
  getAppointmentWorkbenchCopy,
  getCalendarDayStatus,
  getCalendarDayTitle,
  getMonthLeadingEmpty,
  getWeekdayHeaders,
} from '../lib/appointmentCalendar'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const { t, locale } = useLocale()
const { isDark } = useTheme()
const guideStore = guideEnabled ? useLuoshengStore() : null
const venueMedia = computed(() => (
  isDark.value
    ? {
      src: '/media/editorial/login-pavilion-dark-v3.webp',
      srcset: '/media/responsive/login-pavilion-dark-v3-640w.webp 640w, /media/editorial/login-pavilion-dark-v3.webp 896w, /media/responsive/login-pavilion-dark-v3-960w.webp 960w',
      plateLabel: 'NOCTURNE PAVILION · 河洛夜景',
    }
    : {
      src: '/media/editorial/login-pavilion-light-v3.webp',
      srcset: '/media/responsive/login-pavilion-light-v3-640w.webp 640w, /media/editorial/login-pavilion-light-v3.webp 896w, /media/responsive/login-pavilion-light-v3-960w.webp 960w',
      plateLabel: 'DAYLIGHT PAVILION · 河洛实景',
    }
))
const slots = ref<Slot[]>([])
const selectedDate = ref('')
const loading = ref(true)
const loadError = ref('')
const slotChoicesReady = computed(() => !loading.value && !loadError.value)
const submitError = ref('')
const fieldErrors = reactive<Record<string, string>>({})
const message = ref('')
const bookingNo = ref('')
const bookingVerifyCode = ref('')
const passModalOpen = ref(false)
const passModalRef = ref<InstanceType<typeof AppointmentPassModal> | null>(null)
const passReopenButton = ref<HTMLButtonElement | null>(null)
let passReturnFocus: HTMLElement | null = null
const stampingSeal = ref(false)
const submitting = ref(false)
let stampRevealTimer: ReturnType<typeof setTimeout> | undefined
const mobileSummaryOpen = ref(false)
const mobileSummarySnapPoint = ref<'medium' | 'full'>('full')
const mobileBookingTrigger = ref<InstanceType<typeof FluidButton> | null>(null)
const mobileDateQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(max-width: 760px)')
  : undefined
const mobileDatePicker = ref(mobileDateQuery?.matches ?? false)
let draftOwnerId = auth.user?.id ?? null
const draft = readAppointmentDraft(draftOwnerId)
const form = reactive(draft.form)
const creationKey = ref<string | null>(draft.creationKey)
const formLocked = computed(() => submitting.value || Boolean(creationKey.value) || Boolean(message.value))

watch(() => auth.user?.id, (userId, previousId) => {
  if (previousId && userId !== previousId) {
    if (auth.sessionExpired) saveAppointmentDraft(form, creationKey.value, previousId)
    Object.assign(form, readAppointmentDraft(userId ?? null).form)
    creationKey.value = null
    selectedDate.value = ''
    message.value = ''
    bookingNo.value = ''
  }
  draftOwnerId = userId ?? null
})

let loadController: AbortController | undefined
const BottomSheet = defineAsyncComponent(() => import('../components/BottomSheet.vue'))
const root = ref<HTMLElement | null>(null)
let celebratedStep = 1

const bookingTitle = computed(() => locale.value === 'zh-CN' ? '预约参观' : 'Book your visit')
const bookingIntro = computed(() => locale.value === 'zh-CN' ? '选一个不赶时间的日子，留出两小时，到展厅里慢慢看。' : 'A moment with the stories of Heluo.')
const workbenchCopy = computed(() => getAppointmentWorkbenchCopy(locale.value))
const pageCopy = computed(() => getAppointmentPageCopy(locale.value))

const selectedSlot = computed(() => (slotChoicesReady.value || creationKey.value)
  ? slots.value.find((slot) => slot.id === form.slotId) : undefined)
const filteredSlots = computed(() => slots.value.filter((slot) => slot.visitDate === selectedDate.value))
const minimumVisitorCount = 1
const maximumVisitorCount = 30
const bookingStep = computed(() => {
  if (message.value) return 4
  if (!form.slotId) return 1
  if (mobileSummaryOpen.value || form.contactPhone || form.notes) return 3
  if (form.slotId) return 2
  return 1
})

const todayIso = computed(() => shanghaiDay(0))
const windowEndIso = computed(() => shanghaiDay(364))
const todayMonth = computed(() => todayIso.value.slice(0, 7))
const activeMonth = ref(todayMonth.value)

const availableMonths = computed<CalendarMonthOption[]>(() => buildAvailableMonths(todayMonth.value, windowEndIso.value, locale.value))

const activeMonthIndex = computed(() => availableMonths.value.findIndex((item) => item.value === activeMonth.value))
const canPrevMonth = computed(() => activeMonthIndex.value > 0)
const canNextMonth = computed(() => activeMonthIndex.value >= 0 && activeMonthIndex.value < availableMonths.value.length - 1)
const activeMonthLabel = computed(() => availableMonths.value[activeMonthIndex.value]?.label ?? activeMonth.value)

function stepMonth(delta: number) {
  const nextIndex = activeMonthIndex.value + delta
  const target = availableMonths.value[nextIndex]
  if (target) activeMonth.value = target.value
}

function jumpToTodayMonth() {
  activeMonth.value = todayMonth.value
}

watch(selectedDate, (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return
  const ym = iso.slice(0, 7)
  if (availableMonths.value.some((item) => item.value === ym)) {
    activeMonth.value = ym
  }
})

const weekdayHeaders = computed(() => getWeekdayHeaders(locale.value))
const monthLeadingEmpty = computed(() => getMonthLeadingEmpty(activeMonth.value))
const dateDays = computed<CalendarDay[]>(() => buildCalendarDays(slots.value, activeMonth.value, todayIso.value, windowEndIso.value, locale.value))

const activeMonthOpenCount = computed(() => dateDays.value.filter((day) => day.available).length)
const nearestAvailableDate = computed(() => slots.value.reduce((nearest, slot) =>
  slot.remainingPeople > 0 && isPublicSlotDate(slot.visitDate) && (!nearest || slot.visitDate < nearest)
    ? slot.visitDate : nearest, ''))

async function showNearestDate() {
  const date = nearestAvailableDate.value
  if (!date) return
  activeMonth.value = date.slice(0, 7)
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-visit-date="${date}"]`)?.focus()
}

function calendarDayStatus(day: CalendarDay) {
  return getCalendarDayStatus(day, { ...workbenchCopy.value, available: pageCopy.value.available, full: pageCopy.value.full })
}

function calendarDayTitle(day: CalendarDay) {
  return getCalendarDayTitle(day, { chooseDate: pageCopy.value.chooseDate, full: pageCopy.value.full, mondayClosed: workbenchCopy.value.mondayClosed, unavailable: pageCopy.value.unavailable })
}

function selectDate(date: string) {
  if (formLocked.value) return
  const first = slots.value.find((slot) => slot.visitDate === date && slot.remainingPeople > 0)
  if (!first) return
  selectedDate.value = date
  form.slotId = first.id
  fieldErrors.slotId = ''
  creationKey.value = null
  message.value = ''
  bookingNo.value = ''
}

function syncMobileDatePicker(event: MediaQueryListEvent) {
  mobileDatePicker.value = event.matches
  if (!event.matches) mobileSummaryOpen.value = false
}

async function closeMobileSummary() {
  mobileSummaryOpen.value = false
  await nextTick()
  mobileBookingTrigger.value?.$el?.focus({ preventScroll: true })
}

function selectSlot(slotId: number) {
  if (formLocked.value || !slotChoicesReady.value) return
  if (form.slotId !== slotId) creationKey.value = null
  form.slotId = slotId
  fieldErrors.slotId = ''
  message.value = ''
  bookingNo.value = ''
}

function normalizeVisitorCount() {
  form.visitorCount = clampVisitorCount(form.visitorCount)
}

function adjustVisitorCount(amount: number) {
  if (formLocked.value) return
  form.visitorCount = clampVisitorCount(form.visitorCount + amount)
}

function bookingError(reason: unknown, type: 'load' | 'submit') {
  return bookingErrorText(reason, type, locale.value, t.value.booking)
}

function applyLoadedSlots(result: Slot[]) {
  slots.value = result
  const selected = slots.value.find((slot) => slot.id === form.slotId)
  if (selected && (creationKey.value || selected.remainingPeople >= form.visitorCount)) selectedDate.value = selected.visitDate
  else if (creationKey.value) selectedDate.value = ''
  else {
    if (form.slotId) fieldErrors.slotId = locale.value === 'en-US' ? 'This time is no longer available. Choose another time.' : '原时段已不可用或名额不足，请重新选择。'
    selectedDate.value = selected?.visitDate ?? ''
    form.slotId = 0
  }
  const requestedDate = typeof route.query.date === 'string' ? route.query.date : ''
  if (!formLocked.value && !form.slotId && isPublicSlotDate(requestedDate)) {
    selectedDate.value = requestedDate
  } else if (!formLocked.value && !form.slotId && !selectedDate.value && !requestedDate) {
    const firstOpen = slots.value.find(
      (slot) => slot.visitDate.startsWith(activeMonth.value) && slot.remainingPeople > 0 && isPublicSlotDate(slot.visitDate),
    )
    if (firstOpen) selectDate(firstOpen.visitDate)
  }
  const requestedPeople = typeof route.query.people === 'string' ? Number(route.query.people) : NaN
  if (!formLocked.value && Number.isInteger(requestedPeople) && requestedPeople >= 1 && requestedPeople <= 30) {
    form.visitorCount = requestedPeople
  }
}

async function load() {
  loadController?.abort()
  const controller = new AbortController()
  loadController = controller
  const prefetched = slots.value.length === 0 ? readPrefetchCache<Slot[]>('/appointment-slots') : undefined
  const cached = prefetched?.length ? prefetched : undefined
  loadError.value = ''
  if (cached) {
    applyLoadedSlots(cached)
    loading.value = false
  } else {
    loading.value = true
  }

  try {
    const result = await apiGet<Slot[]>('/appointment-slots', undefined, { signal: controller.signal })
    writePrefetchCache('/appointment-slots', result)
    if (controller.signal.aborted) return
    applyLoadedSlots(result)
  } catch (reason) {
    if (!cached && !controller.signal.aborted) loadError.value = bookingError(reason, 'load')
  } finally {
    if (loadController === controller) loading.value = false
  }
}

function previewRouteDate() {
  if (formLocked.value) return
  selectedDate.value = ''
  form.slotId = 0
  fieldErrors.slotId = ''
  mobileSummaryOpen.value = false
}

async function submit() {
  if (submitting.value || message.value || (!creationKey.value && !slotChoicesReady.value)) return
  normalizeVisitorCount()
  submitError.value = ''
  message.value = ''
  submitting.value = true
  await auth.initialize()
  if (!auth.loggedIn) {
    submitting.value = false
    saveAppointmentDraft(form, creationKey.value, draftOwnerId)
    if (auth.token && auth.initializationError) { submitError.value = auth.initializationError; return }
    await router.push({ path: '/login', query: { returnTo: '/appointment' } })
    return
  }
  fieldErrors.slotId = !creationKey.value && (!selectedSlot.value || selectedSlot.value.remainingPeople < form.visitorCount) ? (locale.value === 'en-US' ? 'Choose an available time.' : '请选择名额充足的参观时段。') : ''
  fieldErrors.contactName = !form.contactName.trim() ? (locale.value === 'en-US' ? 'Enter the contact name.' : '请填写联系人姓名。') : ''
  fieldErrors.contactPhone = !/^[+\d][\d\s()-]{5,19}$/.test(form.contactPhone) ? (locale.value === 'en-US' ? 'Enter a valid contact number.' : '请填写有效的联系电话。') : ''
  fieldErrors.contactEmail = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail) ? (locale.value === 'en-US' ? 'Enter a valid email address.' : '请填写有效的邮箱地址。') : ''
  if (Object.values(fieldErrors).some(Boolean)) { submitting.value = false; return }
  try {
    const key = creationKey.value ?? crypto.randomUUID()
    creationKey.value = key
    const token = auth.token
    const payload = { ...form }
    const created = await apiRequest<CreatedAppointment>('/appointments', 'POST', payload, token, { 'Idempotency-Key': key })
    if (auth.token !== token) return
    Object.assign(form, payload)
    message.value = pageCopy.value.success
    bookingNo.value = created.appointmentNo
    bookingVerifyCode.value = created.verificationCode ?? ''
    creationKey.value = null
    clearAppointmentDraft()
    mobileSummaryOpen.value = false
    if (selectedSlot.value) {
      stampingSeal.value = true
      const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)
      const reducedMotion = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (isJsdom || reducedMotion) {
        passModalOpen.value = true
      } else {
        if (stampRevealTimer) clearTimeout(stampRevealTimer)
        stampRevealTimer = setTimeout(() => {
          passModalOpen.value = true
          stampRevealTimer = undefined
        }, 360)
      }
    }
  } catch (reason) {
    submitError.value = bookingError(reason, 'submit')
    if (reason instanceof ApiRequestError && reason.status >= 400 && reason.status < 500 && reason.status !== 408) {
      creationKey.value = null
      if (reason.status === 409) await load()
    } else {
      submitError.value = locale.value === 'en-US' ? 'The booking result is not confirmed. Retry to check the same booking before changing its details.' : '暂未确认预约结果。请重试核对本次预约，再修改预约信息。'
    }
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  mobileDateQuery?.addEventListener('change', syncMobileDatePicker)
  setupEntrance()
  if (typeof route.query.date === 'string' && isPublicSlotDate(route.query.date)) previewRouteDate()
  await load()
  await auth.initialize()
  if (auth.user) { form.contactName ||= auth.user.nickname; form.contactEmail ||= auth.user.email }
})

const calendarRange = computed(() => {
  const start = todayIso.value.replaceAll('-', '/')
  const end = windowEndIso.value.replaceAll('-', '/')
  return `${start} – ${end}`
})
const insufficientCapacity = computed(() => Boolean(selectedSlot.value && selectedSlot.value.remainingPeople < form.visitorCount && !formLocked.value))

function bookingScope(selector: string): HTMLElement[] {
  const scope = root.value
  if (!scope) return []
  return [...scope.querySelectorAll<HTMLElement>(selector)]
}

function canAnimateBookingMotion(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  if (document.documentElement.dataset.motionTier === 'static') return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function setupEntrance() {
  celebratedStep = bookingStep.value
}

async function revealTimes() {
  if (!canAnimateBookingMotion()) return
  await nextTick()
  const times = bookingScope('[data-motion="appointment-time"]')
  times.forEach((el, index) => {
    if (typeof el.animate !== 'function') return
    el.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 240, delay: Math.min(index * 28, 120), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
    )
  })
}

async function celebrateStep(step: number) {
  if (step <= celebratedStep) return
  celebratedStep = step
  if (!canAnimateBookingMotion()) return
  await nextTick()
  const markers = bookingScope(`[data-motion="appointment-step"]:nth-child(${Math.min(step, 4)}) .appointment-progress__number`)
  markers.forEach((el) => {
    if (typeof el.animate !== 'function') return
    el.animate(
      [{ transform: 'scale(0.82)' }, { transform: 'scale(1)' }],
      { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  })
}

async function revealResult() {
  if (!canAnimateBookingMotion()) return
  await nextTick()
  const panel = bookingScope('.appointment-result')[0]
    ?? document.querySelector<HTMLElement>('.appointment-result')
  if (!panel || typeof panel.animate !== 'function') return
  panel.animate(
    [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
    { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  )
}

async function pulseSelection() {
  if (!canAnimateBookingMotion()) return
  await nextTick()
  const current = bookingScope('[data-motion="appointment-summary-value"]')
  current.forEach((el) => {
    if (typeof el.animate !== 'function') return
    el.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
  })
}

const issuedPass = computed(() => {
  if (!message.value || !bookingNo.value || !selectedSlot.value) return null
  return {
    appointmentNo: bookingNo.value,
    verificationCode: bookingVerifyCode.value,
    visitDate: selectedSlot.value.visitDate,
    startTime: selectedSlot.value.startTime,
    endTime: selectedSlot.value.endTime,
    visitorCount: form.visitorCount,
    contactName: form.contactName,
    status: 'PENDING' as const,
  }
})

const passModalCopy = computed(() => getAppointmentPassModalCopy(locale.value))

function reopenPass(event: MouseEvent) {
  passReturnFocus = event.currentTarget as HTMLElement
  passModalOpen.value = true
}

function restorePassFocus() {
  if (passModalOpen.value) return
  // The confirmation button no longer exists after a successful mobile booking.
  const opener = passReturnFocus
  passReturnFocus = null
  const target = opener?.getClientRects().length ? opener : passReopenButton.value
  target?.focus()
}

watch(selectedDate, () => { void revealTimes() })
watch(() => route.query.date, () => {
  previewRouteDate()
  void load()
})
watch(bookingStep, (step) => { void celebrateStep(step) })
watch(message, (text) => { if (text) void revealResult() })
watch([() => form.slotId, () => form.visitorCount], () => { void pulseSelection() })

onBeforeUnmount(() => {
  if (stampRevealTimer) clearTimeout(stampRevealTimer)
  passModalRef.value?.closeModal()
  mobileDateQuery?.removeEventListener('change', syncMobileDatePicker)
  loadController?.abort()
  if (!message.value && !auth.sessionExpired && (auth.user?.id ?? null) === draftOwnerId) saveAppointmentDraft(form, creationKey.value, draftOwnerId)
})
</script>

<template>
  <section ref="root" class="booking-page appointment-workbench" data-motion-page="appointment">
    <header class="appointment-heading" data-motion="appointment-intro">
      <PointerDotField variant="heading" />
      <div class="appointment-heading__copy">
        <p class="eyebrow">{{ workbenchCopy.eyebrow }}</p>
        <h1>{{ bookingTitle }}</h1>
        <p class="appointment-heading__intro">{{ bookingIntro }}</p>
      </div>
      <RouterLink class="appointment-account-link" to="/profile">
        <MuseumIcon name="tickets" />
        <span>{{ workbenchCopy.myBookings }}</span>
        <MuseumIcon name="arrow-right" />
      </RouterLink>
    </header>

    <div class="appointment-layout">
      <section class="appointment-main" data-motion="appointment-workbench">
        <!-- Minimal Horizontal Step Track -->
        <ol class="appointment-progress" :aria-label="pageCopy.progress">
          <li
            v-for="(label, index) in (mobileDatePicker ? pageCopy.mobileSteps : pageCopy.steps)"
            :key="index"
            data-motion="appointment-step"
            :class="{ active: bookingStep >= index + 1, current: bookingStep === index + 1 }"
            :aria-current="bookingStep === index + 1 ? 'step' : undefined"
          >
            <span class="appointment-progress__number font-mono">
              <MuseumIcon v-if="bookingStep > index + 1" name="check" />
              <template v-else>{{ index + 1 }}</template>
            </span>
            <span class="appointment-progress__label">{{ label }}</span>
          </li>
        </ol>

        <div v-if="message" class="appointment-result" data-motion="appointment-result" role="status">
          <MuseumIcon name="circle-check" />
          <div>
            <h2>{{ workbenchCopy.submitted }}</h2>
            <p>{{ message }}</p>
            <p class="font-mono">{{ locale === 'en-US' ? 'Booking No.' : '预约编号' }}：{{ bookingNo }}</p>
            <div class="appointment-result__actions">
              <button
                v-if="issuedPass"
                ref="passReopenButton"
                type="button"
                class="appointment-result__pass-btn"
                data-testid="reopen-museum-pass"
                @click="reopenPass"
              >
                <MuseumIcon name="tickets" />{{ passModalCopy.reopen }}
              </button>
              <RouterLink v-if="!passModalOpen" class="appointment-result__link" to="/profile">
                {{ passModalCopy.viewBookings }}<MuseumIcon name="arrow-right" />
              </RouterLink>
            </div>
          </div>
        </div>

        <MuseumPassCard v-if="issuedPass" :pass="issuedPass" />

        <InlineStatus v-if="fieldErrors.slotId" id="booking-slot-error" kind="error" :message="fieldErrors.slotId" />
        <FluidButton v-if="creationKey" data-recover-booking block :disabled="submitting" :loading="submitting" @click="submit()">
          <MuseumIcon name="refresh" />{{ locale === 'en-US' ? 'Check booking result' : '核对预约结果' }}
        </FluidButton>
        <InlineStatus v-if="submitError && !mobileSummaryOpen" data-submit-error kind="error" :message="submitError" />

        <!-- Step 01: Full-Year (365-day) Monthly Calendar Grid -->
        <section class="appointment-section" aria-labelledby="appointment-date-title" :aria-busy="loading">
          <header class="appointment-section__heading">
            <h2 id="appointment-date-title"><span class="font-mono">01</span>{{ workbenchCopy.dateTitle }}</h2>
            <span class="appointment-window">{{ workbenchCopy.window }}</span>
          </header>
          <div class="appointment-calendar-heading">
            <span><MuseumIcon name="calendar" />{{ calendarRange }}</span>
            <span class="appointment-legend">
              <i aria-hidden="true"></i>{{ pageCopy.available }}
              <span v-if="slotChoicesReady" class="appointment-legend__count font-mono">· {{ workbenchCopy.monthOpenSummary }} {{ activeMonthOpenCount }}</span>
              <span v-else-if="loadError" class="appointment-legend__count font-mono">· {{ workbenchCopy.monthOpenSummary }} --</span>
            </span>
          </div>

          <div class="appointment-month-nav" role="group" :aria-label="workbenchCopy.monthSelectAria">
            <button
              type="button"
              class="appointment-month-btn"
              data-testid="calendar-prev-month"
              :disabled="!canPrevMonth"
              :aria-label="workbenchCopy.prevMonth"
              @click="stepMonth(-1)"
            >
              <MuseumIcon name="arrow-left" /><span>{{ workbenchCopy.prevMonth }}</span>
            </button>
            <div class="appointment-month-select-wrap">
              <select
                v-model="activeMonth"
                class="appointment-month-select"
                data-testid="calendar-month-select"
                :aria-label="workbenchCopy.monthSelectAria"
              >
                <option v-for="m in availableMonths" :key="m.value" :value="m.value">
                  {{ m.label }}
                </option>
              </select>
              <button
                v-if="activeMonth !== todayMonth"
                type="button"
                class="appointment-month-today"
                data-testid="calendar-today-month"
                @click="jumpToTodayMonth"
              >
                {{ workbenchCopy.backToTodayMonth }}
              </button>
            </div>
            <button
              type="button"
              class="appointment-month-btn"
              data-testid="calendar-next-month"
              :disabled="!canNextMonth"
              :aria-label="workbenchCopy.nextMonth"
              @click="stepMonth(1)"
            >
              <span>{{ workbenchCopy.nextMonth }}</span><MuseumIcon name="arrow-right" />
            </button>
          </div>

          <div v-if="loading" class="appointment-calendar-loading" role="status" :aria-label="t.booking.loading">
            <span v-for="day in 35" :key="day"></span>
          </div>
          <div v-else-if="loadError" class="appointment-empty" role="alert">
            <MuseumIcon name="info-filled" />
            <p>{{ loadError }}</p>
            <FluidButton variant="secondary" @click="load"><MuseumIcon name="refresh" />{{ pageCopy.retry }}</FluidButton>
          </div>
          <template v-else>
            <div v-if="!activeMonthOpenCount" class="appointment-empty">
              <MuseumIcon name="info-filled" />
              <p role="status">{{ nearestAvailableDate ? workbenchCopy.emptyMonth : workbenchCopy.emptyWindow }}</p>
              <FluidButton v-if="nearestAvailableDate" type="button" variant="secondary" @click="showNearestDate">
                {{ workbenchCopy.nearestDate }}：{{ nearestAvailableDate }}
              </FluidButton>
              <FluidButton v-else type="button" variant="secondary" @click="load">
                <MuseumIcon name="refresh" />{{ pageCopy.retry }}
              </FluidButton>
            </div>
            <div class="appointment-weekdays" aria-hidden="true">
              <span v-for="head in weekdayHeaders" :key="head">{{ head }}</span>
            </div>
            <div class="appointment-dates" role="group" :aria-label="`${pageCopy.chooseDate} (${activeMonthLabel})`">
              <span
                v-for="pad in monthLeadingEmpty"
                :key="`pad-${activeMonth}-${pad}`"
                class="appointment-day-pad"
                aria-hidden="true"
              ></span>
              <button
                v-for="day in dateDays"
                :key="day.iso"
                class="appointment-day"
                :data-visit-date="day.iso"
                data-motion="appointment-day"
                :class="{
                  active: selectedDate === day.iso,
                  'is-full': day.full,
                  'is-available': day.available,
                  'is-past': day.isPast,
                  'is-today': day.isToday,
                  'is-monday-closed': day.isMonday && day.inWindow && !day.available && !day.full,
                }"
                :disabled="formLocked || !day.available"
                :aria-pressed="selectedDate === day.iso"
                :aria-label="`${pageCopy.chooseDate}: ${day.iso}, ${calendarDayStatus(day)}`"
                :title="calendarDayTitle(day)"
                type="button"
                @click="selectDate(day.iso)"
              >
                <strong class="font-mono">{{ day.day }}</strong>
                <span class="appointment-day__weekday" aria-hidden="true">{{ day.weekday }}</span>
                <span class="appointment-day__status">{{ calendarDayStatus(day) }}</span>
                <span v-if="day.available" class="appointment-day__meter" aria-hidden="true">
                  <i :style="{ width: `${Math.max(18, Math.round(day.capacityRatio * 100))}%` }"></i>
                </span>
                <MuseumIcon v-if="selectedDate === day.iso" name="check" class="appointment-day__check" />
              </button>
            </div>
          </template>
        </section>

        <!-- Step 02: Time Slot Cards -->
        <section class="appointment-section appointment-time-section" aria-labelledby="appointment-time-title">
          <header class="appointment-section__heading">
            <h2 id="appointment-time-title"><span class="font-mono">02</span>{{ workbenchCopy.timeTitle }}</h2>
            <span v-if="selectedDate" class="appointment-selected-date font-mono">{{ selectedDate }}</span>
          </header>
          <div v-if="slotChoicesReady && selectedDate && filteredSlots.length" class="appointment-times" role="group" :aria-label="workbenchCopy.timeTitle">
            <button
              v-for="slot in filteredSlots"
              :key="slot.id"
              class="appointment-time"
              data-motion="appointment-time"
              :class="{ active: form.slotId === slot.id }"
              type="button"
              :disabled="formLocked || slot.remainingPeople <= 0"
              :aria-pressed="form.slotId === slot.id"
              :aria-label="`${slot.startTime.slice(0,5)} – ${slot.endTime.slice(0,5)}, ${slot.remainingPeople > 0 ? `${t.booking.remaining} ${slot.remainingPeople} ${t.booking.people}` : pageCopy.full}`"
              @click="selectSlot(slot.id)"
            >
              <span class="appointment-time__radio" aria-hidden="true"><MuseumIcon v-if="form.slotId === slot.id" name="check" /></span>
              <span class="appointment-time__info">
                <strong class="font-mono">{{ slot.startTime.slice(0,5) }} – {{ slot.endTime.slice(0,5) }}</strong>
                <small>{{ slot.remainingPeople > 0 ? `${t.booking.remaining} ${slot.remainingPeople} ${t.booking.people}` : pageCopy.full }}</small>
                <span class="appointment-time__bar" aria-hidden="true"><i :style="{ width: `${Math.min(100, Math.max(8, Math.round((slot.remainingPeople / 30) * 100)))}%` }"></i></span>
              </span>
            </button>
          </div>
          <div v-else-if="slotChoicesReady" class="appointment-time-empty">
            <MuseumIcon name="clock" />
            <span>{{ selectedDate ? workbenchCopy.noTimes : workbenchCopy.noDate }}</span>
          </div>
          <div v-if="guideStore" class="appointment-guide-actions">
            <FluidButton variant="secondary" size="sm" @click="guideStore.openGuide($event.currentTarget as HTMLElement, locale === 'en-US' ? 'Which appointment slots are open in the next 3 days?' : '最近三天还有哪些可预约时段？')">
              {{ locale === 'en-US' ? 'Ask Luosheng about open slots' : '问洛笙查可约时段' }}
            </FluidButton>
          </div>
        </section>

        <!-- Step 03: Contact Details -->
        <form v-if="!mobileDatePicker" class="appointment-details" @submit.prevent="submit">
          <section class="appointment-section" aria-labelledby="appointment-contact-title">
            <header class="appointment-section__heading">
              <h2 id="appointment-contact-title"><span class="font-mono">03</span>{{ pageCopy.contactDetails }}</h2>
            </header>
            <div class="appointment-party">
              <div>
                <label for="appointment-visitors">{{ pageCopy.visitors }}</label>
                <p>{{ workbenchCopy.partyNote }}</p>
              </div>
              <div class="appointment-quantity">
                <button type="button" :aria-label="pageCopy.decreaseVisitors" :disabled="formLocked || form.visitorCount <= minimumVisitorCount" @click="adjustVisitorCount(-1)"><MuseumIcon name="minus" /></button>
                <input id="appointment-visitors" class="visitor-stepper__input font-mono" v-model.number="form.visitorCount" :disabled="formLocked" type="number" :min="minimumVisitorCount" :max="maximumVisitorCount" :aria-label="pageCopy.visitors" required @blur="normalizeVisitorCount" />
                <button type="button" :aria-label="pageCopy.increaseVisitors" :disabled="formLocked || form.visitorCount >= maximumVisitorCount" @click="adjustVisitorCount(1)"><MuseumIcon name="plus" /></button>
              </div>
            </div>
            <p v-if="insufficientCapacity" class="appointment-field-error" role="status">{{ workbenchCopy.shortage }}</p>
            <AppointmentContactFields v-model:contact-name="form.contactName" v-model:contact-phone="form.contactPhone" v-model:contact-email="form.contactEmail" v-model:notes="form.notes" :locked="formLocked" :errors="fieldErrors" />
          </section>
          <p v-if="!auth.loggedIn" class="appointment-auth-note">
            {{ locale === 'en-US'
              ? 'Sign in or register on submit — your selected slot and contact details stay saved.'
              : '提交时需登录访客账号；登录后将自动回到本页，已选时段与联系人信息会自动保留。' }}
          </p>
          <div class="appointment-submit">
            <FluidButton type="submit" size="lg" :disabled="!form.slotId || (!slotChoicesReady && !creationKey) || submitting || Boolean(message)" :loading="submitting">
              {{ pageCopy.confirm }}<MuseumIcon name="arrow-right" />
            </FluidButton>
          </div>
          <p class="appointment-privacy">{{ pageCopy.privacy }}</p>
        </form>

        <div
          v-else
          class="appointment-mobile-action"
          :class="{ 'has-selection': Boolean(selectedSlot), 'is-submitted': Boolean(message) }"
        >
          <div class="appointment-mobile-action__summary">
            <template v-if="selectedSlot">
              <span class="appointment-mobile-action__date font-mono">{{ selectedSlot.visitDate.slice(5) }} · {{ selectedSlot.startTime.slice(0,5) }}–{{ selectedSlot.endTime.slice(0,5) }}</span>
              <span class="appointment-mobile-action__meta">{{ form.visitorCount }} {{ pageCopy.peopleUnit }} · {{ message ? workbenchCopy.submitted : workbenchCopy.selected }}</span>
            </template>
            <span v-else class="appointment-mobile-action__placeholder">{{ workbenchCopy.noDate }}</span>
          </div>
          <FluidButton
            ref="mobileBookingTrigger"
            size="md"
            :disabled="!slotChoicesReady || !selectedSlot || Boolean(message)"
            @click="mobileSummarySnapPoint = 'full'; mobileSummaryOpen = true"
          >
            {{ pageCopy.fill }}<MuseumIcon name="arrow-right" />
          </FluidButton>
        </div>
      </section>

      <!-- Right Highlight: Real-Time Electronic Museum Pass with Ticket Perforation -->
      <aside class="appointment-aside" data-motion="appointment-aside" :aria-label="workbenchCopy.summary">
        <div class="museum-pass" :class="{ 'is-issued': Boolean(message), 'is-selected': Boolean(selectedSlot) }">
          <AppointmentVenueInfo
            :venue-media="venueMedia"
            :museum-alt="pageCopy.museumAlt"
            :concept-label="workbenchCopy.concept"
            :pass-label="workbenchCopy.passLabel"
            :museum-name="pageCopy.museum"
            :address="pageCopy.address"
            :duration="pageCopy.duration"
            :arrival="pageCopy.arrival"
          />

          <!-- Semicircle Cutout + Dashed Ticket Perforation -->
          <div class="pass-perforation" aria-hidden="true">
            <span class="pass-perforation__notch pass-perforation__notch--left"></span>
            <span class="pass-perforation__line"></span>
            <span class="pass-perforation__notch pass-perforation__notch--right"></span>
          </div>

          <!-- Live Typeset Rice-Paper Ticket Stub (待钤印宣纸活字副券母版) -->
          <section class="appointment-summary" data-testid="live-typeset-stub" :class="{ 'has-selection': selectedSlot, 'is-stamped': Boolean(message) || stampingSeal }" aria-labelledby="appointment-summary-title">
            <header class="pass-stub__header">
              <div class="pass-stub__title-group">
                <h2 id="appointment-summary-title">{{ workbenchCopy.summary }}</h2>
                <span
                  v-if="!message && selectedSlot"
                  class="pass-seal"
                  :class="{ 'is-selected': true }"
                >
                  {{ workbenchCopy.selected }}
                </span>
              </div>
              <span
                class="pass-cinnabar-seal"
                data-testid="pass-cinnabar-seal"
                :class="{ 'is-stamped': Boolean(message) || stampingSeal }"
                aria-hidden="true"
              >
                {{ Boolean(message) || stampingSeal ? workbenchCopy.stampedSeal : workbenchCopy.unstampedSeal }}
              </span>
            </header>

            <dl class="pass-stub__grid">
              <div :class="{ 'is-typeset': Boolean(selectedSlot) }">
                <dt><MuseumIcon name="calendar" />{{ pageCopy.date }}</dt>
                <dd class="font-mono pass-stub__lead" data-motion="appointment-summary-value">{{ selectedSlot?.visitDate || pageCopy.datePending }}</dd>
              </div>
              <div :class="{ 'is-typeset': Boolean(selectedSlot) }">
                <dt><MuseumIcon name="clock" />{{ pageCopy.time }}</dt>
                <dd class="font-mono pass-stub__lead" data-motion="appointment-summary-value">{{ selectedSlot ? `${selectedSlot.startTime.slice(0,5)} – ${selectedSlot.endTime.slice(0,5)}` : pageCopy.timePending }}</dd>
              </div>
              <div class="is-typeset">
                <dt><MuseumIcon name="user" />{{ pageCopy.visitors }}</dt>
                <dd class="font-mono pass-stub__lead" data-motion="appointment-summary-value">{{ form.visitorCount }} {{ pageCopy.peopleUnit }}</dd>
              </div>
              <div :class="{ 'is-typeset': Boolean(form.contactName.trim()) }">
                <dt><MuseumIcon name="tickets" />{{ workbenchCopy.contactSlot }}</dt>
                <dd class="pass-stub__lead">{{ form.contactName.trim() || workbenchCopy.contactPending }}</dd>
              </div>
            </dl>

            <div v-if="bookingNo" class="pass-stub__code">
              <span>{{ locale === 'en-US' ? 'PASS NO.' : '凭证编号' }}</span>
              <strong class="font-mono">{{ bookingNo }}</strong>
              <button
                v-if="issuedPass"
                type="button"
                class="pass-stub__open-btn"
                  @click="reopenPass"
              >
                <MuseumIcon name="tickets" />{{ passModalCopy.reopen }}
              </button>
            </div>
          </section>
        </div>

        <section class="appointment-notice" aria-labelledby="appointment-notice-title">
          <h2 id="appointment-notice-title">{{ workbenchCopy.visitInfo }}</h2>
          <p>{{ workbenchCopy.reviewNote }}</p>
          <p>{{ workbenchCopy.cancelNote }}</p>
        </section>
      </aside>
    </div>

    <BottomSheet v-if="mobileSummaryOpen" :open="mobileSummaryOpen" :title="pageCopy.details" panel-class="appointment-bottom-sheet appointment-refined-sheet" :snap-point="mobileSummarySnapPoint" @close="closeMobileSummary" @update:snap-point="mobileSummarySnapPoint = $event">
      <div v-if="message" class="appointment-result" data-motion="appointment-result" role="status">
        <MuseumIcon name="circle-check" />
        <div>
          <h2>{{ workbenchCopy.submitted }}</h2>
          <p>{{ message }}</p>
          <p class="font-mono">{{ bookingNo }}</p>
          <RouterLink v-if="!passModalOpen" to="/profile">{{ passModalCopy.viewBookings }}<MuseumIcon name="arrow-right" /></RouterLink>
        </div>
      </div>
      <InlineStatus v-if="submitError" data-submit-error kind="error" :message="submitError" />
      <form class="appointment-details" @submit.prevent="submit">
        <p v-if="selectedSlot" class="appointment-sheet-date font-mono"><MuseumIcon name="calendar" />{{ selectedSlot.visitDate }} · {{ selectedSlot.startTime.slice(0,5) }} – {{ selectedSlot.endTime.slice(0,5) }}</p>
        <div class="appointment-party">
          <div><label for="appointment-mobile-visitors">{{ pageCopy.visitors }}</label><p>{{ workbenchCopy.partyNote }}</p></div>
          <div class="appointment-quantity">
            <button type="button" :aria-label="pageCopy.decreaseVisitors" :disabled="formLocked || form.visitorCount <= minimumVisitorCount" @click="adjustVisitorCount(-1)"><MuseumIcon name="minus" /></button>
            <input id="appointment-mobile-visitors" class="visitor-stepper__input font-mono" v-model.number="form.visitorCount" :disabled="formLocked" type="number" :min="minimumVisitorCount" :max="maximumVisitorCount" :aria-label="pageCopy.visitors" required @blur="normalizeVisitorCount" />
            <button type="button" :aria-label="pageCopy.increaseVisitors" :disabled="formLocked || form.visitorCount >= maximumVisitorCount" @click="adjustVisitorCount(1)"><MuseumIcon name="plus" /></button>
          </div>
        </div>
        <p v-if="insufficientCapacity" class="appointment-field-error" role="status">{{ workbenchCopy.shortage }}</p>
        <AppointmentContactFields v-model:contact-name="form.contactName" v-model:contact-phone="form.contactPhone" v-model:contact-email="form.contactEmail" v-model:notes="form.notes" :locked="formLocked" :errors="fieldErrors" />
        <p v-if="!auth.loggedIn" class="appointment-auth-note">
          {{ locale === 'en-US'
            ? 'Sign in or register on submit — your selected slot and contact details stay saved.'
            : '提交时需登录访客账号；登录后将自动回到本页，已选时段与联系人信息会自动保留。' }}
        </p>
        <FluidButton type="submit" block size="lg" :disabled="!form.slotId || (!slotChoicesReady && !creationKey) || submitting || Boolean(message)" :loading="submitting">{{ pageCopy.confirm }}<MuseumIcon name="arrow-right" /></FluidButton>
        <p class="appointment-privacy">{{ pageCopy.privacy }}</p>
      </form>
    </BottomSheet>

    <AppointmentPassModal
      ref="passModalRef"
      :open="passModalOpen"
      :pass="issuedPass"
      :message="message"
      :copy="passModalCopy"
      @close="passModalOpen = false"
      @closed="restorePassFocus"
    />
  </section>
</template>

<style scoped src="../styles/routes/appointment.css"></style>
