<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { setUnauthorizedHandler } from './lib/api'
import { musicDirector } from './lib/musicDirector'
import { audioSystem } from './lib/audioSystem'
import { installInteractionSounds, removeInteractionSounds } from './lib/interactionSound'
import { useAuthStore } from './stores/auth'
import { useLocale } from './stores/locale'
import { useTheme } from './stores/theme'
import { useCuratorialBookmarks } from './stores/curatorialBookmarks'
import { guideEnabled, useLuoshengStore } from './stores/luoshengStore'
import { prefetchRoute, warmPublicRoutesOnIdle } from './lib/routePrefetch'
import { warmImageUrl } from './lib/prefetch'
import AudioControl from './components/AudioControl.vue'
import LoadingSkeleton from './components/LoadingSkeleton.vue'
import MuseumBrandSeal from './components/MuseumBrandSeal.vue'

const auth = useAuthStore()
const { locale, t, toggle } = useLocale()
const { isDark, toggle: toggleTheme } = useTheme()
const bookmarks = useCuratorialBookmarks()
const CuratorialBookmarkSheet = defineAsyncComponent(() => import('./components/CuratorialBookmarkSheet.vue'))
const route = useRoute()
const router = useRouter()
// Seed before mounting shell DOM. Reading scrollY immediately after mount
// can force a full layout while the entry route is still being resolved.
const headerScrolled = ref(window.scrollY > 24)

function updateHeaderScroll() {
  headerScrolled.value = window.scrollY > 24
}

setUnauthorizedHandler((token) => {
  if (token !== auth.token) return
  auth.expireSession(token)
  // The public landing page remains accessible when a saved session expires.
  if (route.path !== '/' && route.name !== 'login' && route.name !== 'reset-password') {
    void router.push({ name: 'login', query: { returnTo: route.fullPath, reason: 'expired' } })
  }
})

const shellCopy = computed(() => locale.value === 'zh-CN' ? {
  museum: '河洛数字博物馆',
  brandSubtitle: 'HELUO DIGITAL MUSEUM',
  skip: '跳到主要内容',
  nav: '主导航',
  loading: '正在打开页面',
  mobileNav: '移动端主导航',
  mobile: ['首页', '馆藏', '展厅', '预约', '文创'],
  footerMission: '把远在展柜里的青铜、玉石与河洛旧事，搬到触手可及的屏幕前——先在线上慢慢看，有空再约线下相见。',
  footerAddress: '概念馆址：河南省洛阳市洛龙区开元大道与学府街交叉口',
  footerHours: '开放时段：周二至周日 09:00–17:00（周一闭馆）',
  footerIndexTitle: '快速导览',
  footerProfile: '个人档案',
  footerStatementTitle: '策展与来源声明',
  footerStatement: '本站为数字博物馆概念策展项目，展示原创图文与开放馆藏数字重建，预约与文创支付均为教学演示流程。',
  footerCredit: '青铜鼎 3D 展项参考克利夫兰艺术博物馆 CC0 公开模型（1962.281）重建并标注溯源。',
  footerCopyright: '© 2026 河洛数字博物馆 · HELUO DIGITAL MUSEUM',
} : {
  museum: 'Heluo Digital Museum',
  brandSubtitle: '河洛数字博物馆',
  skip: 'Skip to main content',
  nav: 'Primary navigation',
  loading: 'Opening page',
  mobileNav: 'Mobile navigation',
  mobile: ['Home', 'Collection', 'Gallery', 'Booking', 'Store'],
  footerMission: 'Re-reading Heluo ritual bronzes, jade and river heritage through calm digital curation — explore online first, then meet offline.',
  footerAddress: 'Concept Venue: Kaiyuan Ave & Xuefu St, Luolong District, Luoyang',
  footerHours: 'Opening Hours: Tue–Sun 09:00–17:00 (Closed Mondays)',
  footerIndexTitle: 'Quick Index',
  footerProfile: 'Visitor Archive',
  footerStatementTitle: 'Curatorial & Attribution',
  footerStatement: 'A concept digital museum platform featuring original curation and open-heritage 3D reconstructions. Bookings and store checkout use simulated flows.',
  footerCredit: '3D Bronze Ding reconstructed with attribution to Cleveland Museum of Art CC0 public reference (1962.281).',
  footerCopyright: '© 2026 Heluo Digital Museum · Luoyang',
})

const pageTitles: Record<string, [string, string]> = {
  home: ['首页', 'Home'],
  explore: ['探索馆藏', 'Explore Collection'],
  'artifact-detail': ['文物故事', 'Artifact Story'],
  'article-detail': ['文化专题', 'Cultural Feature'],
  exhibits: ['数字展厅', '3D Gallery'],
  'exhibit-detail': ['3D 数字展项', '3D Exhibit'],
  appointment: ['预约参观', 'Visit Booking'],
  shop: ['河洛文创', 'Museum Store'],
  login: ['账户登录', 'Sign In'],
  'reset-password': ['重置密码', 'Reset Password'],
  profile: ['个人中心', 'Profile'],
  'not-found': ['页面不存在', 'Page not found'],
}

const accountLabel = computed(() => locale.value === 'en-US' && auth.user?.nickname === '博物馆管理员' ? 'Museum Administrator' : auth.user?.nickname)
const mobileAccountLabel = computed(() => locale.value === 'zh-CN' ? (auth.loggedIn ? '我的' : '登录') : (auth.loggedIn ? 'Account' : 'Sign in'))
const isAdminRoute = computed(() => route.path.startsWith('/admin'))
const isExhibitDetailRoute = computed(() => route.name === 'exhibit-detail')
const isExhibitsTree = computed(() => route.path === '/exhibits' || route.path.startsWith('/exhibits/'))
const showMobileTabs = computed(() => !isAdminRoute.value && !route.path.startsWith('/login') && !route.path.startsWith('/reset-password'))
const shellRouteClass = computed(() => {
  const base = `app-shell--${String(route.name ?? 'unknown')}`
  return isAdminRoute.value ? `${base} app-shell--admin` : base
})
const showSiteFooter = computed(() => !isAdminRoute.value && route.name !== 'exhibit-detail' && route.name !== 'login' && route.name !== 'reset-password')

const SiteGuide = guideEnabled
  ? defineAsyncComponent(() => import('./components/LuoshengSiteGuide.vue'))
  : null
const AmbientGalleryBackdrop = defineAsyncComponent(() => import('./components/AmbientGalleryBackdrop.vue'))
const PointerCursor = defineAsyncComponent(() => import('./components/PointerCursor.vue'))
const desktopPointer = window.matchMedia?.('(pointer: fine) and (hover: hover)')
const loadPointerCursor = ref(desktopPointer?.matches ?? true)
if (!loadPointerCursor.value) document.documentElement.dataset.motionTier = 'static'
function startPointerCursor() {
  if (!desktopPointer?.matches) return
  loadPointerCursor.value = true
  desktopPointer.removeEventListener?.('change', startPointerCursor)
}
const LightPresetSwitcher = defineAsyncComponent(() => import('./components/LightPresetSwitcher.vue'))
const constrained = document.documentElement.dataset.performanceTier === 'constrained'
const showAmbientBackdrop = computed(() => !constrained && !isAdminRoute.value && route.name !== 'exhibit-detail')
const initialMobileHome = constrained && location.pathname === '/'
const homePainted = ref(!initialMobileHome)
let guideFrame = 0
let shellUnmounted = false
let visitTrackTimer: ReturnType<typeof setTimeout> | undefined
const siteGuideRoutes = ['home', 'explore', 'artifact-detail', 'article-detail', 'exhibits', 'exhibit-detail', 'appointment', 'shop']
const lightSwitcherRoutes = ['explore', 'exhibits', 'appointment', 'shop']
const showLightDebugDock = computed(() => (
  !isAdminRoute.value
  && lightSwitcherRoutes.includes(String(route.name))
  && (route.name === 'exhibits' || route.query.debugLights === '1')
))
const showFloatingGuide = computed(() => (
  Boolean(SiteGuide)
  && (route.name !== 'home' || homePainted.value)
  && siteGuideRoutes.includes(String(route.name))
))
const guideStore = guideEnabled ? useLuoshengStore() : null

watch([() => route.fullPath, () => route.name], () => {
  if (visitTrackTimer) {
    clearTimeout(visitTrackTimer)
    visitTrackTimer = undefined
  }
  const activeName = String(route.name ?? '')
  if (siteGuideRoutes.includes(activeName)) {
    const snapshot = {
      name: route.name,
      path: route.path,
      params: { ...route.params },
    }
    visitTrackTimer = setTimeout(() => {
      void import('./lib/visitTracker')
        .then(m => m.trackPageView(snapshot))
        .catch(() => {})
    }, 250)
  }

  if (!guideStore) return
  const routeName = String(route.name ?? 'home')
  if (!siteGuideRoutes.includes(routeName)) {
    guideStore.closeGuide()
    return
  }
  const slug = typeof route.params.slug === 'string' ? route.params.slug : null
  const localizedTitle = pageTitles[routeName]?.[locale.value === 'zh-CN' ? 0 : 1] ?? ''
  if (routeName !== 'artifact-detail' && routeName !== 'article-detail' && routeName !== 'exhibit-detail') {
    guideStore.setPageContext({
      route: routeName,
      path: route.path,
      title: localizedTitle,
      artifactSlug: null,
      exhibitSlug: null,
      articleSlug: null,
    })
  } else {
    guideStore.setPageContext({
      route: routeName,
      path: route.path,
      title: localizedTitle,
      artifactSlug: routeName === 'artifact-detail' ? slug : null,
      exhibitSlug: routeName === 'exhibit-detail' ? slug : null,
      articleSlug: routeName === 'article-detail' ? slug : null,
    })
  }
}, { immediate: true })

function warmOppositeThemeHero() {
  if (typeof window === 'undefined') return
  const target = isDark.value ? 'light' : 'dark'
  const mobile = window.innerWidth <= 760
  const url = mobile
    ? `/media/editorial/home-hero-${target}-v5-portrait.webp`
    : `/media/editorial/home-hero-${target}-v3-1280w.webp`
  warmImageUrl(url)
}

function handleNavIntent(event: Event) {
  const link = (event.target as Element | null)?.closest?.('a[href]')
  const href = link?.getAttribute('href')
  if (href && href.startsWith('/')) prefetchRoute(href)
}

onMounted(() => {
  if (!loadPointerCursor.value) {
    desktopPointer?.addEventListener?.('change', startPointerCursor)
    startPointerCursor()
  }
  void auth.initialize()
  installInteractionSounds()
  window.addEventListener('scroll', updateHeaderScroll, { passive: true })
  warmPublicRoutesOnIdle()
  if (initialMobileHome && guideEnabled) {
    void router.isReady().then(async () => {
      await nextTick()
      if (shellUnmounted) return
      guideFrame = requestAnimationFrame(() => {
        guideFrame = requestAnimationFrame(() => { homePainted.value = true })
      })
    }).catch(() => { homePainted.value = true })
  }
})

onBeforeUnmount(() => {
  desktopPointer?.removeEventListener?.('change', startPointerCursor)
  shellUnmounted = true
  if (guideFrame) cancelAnimationFrame(guideFrame)
  if (visitTrackTimer) clearTimeout(visitTrackTimer)
  removeInteractionSounds()
  window.removeEventListener('scroll', updateHeaderScroll)
  document.documentElement.classList.remove('has-floating-guide')
  musicDirector.reset()
})

musicDirector.setRoute(route.name, route.params.slug)
musicDirector.init()
watch([() => route.name, () => route.params.slug], ([name, slug]) => musicDirector.setRoute(name, slug))
watch(isDark, (dark) => audioSystem.setThemeAcoustic(dark ? 'dark' : 'light'), { immediate: true })

watch(() => route.path, async (_, previousPath) => {
  if (!previousPath) return
  await nextTick()
  document.querySelector<HTMLElement>('#main-content')?.focus({ preventScroll: true })
})

watchEffect(() => {
  const routeName = String(route.name ?? '')
  const localizedTitle = pageTitles[routeName]?.[locale.value === 'zh-CN' ? 0 : 1] ?? (typeof route.meta.title === 'string' ? route.meta.title : '')
  document.title = localizedTitle ? `${localizedTitle} | ${shellCopy.value.museum}` : shellCopy.value.museum
  document.querySelector('meta[name="description"]')?.setAttribute('content', locale.value === 'en-US'
    ? 'Explore Heluo collection stories, digital 3D exhibits and visit bookings.'
    : '河洛数字博物馆：在线探索馆藏故事、3D 数字展项并预约线下参观。')
  document.documentElement.lang = locale.value
  document.documentElement.classList.toggle('has-floating-guide', showFloatingGuide.value)
})
</script>

<template>
  <div class="app-shell" :class="shellRouteClass">
    <AmbientGalleryBackdrop v-if="showAmbientBackdrop" />
    <div v-if="!isAdminRoute" class="app-ambient-veil" aria-hidden="true"></div>
    <a class="skip-link" href="#main-content">{{ shellCopy.skip }}</a>

    <header
      v-if="!isAdminRoute"
      class="site-header"
      :class="{ 'is-scrolled': headerScrolled, 'site-header--darkroom': isExhibitDetailRoute }"
      :data-glass="isExhibitDetailRoute ? 'dark' : 'light'"
    >
      <RouterLink class="brand" to="/" :aria-label="shellCopy.museum">
        <MuseumBrandSeal class="brand-seal" />
        <span class="brand-copy">
          <b :class="locale === 'en-US' ? 'brand-copy__full--english' : 'brand-copy__full--chinese'">{{ shellCopy.museum }}</b>
          <b aria-hidden="true" class="brand-copy__short" :class="locale === 'en-US' ? 'brand-copy__short--english' : 'brand-copy__short--chinese'">
            {{ locale === 'en-US' ? 'Heluo' : '河洛' }}
          </b>
          <small>{{ shellCopy.brandSubtitle }}</small>
        </span>
      </RouterLink>

      <nav :aria-label="shellCopy.nav" @pointerover="handleNavIntent" @focusin="handleNavIntent" @pointerdown="handleNavIntent">
        <RouterLink to="/explore">{{ t.explore }}</RouterLink>
        <RouterLink to="/exhibits" :class="{ 'router-link-active': isExhibitsTree }">{{ t.exhibits }}</RouterLink>
        <RouterLink to="/appointment">{{ t.appointment }}</RouterLink>
        <RouterLink to="/shop">{{ t.shop }}</RouterLink>
        <RouterLink v-if="auth.isStaff" to="/admin">{{ t.admin }}</RouterLink>
      </nav>

      <div class="site-utilities">
        <button
          class="notebook-toggle"
          data-glass="compact"
          data-glass-interactive
          data-testid="header-notebook-trigger"
          type="button"
          :aria-label="locale === 'zh-CN' ? '打开观展手账' : 'Open viewing notebook'"
          :title="locale === 'zh-CN' ? '打开观展手账' : 'Open viewing notebook'"
          @click="bookmarks.openSheet()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1Z" />
          </svg>
          <span>{{ locale === 'zh-CN' ? '手账' : 'Journal' }}</span>
          <strong v-if="bookmarks.count.value > 0" class="notebook-toggle__count font-mono">{{ bookmarks.count.value }}</strong>
        </button>
        <AudioControl />
        <button
          class="theme-toggle"
          data-glass="compact"
          data-glass-interactive
          type="button"
          :aria-label="isDark ? (locale === 'zh-CN' ? '切换到浅色模式' : 'Switch to light mode') : (locale === 'zh-CN' ? '切换到深色模式' : 'Switch to dark mode')"
          :title="isDark ? (locale === 'zh-CN' ? '切换到浅色模式' : 'Switch to light mode') : (locale === 'zh-CN' ? '切换到深色模式' : 'Switch to dark mode')"
          :aria-pressed="isDark"
          @pointerenter="warmOppositeThemeHero"
          @pointerdown="warmOppositeThemeHero"
          @focus="warmOppositeThemeHero"
          @click="toggleTheme($event)"
        >
          <svg v-if="isDark" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" />
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 15.5A8 8 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z" />
          </svg>
          <span>{{ isDark ? (locale === 'zh-CN' ? '浅色' : 'Light') : (locale === 'zh-CN' ? '深色' : 'Dark') }}</span>
        </button>

        <button class="locale-toggle" data-glass="compact" data-glass-interactive type="button" @click="toggle">
          {{ t.language }}
        </button>

        <RouterLink
          v-if="auth.loggedIn"
          class="login-link"
          data-glass="compact"
          data-glass-interactive
          to="/profile"
          :aria-label="accountLabel || mobileAccountLabel"
        >
          <svg class="account-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
          </svg>
          <span class="account-label--desktop">{{ accountLabel || mobileAccountLabel }}</span>
          <span class="account-label--mobile">{{ mobileAccountLabel }}</span>
        </RouterLink>
        <RouterLink
          v-else
          class="login-link"
          data-glass="compact"
          data-glass-interactive
          to="/login"
          :aria-label="t.login"
        >
          <svg class="account-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
          </svg>
          <span class="account-label--desktop">{{ t.login }}</span>
          <span class="account-label--mobile">{{ mobileAccountLabel }}</span>
        </RouterLink>
      </div>
    </header>

    <main id="main-content" class="site-main" :class="{ 'site-main--admin': isAdminRoute }" tabindex="-1">
      <div class="route-frame">
        <RouterView v-slot="{ Component }"><Suspense><div class="route-view"><component :is="Component" :key="route.path" /></div><template #fallback><LoadingSkeleton class="route-loading" :lines="4" :label="shellCopy.loading" /></template></Suspense></RouterView>
      </div>
    </main>

    <footer v-if="showSiteFooter" class="site-footer">
      <div class="site-footer__inner">
        <div class="site-footer__col">
          <div class="site-footer__brand-head">
            <MuseumBrandSeal class="site-footer__seal" />
            <div>
              <strong>{{ shellCopy.museum }}</strong>
              <span>{{ shellCopy.brandSubtitle }}</span>
            </div>
          </div>
          <p class="site-footer__mission">{{ shellCopy.footerMission }}</p>
          <div class="site-footer__visit">
            <span>{{ shellCopy.footerAddress }}</span>
            <span style="text-wrap: pretty">{{ shellCopy.footerHours }}</span>
          </div>
        </div>

        <div class="site-footer__col">
          <h2 class="site-footer__heading">{{ shellCopy.footerIndexTitle }}</h2>
          <ul class="site-footer__links" @pointerover="handleNavIntent" @focusin="handleNavIntent" @pointerdown="handleNavIntent">
            <li><RouterLink to="/explore">{{ t.explore }}</RouterLink></li>
            <li><RouterLink to="/exhibits">{{ t.exhibits }}</RouterLink></li>
            <li><RouterLink to="/appointment">{{ t.appointment }}</RouterLink></li>
            <li><RouterLink to="/shop">{{ t.shop }}</RouterLink></li>
            <li><RouterLink :to="auth.loggedIn ? '/profile' : '/login'">{{ shellCopy.footerProfile }}</RouterLink></li>
            <li>
              <button type="button" class="site-footer__journal-btn" @click="bookmarks.openSheet()">
                {{ locale === 'zh-CN' ? '观展手账' : 'Viewing Notebook' }}{{ bookmarks.count.value > 0 ? ` (${bookmarks.count.value})` : '' }}
              </button>
            </li>
          </ul>
        </div>

        <div class="site-footer__col">
          <h2 class="site-footer__heading">{{ shellCopy.footerStatementTitle }}</h2>
          <p class="site-footer__note">{{ shellCopy.footerStatement }}</p>
          <p class="site-footer__credit">{{ shellCopy.footerCredit }}</p>
        </div>
      </div>
      <div class="site-footer__bottom">
        <div class="site-footer__bottom-inner">
          <span>{{ shellCopy.footerCopyright }}</span>
          <span>{{ t.footer }}</span>
        </div>
      </div>
    </footer>

    <nav v-if="showMobileTabs" class="mobile-tab-bar" data-glass="light" :aria-label="shellCopy.mobileNav" @pointerover="handleNavIntent" @focusin="handleNavIntent" @pointerdown="handleNavIntent">
      <RouterLink to="/" exact-active-class="is-active">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 10 8-6 8 6v9H4zM9 19v-5h6v5" /></svg>
        <span>{{ shellCopy.mobile[0] }}</span>
      </RouterLink>
      <RouterLink to="/explore" :aria-label="locale === 'en-US' ? 'Art Collection' : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
        <span class="mobile-tab-label">{{ shellCopy.mobile[1] }}</span>
        <span v-if="locale === 'en-US'" class="mobile-tab-label--compact" aria-hidden="true">Art</span>
      </RouterLink>
      <RouterLink to="/exhibits" :aria-label="locale === 'en-US' ? '3D Gallery' : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM8 9h8M8 13h5" /></svg>
        <span class="mobile-tab-label">{{ shellCopy.mobile[2] }}</span>
        <span v-if="locale === 'en-US'" class="mobile-tab-label--compact" aria-hidden="true">3D</span>
      </RouterLink>
      <RouterLink to="/appointment" :aria-label="locale === 'en-US' ? 'Visit Booking' : undefined">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>
        <span class="mobile-tab-label">{{ shellCopy.mobile[3] }}</span>
        <span v-if="locale === 'en-US'" class="mobile-tab-label--compact" aria-hidden="true">Visit</span>
      </RouterLink>
      <RouterLink to="/shop">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6zM8 9V7a4 4 0 0 1 8 0v2" /></svg>
        <span>{{ shellCopy.mobile[4] }}</span>
      </RouterLink>
    </nav>

    <LightPresetSwitcher v-if="showLightDebugDock" />
    <SiteGuide v-if="showFloatingGuide" />
    <CuratorialBookmarkSheet v-if="bookmarks.sheetOpen.value" />
    <PointerCursor v-if="loadPointerCursor && !isAdminRoute" />
  </div>
</template>
