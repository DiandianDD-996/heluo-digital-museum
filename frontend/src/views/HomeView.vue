<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import { useLocale } from '../stores/locale'
import { useTheme } from '../stores/theme'
import { audioSystem } from '../lib/audioSystem'
import { claimHomeEntrance } from '../lib/homeEntrance'
import HomeActionIcon from '../components/HomeActionIcon.vue'
import HomeCuratedChapters from '../components/home/HomeCuratedChapters.vue'

type HeluoPatternComponent = typeof import('../components/HeluoPattern.vue')['default']

const { locale } = useLocale()
const { isDark } = useTheme()
const PointerDotField = defineAsyncComponent({
  loader: () => import('../components/PointerDotField.vue'),
  suspensible: false,
})
const AcousticRuler = defineAsyncComponent({
  loader: () => import('../components/AcousticRuler.vue'),
  suspensible: false,
})
const showRuler = ref(document.documentElement.dataset.performanceTier !== 'constrained')
const rulerSlot = ref<HTMLElement | null>(null)
let rulerObserver: IntersectionObserver | undefined
const hoverPointer = window.matchMedia?.('(pointer: fine) and (hover: hover)')
const showPointerField = ref(hoverPointer?.matches ?? false)
const syncPointerField = () => { showPointerField.value = hoverPointer?.matches ?? false }
const root = ref<HTMLElement | null>(null)
const heluoPattern = ref<InstanceType<HeluoPatternComponent> | null>(null)
const patternComponent = shallowRef<HeluoPatternComponent | null>(null)
const armillaryBreath = ref(0)
const ceremonyBloom = ref(false)
const showTyndallBeam = ref(false)
let energyUnsubscribe: (() => void) | null = null
let ceremonyTimer: ReturnType<typeof setTimeout> | undefined
let gsapContext: { revert: () => void } | undefined
let unmounted = false

const copy = computed(() => locale.value === 'zh-CN'
  ? {
      coverTag: 'NO.01 · LUOYANG',
      eyebrow: '从一件器物，走进河洛文明',
      title: '河洛数字\n博物馆',
      intro: '不用急着背诵年代。先在线近看一件青铜、一块温玉，读几段河洛旧事，兴致来了再约一天到馆里坐坐。',
      explore: '探索馆藏',
      gallery: '进入 3D 数字展厅',
      visit: '预约参观',
      visitCta: '预约线下参观',
      openStatus: '今日开放 09:00–17:00',
      scrollHint: '向下浏览策展',
      curation: '策展手记',
      note: '沿着河流阅读文明',
      location: '洛阳 · 河洛文明主题展厅',
      closeLabel: '走近器物',
      closeTitle: '一鼎之间，\n细看青铜。',
      closeText: '站在一件青铜鼎前，视线通常会先落在器腹繁复的兽面纹上，再慢慢移向双耳与三足。我们参照克利夫兰艺术博物馆公开馆藏重制了这件数字青铜鼎——不妨先点开下面三处细节，再去 3D 展柜里亲手转一转。',
      closeNote: '克利夫兰艺术博物馆公开馆藏参考',
      closePlaqueType: '商周青铜礼器 · 三足方鼎',
      closePlaqueMaterial: '数字馆藏重制',
      closeAction: '阅读青铜鼎故事',
      close3dAction: '进入 3D 近观',
      observations: [
        { label: '双耳', detail: '口沿上一对微微外撇的立耳，当年用来穿木杠抬举，远远看着也把整件鼎的气势撑了起来。' },
        { label: '器腹饕餮纹', detail: '器腹正中一道扉棱把兽面纹对称分开，侧光打上去，深浅浮雕就像会呼吸一样立体。' },
        { label: '三足支撑', detail: '三根圆实柱足稳稳托住器身，进 3D 展柜转到下方仰看，还能留意到合范铸造留下的线条。' },
      ],
      themesIntro: '从礼器、温玉到河水边的生活，慢慢翻看河洛的另一面。',
      visitEyebrow: '线下参观',
      visitTitle: '来展厅里，亲眼看看这些器物。',
      visitText: '挑一个不赶时间的上午或午后，把线上的好奇带到展厅里。周二至周日 09:00–17:00 开放预约。',
    }
  : {
      coverTag: 'NO.01 · LUOYANG',
      eyebrow: 'One object, a living story',
      title: 'Heluo Digital\nMuseum',
      intro: 'Explore collections and digital exhibits before planning your visit.',
      explore: 'Explore collection',
      gallery: 'Enter 3D Gallery',
      visit: 'Book a visit',
      visitCta: 'Book an offline visit',
      openStatus: 'Open Today 09:00–17:00',
      scrollHint: 'Scroll to explore',
      curation: 'Today\'s curation',
      note: 'Ritual vessels · source of civilization',
      location: 'Luoyang · Heluo Civilization Gallery',
      closeLabel: 'A closer look',
      closeTitle: 'A vessel.\nA new perspective.',
      closeText: 'How do the handles, body and three legs shape a ding? Start from the front, then change your viewpoint to examine its supports and patterns. This digital reworking uses an open model from the Cleveland Museum of Art. Read three observation prompts before entering the interactive exhibit, with the original object and this digital presentation clearly distinguished.',
      closeNote: 'Bronze ding imagery · Editorial illustration',
      closePlaqueType: 'Ritual Tripod · Ding',
      closePlaqueMaterial: 'Aged-bronze PBR reconstruction',
      closeAction: 'Read the ding story',
      close3dAction: 'Inspect in 3D',
      observations: [
        { label: 'Upright Handles', detail: 'Twin handles lift the silhouette and balance the vessel for ritual carrying.' },
        { label: 'Taotie Relief', detail: 'Symmetric zoomorphic bands wrap the belly, catching gallery sidelight.' },
        { label: 'Tripod Legs', detail: 'Three cylindrical legs anchor the mass and reveal subtle casting seams.' },
      ],
      themesIntro: 'Discover Heluo through ritual vessels, jade and the river.',
      visitEyebrow: 'PLAN YOUR VISIT',
      visitTitle: 'Take your curiosity further.',
      visitText: 'Find dates, visiting times and practical information for your visit. Open Tue–Sun 09:00–17:00.',
    })

const titleLines = computed(() => copy.value.title.split('\n'))

const heroMedia = computed(() => isDark.value
  ? {
      src: '/media/editorial/home-hero-dark-v3.webp',
      srcset: '/media/editorial/home-hero-dark-v3-640w.webp 640w, /media/editorial/home-hero-dark-v3-1280w.webp 1280w, /media/editorial/home-hero-dark-v3.webp 1672w',
      mobileSrcset: '/media/editorial/home-hero-dark-v5-portrait.webp 483w',
    }
  : {
      src: '/media/editorial/home-hero-light-v3.webp',
      srcset: '/media/editorial/home-hero-light-v3-640w.webp 640w, /media/editorial/home-hero-light-v3-1280w.webp 1280w, /media/editorial/home-hero-light-v3.webp 1672w',
      mobileSrcset: '/media/editorial/home-hero-light-v5-portrait.webp 483w',
    })

const mobilePortraitFallback = ref<Record<'light' | 'dark', boolean>>({
  light: false,
  dark: false,
})

function handleHeroImageError() {
  const activeTheme = isDark.value ? 'dark' : 'light'
  if (!mobilePortraitFallback.value[activeTheme]) {
    mobilePortraitFallback.value = {
      ...mobilePortraitFallback.value,
      [activeTheme]: true,
    }
  }
}


function handleHeroImageLoad() {
  if (showTyndallBeam.value || unmounted) return
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (window.innerWidth < 1024) return
  if (document.documentElement.dataset.performanceTier !== 'full') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  showTyndallBeam.value = true
}

function handleOpeningCeremony() {
  if (unmounted || ceremonyBloom.value) return
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  ceremonyBloom.value = true
  if (ceremonyTimer) clearTimeout(ceremonyTimer)
  ceremonyTimer = setTimeout(() => {
    ceremonyBloom.value = false
  }, 1150)
  if (!patternComponent.value && document.documentElement.dataset.performanceTier === 'full') {
    void import('../components/HeluoPattern.vue').then(({ default: Pattern }) => {
      if (unmounted) return
      patternComponent.value = Pattern
      setTimeout(() => {
        if (!unmounted) patternComponent.value = null
      }, 1100)
    }).catch(() => {})
  }
}

function shouldLoadHomeGsap() {
  if (typeof document === 'undefined' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return document.documentElement.dataset.performanceTier === 'full'
    && document.documentElement.dataset.motionTier === 'full'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function revealHome() {
  const scope = root.value
  if (!scope || !shouldLoadHomeGsap()) return
  const entrance = await Promise.all([import('gsap'), import('../components/HeluoPattern.vue')]).catch(() => undefined)
  if (!entrance) return
  if (unmounted || root.value !== scope || !shouldLoadHomeGsap()) return

  const scrollTriggerModule = await import('gsap/ScrollTrigger').catch(() => undefined)
  if (unmounted || root.value !== scope || !shouldLoadHomeGsap()) return

  const [{ gsap }, { default: Pattern }] = entrance
  const ScrollTrigger = scrollTriggerModule?.ScrollTrigger
  if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger)

  const playHeroIntro = claimHomeEntrance()
  if (playHeroIntro) {
    patternComponent.value = Pattern
    await nextTick()
    if (unmounted || root.value !== scope) return
  }

  gsapContext?.revert()
  const mm = gsap.matchMedia()
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    if (playHeroIntro) {
      const timeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
      const patternSvg = heluoPattern.value?.svg

      if (patternSvg) {
        const patternElements = patternSvg.querySelectorAll('.pattern-element')
        patternElements.forEach((el) => {
          const pathLength = el.getAttribute('pathLength') || '400'
          gsap.set(el, { strokeDasharray: pathLength, strokeDashoffset: pathLength })
        })

        const centerRing = patternSvg.querySelector('.pattern-center')
        const glow = patternSvg.querySelector('.pattern-glow')
        if (centerRing) {
          timeline.to(centerRing, {
            strokeDashoffset: 0,
            duration: 0.28,
            ease: 'power2.inOut',
          }, 0)
        }
        if (glow) {
          timeline
            .to(glow, {
              opacity: 0.16,
              scale: 1.3,
              duration: 0.22,
              transformOrigin: 'center',
              ease: 'power2.out',
            }, 0.12)
            .to(glow, { opacity: 0, duration: 0.2, ease: 'power1.in' }, 0.28)
        }
      }

      timeline
        .to('.heluo-pattern', {
          scale: 1.32,
          opacity: 0,
          duration: 0.24,
          ease: 'power2.in',
          onComplete: () => { patternComponent.value = null },
        }, 0.24)
        .from('.corridor-home__hero-media', { scale: 1.02, duration: 0.65, ease: 'power2.out', clearProps: 'transform' }, 0)
        .from('[data-motion="intro-eyebrow"]', {
          autoAlpha: 0,
          y: 10,
          duration: 0.28,
          clearProps: 'opacity,visibility,transform',
        }, 0)
        .from('[data-motion="intro-title"]', { autoAlpha: 0, duration: 0.14, clearProps: 'opacity,visibility' }, 0.02)
        .from('[data-motion="intro-title-line"]', {
          yPercent: 104,
          duration: 0.42,
          stagger: 0.06,
          clearProps: 'transform',
          ease: 'power3.out',
        }, 0.04)
        .from('[data-motion="intro-copy"]', { autoAlpha: 0, y: 8, duration: 0.28, clearProps: 'opacity,visibility,transform' }, 0.12)
      timeline.timeScale(1.6)
    }

    if (ScrollTrigger) {
      // 1. Scroll-driven scrub parallax across the opening hero chamber
      const heroPicture = scope.querySelector<HTMLElement>('.home-cover__picture')
      const heroArmillary = scope.querySelector<HTMLElement>('.home-cover__armillary')
      const heroCopy = scope.querySelector<HTMLElement>('.home-cover__copy')

      if (heroPicture) {
        gsap.to(heroPicture, {
          yPercent: 10,
          scale: 1.06,
          ease: 'none',
          scrollTrigger: { trigger: '.home-cover', start: 'top top', end: 'bottom top', scrub: 0.5 },
        })
      }
      if (heroArmillary) {
        gsap.to(heroArmillary, {
          yPercent: -12,
          rotation: 16,
          ease: 'none',
          scrollTrigger: { trigger: '.home-cover', start: 'top top', end: 'bottom top', scrub: 0.5 },
        })
      }
      if (heroCopy) {
        gsap.to(heroCopy, {
          y: -28,
          ease: 'none',
          scrollTrigger: { trigger: '.home-cover', start: 'top top', end: 'bottom 28%', scrub: 0.4 },
        })
      }

      // 2. Chapter I: Close-up vessel stage de-magnification + copy cadence (once)
      const closeupStage = scope.querySelector<HTMLElement>('.home-closeup__stage')
      const closeupCopy = scope.querySelectorAll<HTMLElement>('.home-closeup__copy > *')
      if (closeupStage || closeupCopy.length) {
        ScrollTrigger.create({
          trigger: '.home-closeup',
          start: 'top 84%',
          once: true,
          onEnter: () => {
            if (closeupStage) {
              gsap.fromTo(closeupStage, { scale: 1.05, opacity: 0.18 }, { scale: 1, opacity: 1, duration: 0.85, ease: 'power3.out', clearProps: 'transform,opacity' })
            }
            if (closeupCopy.length) {
              gsap.fromTo(closeupCopy, { y: 18, opacity: 0.12 }, { y: 0, opacity: 1, duration: 0.62, stagger: 0.06, ease: 'power3.out', clearProps: 'transform,opacity' })
            }
          },
        })
      }

      // 3. Chapter II: Three-column theme cards staggered settle (once, 60ms stagger)
      const themeCards = scope.querySelectorAll<HTMLElement>('.home-theme')
      if (themeCards.length) {
        ScrollTrigger.create({
          trigger: '.home-themes__grid',
          start: 'top 86%',
          once: true,
          onEnter: () => {
            gsap.fromTo(themeCards, { y: 24, opacity: 0.12 }, { y: 0, opacity: 1, duration: 0.62, stagger: 0.06, ease: 'power3.out', clearProps: 'transform,opacity' })
          },
        })
      }

      // 4. Chapter III: Visit invitation rule stroke followed by copy/CTA settle (once)
      const visitRule = scope.querySelector<HTMLElement>('.home-visit__rule')
      const visitItems = scope.querySelectorAll<HTMLElement>('.home-visit__copy > *, .home-visit__cta')
      if (visitRule || visitItems.length) {
        ScrollTrigger.create({
          trigger: '.home-visit',
          start: 'top 90%',
          once: true,
          onEnter: () => {
            if (visitRule) {
              gsap.fromTo(visitRule, { scaleX: 0 }, { scaleX: 1, duration: 0.55, ease: 'power3.out', clearProps: 'transform' })
            }
            if (visitItems.length) {
              gsap.fromTo(visitItems, { y: 16, opacity: 0.12 }, { y: 0, opacity: 1, duration: 0.52, delay: 0.1, stagger: 0.06, ease: 'power3.out', clearProps: 'transform,opacity' })
            }
          },
        })
      }
      ScrollTrigger.refresh()
    }
  }, scope)
  gsapContext = mm
}


onMounted(async () => {
  hoverPointer?.addEventListener?.('change', syncPointerField)
  if (!showRuler.value) {
    // On mobile, an element behind the fixed navigation is not yet usable.
    // Keep the header audio control available while the canvas is offscreen.
    if (rulerSlot.value && typeof IntersectionObserver === 'function' && window.matchMedia('(max-width: 760px)').matches) {
      rulerObserver = new IntersectionObserver(([entry]) => {
        if (!unmounted && entry?.intersectionRatio >= 0.5) {
          showRuler.value = true
          rulerObserver?.disconnect()
        }
      }, { rootMargin: '0px 0px -60px', threshold: 0.5 })
      rulerObserver.observe(rulerSlot.value)
    } else {
      showRuler.value = true
    }
  }
  await nextTick()
  if (document.documentElement.dataset.performanceTier !== 'constrained'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    energyUnsubscribe = audioSystem.subscribeLowBandEnergy((sample) => {
      armillaryBreath.value = sample.active ? sample.lowBand : 0
    })
  }
  void revealHome()
})

onBeforeUnmount(() => {
  rulerObserver?.disconnect()
  hoverPointer?.removeEventListener?.('change', syncPointerField)
  energyUnsubscribe?.()
  energyUnsubscribe = null
  if (ceremonyTimer) clearTimeout(ceremonyTimer)
  unmounted = true
  gsapContext?.revert()
})
</script>

<template>
  <section ref="root" class="corridor-home museum-home" data-motion-page="home" aria-labelledby="home-title">
    <!-- Section 1: Full-Bleed Curatorial Cover -->
    <section class="home-cover">
      <picture class="home-cover__picture">
        <source media="(max-width: 760px)" :srcset="mobilePortraitFallback[isDark ? 'dark' : 'light'] ? heroMedia.srcset : heroMedia.mobileSrcset" sizes="100vw" />
        <img
          class="corridor-home__hero-media"
          :src="heroMedia.src"
          :srcset="heroMedia.srcset"
          sizes="100vw"
          width="1672"
          height="941"
          alt=""
          fetchpriority="high"
          decoding="async"
          @load="handleHeroImageLoad"
          @error="handleHeroImageError"
        />
      </picture>
      <div class="home-cover__veil" data-motion="hero-veil" aria-hidden="true"></div>
      <div
        v-if="showTyndallBeam"
        class="home-cover__tyndall"
        data-testid="home-tyndall-beam"
        aria-hidden="true"
      ></div>
      <svg
        class="home-cover__armillary"
        :class="{ 'is-ceremony-bloom': ceremonyBloom }"
        :style="{ '--armillary-breath': armillaryBreath.toFixed(4) }"
        viewBox="0 0 640 640"
        fill="none"
        aria-hidden="true"
      >
        <g class="home-cover__armillary-outer" stroke="currentColor" stroke-width="0.65">
          <circle cx="320" cy="320" r="292" stroke-dasharray="5 9" />
          <circle cx="320" cy="320" r="244" />
          <line x1="320" y1="12" x2="320" y2="48" />
          <line x1="320" y1="592" x2="320" y2="628" />
          <line x1="12" y1="320" x2="48" y2="320" />
          <line x1="592" y1="320" x2="628" y2="320" />
        </g>
        <g class="home-cover__armillary-inner" stroke="currentColor" stroke-width="0.55">
          <circle cx="320" cy="320" r="184" stroke-dasharray="2 10" />
          <ellipse cx="320" cy="320" rx="244" ry="86" transform="rotate(-18 320 320)" />
        </g>
      </svg>
      <component :is="patternComponent" v-if="patternComponent" ref="heluoPattern" />
      <PointerDotField v-if="showPointerField" variant="image" />

      <div class="home-cover__masthead" data-motion="intro-eyebrow" aria-hidden="true">
        <div class="home-cover__masthead-left">
          <span class="home-cover__masthead-no font-mono">{{ locale === 'zh-CN' ? 'NO.01 · 河洛常设展厅' : 'NO.01 · PERMANENT BRONZE HALL' }}</span>
          <i class="home-cover__masthead-rule"></i>
        </div>
        <div class="home-cover__masthead-meta font-mono">
          <span>34°37′N · 112°27′E</span>
          <span class="home-cover__masthead-sep">/</span>
          <span>{{ locale === 'zh-CN' ? '商代兽面纹青铜鼎 · 数字重制展陈' : 'SHANG RITUAL BRONZE DING · DIGITAL RECONSTRUCTION' }}</span>
        </div>
      </div>

      <div class="home-cover__inner">
        <div class="home-cover__copy">
          <p class="home-eyebrow" data-motion="intro-eyebrow">{{ copy.eyebrow }}</p>
          <h1 id="home-title" data-motion="intro-title" :class="{ 'is-english': locale === 'en-US' }">
            <span v-for="line in titleLines" :key="line" class="home-title-line">
              <span data-motion="intro-title-line">{{ line }}</span>
            </span>
          </h1>
          <p class="home-cover__intro" data-motion="intro-copy">{{ copy.intro }}</p>
          <div class="home-cover__actions" data-motion="intro-cta">
            <RouterLink class="home-primary" to="/explore">
              <span>{{ copy.explore }}</span>
              <HomeActionIcon name="next" />
            </RouterLink>
            <RouterLink class="home-ghost" to="/exhibits">
              <span>{{ copy.gallery }}</span>
              <HomeActionIcon name="next" />
            </RouterLink>
          </div>
        </div>
      </div>

      <div class="home-cover__foot" data-motion="location">
        <div class="home-cover__venue">
          <span>{{ copy.location }}</span>
          <span class="home-cover__dot" aria-hidden="true"></span>
          <span class="home-cover__hours">{{ copy.openStatus }}</span>
        </div>
        <div class="home-cover__scroll" aria-hidden="true">
          <span class="home-cover__scroll-line"></span>
          <span>{{ copy.scrollHint }}</span>
        </div>
        <RouterLink class="home-foot-link" to="/appointment">
          <HomeActionIcon name="calendar" />
          <span>{{ copy.visit }}</span>
          <HomeActionIcon name="next" />
        </RouterLink>
      </div>

      <div ref="rulerSlot" class="home-cover__ruler">
        <AcousticRuler
          v-if="showRuler"
          variant="hero"
          default-track="home"
          @ceremony-triggered="handleOpeningCeremony"
        />
      </div>
    </section>

    <HomeCuratedChapters :locale="locale" :copy="copy" />
  </section>
</template>

<style scoped src="../styles/routes/home.css"></style>

<style>
html[data-theme="dark"] .museum-home .home-cover__armillary {
  opacity: 0.24;
}

html[data-theme="dark"] .museum-home .home-cover__veil {
  background:
    linear-gradient(180deg, oklch(10.0% 0.006 238 / 0.56) 0%, transparent 18%),
    radial-gradient(ellipse 56% 72% at 18% 46%, oklch(10.8% 0.006 238 / 0.80) 0%, oklch(10.8% 0.006 238 / 0.36) 56%, transparent 84%),
    linear-gradient(180deg, transparent 72%, var(--surface-canvas) 100%);
}

@media (max-width: 760px) {
  html[data-theme="dark"] .museum-home .home-cover__veil {
    background: linear-gradient(
      180deg,
      oklch(10.8% 0.006 238 / 0.54) 0%,
      transparent 16%,
      transparent 68%,
      oklch(14.5% 0.006 238 / 0.85) 84%,
      var(--surface-canvas) 96%
    );
  }

  html[data-theme="dark"] .museum-home .home-cover__armillary {
    opacity: 0.16;
  }
}
</style>
