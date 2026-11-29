import { ApiRequestError } from './api'

export interface AppointmentSlot {
  id: number
  visitDate: string
  startTime: string
  endTime: string
  remainingPeople: number
}

export interface CalendarDay {
  iso: string
  day: string
  weekday: string
  inWindow: boolean
  isPast: boolean
  isToday: boolean
  available: boolean
  full: boolean
  isMonday: boolean
  remainingTotal: number
  capacityRatio: number
}

export interface CalendarMonthOption {
  value: string
  label: string
}

export interface CreatedAppointment {
  appointmentNo: string
  verificationCode?: string
}

export const MINIMUM_VISITOR_COUNT = 1
export const MAXIMUM_VISITOR_COUNT = 30

export function clampVisitorCount(value: number) {
  if (!Number.isFinite(value)) return MINIMUM_VISITOR_COUNT
  return Math.min(MAXIMUM_VISITOR_COUNT, Math.max(MINIMUM_VISITOR_COUNT, Math.trunc(value)))
}

export function buildAvailableMonths(todayMonth: string, windowEndIso: string, locale: string): CalendarMonthOption[] {
  const end = windowEndIso.slice(0, 7)
  const [startYear, startMon] = todayMonth.split('-').map(Number)
  const [endYear, endMon] = end.split('-').map(Number)
  const result: CalendarMonthOption[] = []
  let y = startYear!
  let m = startMon!
  while (y < endYear! || (y === endYear! && m <= endMon!)) {
    const value = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`
    const label = locale === 'en-US'
      ? new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
      : `${y} 年 ${m} 月`
    result.push({ value, label })
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return result
}

export function getMonthLeadingEmpty(activeMonth: string): number {
  const [y, m] = activeMonth.split('-').map(Number)
  if (!y || !m) return 0
  const firstUtcDay = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  return (firstUtcDay + 6) % 7
}

export function getWeekdayHeaders(locale: string): string[] {
  return locale === 'en-US'
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['一', '二', '三', '四', '五', '六', '日']
}

export function buildCalendarDays(
  slots: AppointmentSlot[],
  activeMonth: string,
  todayIso: string,
  windowEndIso: string,
  locale: string,
): CalendarDay[] {
  const remainingByDate = new Map<string, number>()
  const scheduled = new Set<string>()
  for (const slot of slots) {
    scheduled.add(slot.visitDate)
    remainingByDate.set(slot.visitDate, (remainingByDate.get(slot.visitDate) ?? 0) + Math.max(0, slot.remainingPeople))
  }
  const [y, m] = activeMonth.split('-').map(Number)
  if (!y || !m) return []
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const weekdaysZh = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

  return Array.from({ length: daysInMonth }, (_, index) => {
    const value = new Date(Date.UTC(y, m - 1, index + 1))
    const iso = value.toISOString().slice(0, 10)
    const isPast = iso < todayIso
    const inWindow = iso >= todayIso && iso <= windowEndIso
    const remainingTotal = inWindow ? (remainingByDate.get(iso) ?? 0) : 0
    const isAvailable = inWindow && remainingTotal > 0
    return {
      iso,
      day: String(value.getUTCDate()).padStart(2, '0'),
      weekday: locale === 'en-US'
        ? value.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
        : weekdaysZh[value.getUTCDay()]!,
      inWindow,
      isPast,
      isToday: iso === todayIso,
      available: isAvailable,
      full: inWindow && scheduled.has(iso) && !isAvailable,
      isMonday: value.getUTCDay() === 1,
      remainingTotal,
      capacityRatio: Math.min(1, remainingTotal / 120),
    }
  })
}

export function bookingErrorText(
  reason: unknown,
  type: 'load' | 'submit',
  locale: string,
  bookingMessages: {
    loadError: string
    submitError: string
    loginRequired: string
    pastDate: string
    noCapacity: string
    slotUnavailable: string
    invalidForm: string
  },
): string {
  if (!(reason instanceof ApiRequestError)) {
    return type === 'load' ? bookingMessages.loadError : bookingMessages.submitError
  }
  if (reason.status === 401) return bookingMessages.loginRequired
  if (reason.status === 409) {
    if (reason.code === 'APPOINTMENT_OUTSIDE_OPEN_WINDOW') {
      return locale === 'en-US' ? 'Bookings are open for the next 365 days only.' : '预约仅开放未来 365 天内的时段。'
    }
    if (reason.code === 'DUPLICATE_ACTIVE_APPOINTMENT') {
      return locale === 'en-US' ? 'You already have this time slot booked.' : '你已经预约过这个参观时段。'
    }
    if (reason.message.includes('日期')) return bookingMessages.pastDate
    if (reason.message.includes('名额')) return bookingMessages.noCapacity
    if (reason.message.includes('时段')) return bookingMessages.slotUnavailable
    if (reason.message.includes('已预约')) {
      return locale === 'en-US' ? 'You already have this time slot booked.' : '你已经预约过这个参观时段。'
    }
  }
  if (reason.status === 422) return bookingMessages.invalidForm
  return type === 'load' ? bookingMessages.loadError : bookingMessages.submitError
}

export function getAppointmentWorkbenchCopy(locale: string) {
  return locale === 'zh-CN' ? {
    eyebrow: 'MUSEUM PASS · 入馆预约',
    myBookings: '我的预约',
    dateTitle: '选择参观日期',
    window: '可查询未来 365 天',
    emptyWindow: '目前没有可预约的时段，请稍后再查。',
    emptyMonth: '本月没有可预约的时段。',
    nearestDate: '查看最近可约日期',
    closed: '未开放',
    mondayClosed: '周一闭馆',
    pastDay: '已过',
    prevMonth: '上月',
    nextMonth: '下月',
    backToTodayMonth: '回本月',
    monthSelectAria: '选择预约月份',
    monthOpenSummary: '本月可约',
    timeTitle: '选择入馆时段',
    noDate: '尚未选择参观日期',
    noTimes: '当日暂无可预约时段',
    partyNote: '每次预约 1–30 人',
    passLabel: '河洛电子入馆凭证 · 宣纸活字副券母版',
    summary: '本次参观副券',
    pending: '待钤印',
    selected: '待钤印',
    submitted: '已钤印签发',
    unstampedSeal: '待钤\n朱印',
    stampedSeal: '河洛\n验讫',
    contactSlot: '预约人',
    contactPending: '待排入铅字',
    concept: '场馆建筑实景图',
    visitInfo: '参观须知',
    reviewNote: '提交后由管理员确认，请留意预约邮箱。',
    cancelNote: '如需取消，请至少提前 2 小时在个人中心办理。',
    shortage: '当前时段余量不足，请减少人数或选择其他时段。',
  } : {
    eyebrow: 'MUSEUM PASS · VISIT BOOKING',
    myBookings: 'My bookings',
    dateTitle: 'Choose your visit date',
    window: 'Check the next 365 days',
    emptyWindow: 'No visit times are available right now. Check again later.',
    emptyMonth: 'No visit times are available this month.',
    nearestDate: 'Go to the next available date',
    closed: 'Closed',
    mondayClosed: 'Closed Mon',
    pastDay: 'Past',
    prevMonth: 'Prev',
    nextMonth: 'Next',
    backToTodayMonth: 'This month',
    monthSelectAria: 'Choose booking month',
    monthOpenSummary: 'Open this month',
    timeTitle: 'Choose an entry time',
    noDate: 'No visit date selected',
    noTimes: 'No entry times for this date',
    partyNote: '1–30 visitors per booking',
    passLabel: 'ELECTRONIC MUSEUM PASS · LIVE TYPESET MASTER',
    summary: 'Typeset pass stub',
    pending: 'Unstamped',
    selected: 'Ready to stamp',
    submitted: 'Stamped & Issued',
    unstampedSeal: 'DRAFT\nSEAL',
    stampedSeal: 'HELUO\nSTAMP',
    contactSlot: 'Visitor',
    contactPending: 'Awaiting name',
    concept: 'Heluo Pavilion Architecture',
    visitInfo: 'Before your visit',
    reviewNote: 'Bookings are reviewed by our team. Confirmation is sent to your booking email.',
    cancelNote: 'You can cancel from your account at least 2 hours before your visit starts.',
    shortage: 'This time has fewer places than your group needs. Reduce the group size or choose another time.',
  }
}

export function getAppointmentPageCopy(locale: string) {
  return locale === 'zh-CN' ? {
    progress: '预约进度',
    steps: ['选择日期', '选择时段', '填写信息', '确认预约'],
    mobileSteps: ['选择日期', '选择时段', '填写信息', '确认预约'],
    chooseDate: '选择日期',
    available: '可预约',
    unavailable: '暂无可预约时段',
    full: '已约满',
    retry: '重新加载',
    fill: '填写预约信息',
    museumAlt: '河洛数字博物馆建筑概念图',
    museum: '河洛数字博物馆',
    address: '河南省洛阳市洛龙区开元大道与学府街交叉口',
    duration: '建议时长 60–90 分钟',
    arrival: '提前 15 分钟到达',
    details: '预约信息',
    date: '参观日期',
    datePending: '请选择日期',
    time: '入馆时段',
    timePending: '请选择时段',
    visitors: '同行人数',
    peopleUnit: '人',
    decreaseVisitors: '减少参与人数',
    increaseVisitors: '增加参与人数',
    contactDetails: '联系人信息',
    confirm: '确认预约',
    privacy: '信息仅用于预约联系，我们将严格保护您的隐私安全。',
    success: '预约已提交，管理员确认后会向联系人邮箱发送通知。',
  } : {
    progress: 'Booking progress',
    steps: ['Choose date', 'Choose time', 'Your details', 'Confirm'],
    mobileSteps: ['Date', 'Time', 'Details', 'Confirm'],
    chooseDate: 'Choose a date',
    available: 'Available',
    unavailable: 'No available times',
    full: 'Fully booked',
    retry: 'Retry',
    fill: 'Enter booking details',
    museumAlt: 'Concept view of Heluo Digital Museum',
    museum: 'Heluo Digital Museum',
    address: 'Kaiyuan Avenue & Xuefu Street, Luolong District, Luoyang',
    duration: 'Suggested visit: 60–90 minutes',
    arrival: 'Please arrive 15 minutes early',
    details: 'Booking details',
    date: 'Visit date',
    datePending: 'Select date',
    time: 'Entry time',
    timePending: 'Select time',
    visitors: 'Visitors',
    peopleUnit: 'people',
    decreaseVisitors: 'Decrease visitor count',
    increaseVisitors: 'Increase visitor count',
    contactDetails: 'Contact details',
    confirm: 'Confirm booking',
    privacy: 'Your details are used only to manage this booking and are kept private.',
    success: 'Your booking has been submitted. A confirmation will be sent to the contact email after review.',
  }
}

export function getAppointmentPassModalCopy(locale: string) {
  return locale === 'en-US' ? {
    eyebrow: 'HELUO KEEPSAKE · ADMISSION PASS ISSUED',
    title: 'Your collector’s museum pass is ready',
    hint: 'Saved automatically under Account › My Bookings. Switch keepsake plates or export as a high-res PNG anytime.',
    viewBookings: 'View my bookings',
    reopen: 'Open keepsake pass',
    stayHere: 'Stay on this page',
    closeAria: 'Close museum pass dialog',
  } : {
    eyebrow: '河洛礼遇 · 入馆纪念票根已签发',
    title: '这份河洛藏书票，敬赠此行',
    hint: '凭证已同步归档至「个人中心 · 我的预约」；可自由切换馆藏画片，或保存高清 PNG 留作纪念。',
    viewBookings: '查看我的预约',
    reopen: '检视纪念票根',
    stayHere: '收起，留在当前页',
    closeAria: '关闭电子票根弹窗',
  }
}

export function getCalendarDayStatus(
  day: CalendarDay,
  labels: { pastDay: string; available: string; full: string; mondayClosed: string; closed: string },
) {
  if (day.isPast) return labels.pastDay
  if (day.available) return labels.available
  if (day.full) return labels.full
  if (day.isMonday) return labels.mondayClosed
  return labels.closed
}

export function getCalendarDayTitle(
  day: CalendarDay,
  labels: { chooseDate: string; full: string; mondayClosed: string; unavailable: string },
) {
  if (day.available) return `${labels.chooseDate}: ${day.iso}`
  if (day.full) return `${day.iso}: ${labels.full}`
  if (day.isMonday) return `${day.iso}: ${labels.mondayClosed}`
  return `${day.iso}: ${labels.unavailable}`
}
