<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiGet } from '../lib/api'
import { artifactPlateTransitionStyle, markActiveArtifactPlate } from '../lib/inkTransitions'
import { readPrefetchCache, schedulePrefetch } from '../lib/prefetch'
import { mediaSrcset } from '../lib/responsiveMedia'
import { audioSystem, type NarrationClipId } from '../lib/audioSystem'
import { localizedContent } from '../lib/contentLocale'
import { getCuratorialMaterialProfile } from '../lib/curatorialSwatches'
import { resolveScrollytellingFocalPoint } from '../lib/scrollytellingFocalMap'
import type { ArticleDetail, ArtifactDetail } from '../lib/content'
import InlineStatus from '../components/InlineStatus.vue'
import LoadingSkeleton from '../components/LoadingSkeleton.vue'
import PlainTextLinks from '../components/PlainTextLinks.vue'
import { GUIDE_ARTIFACT_SLUG, GUIDE_EXHIBIT_SLUG } from '../lib/guideTypes'
import { useLocale } from '../stores/locale'
import { useAudio } from '../stores/audio'
import { useCuratorialBookmarks } from '../stores/curatorialBookmarks'
import { guideEnabled, useLuoshengStore } from '../stores/luoshengStore'

const route = useRoute()
const LuoshengPreset = guideEnabled
  ? defineAsyncComponent(() => import('../components/LuoshengPreset.vue')) : null
const ArtifactLoupeStage = defineAsyncComponent(() => import('../components/ArtifactLoupeStage.vue'))
const NarrationCaptionBar = defineAsyncComponent(() => import('../components/exhibit/NarrationCaptionBar.vue'))
const router = useRouter()
const { locale } = useLocale()
const audio = useAudio()
const imageFailed = ref(false)
const isEnglish = computed(() => locale.value === 'en-US')

const copy = computed(() => isEnglish.value ? {
  back: 'Back to collection',
  loading: 'Loading content',
  failure: 'This content is unavailable',
  failureDetail: 'It may be unpublished or temporarily unavailable.',
  retry: 'Try again',
  plaqueTitle: 'Object Specification',
  category: 'Category',
  period: 'Period inspiration',
  material: 'Material',
  dimensions: 'Dimensions',
  location: 'Location',
  contents: 'On this page',
  reading: 'Reading progress',
  note: 'Follow the object through its materials and story.',
  related: 'Related digital exhibits',
  next: 'Take a closer look',
  enter: 'Open 3D exhibit',
  visitEyebrow: 'OFFLINE VISIT',
  visit: 'Continue your exploration with a visit.',
  booking: 'Book a visit',
  image: 'Image unavailable',
  conceptBadge: 'Concept Exhibit',
  source: 'An original concept exhibit created for this project. It is not a historical collection record.',
} : {
  back: '返回探索馆藏',
  loading: '正在加载文物内容',
  failure: '暂时无法打开这页内容',
  failureDetail: '内容可能尚未发布，或者服务暂时不可用。',
  retry: '重新加载',
  plaqueTitle: '展品档案铭牌',
  category: '馆藏分类',
  period: '时代意象',
  material: '材质',
  dimensions: '尺寸',
  location: '馆藏位置',
  contents: '本文目录',
  reading: '阅读进度',
  note: '沿着器物的时代、材料与故事继续阅读。',
  related: '关联数字展项',
  next: '继续在线近观',
  enter: '进入 3D 展项',
  visitEyebrow: '预约线下参观',
  visit: '在线感受过展品后，欢迎安排一次线下相见。',
  booking: '预约线下参观',
  image: '图片暂时无法显示',
  conceptBadge: '概念展品',
  source: '本项目自主创作的概念展品，不代表历史馆藏实物档案。',
})

const loading = ref(true)
const error = ref('')
const artifact = ref<ArtifactDetail | null>(null)
const article = ref<ArticleDetail | null>(null)
const readingProgress = ref(0)
const activeSectionId = ref('')
const root = ref<HTMLElement | null>(null)
let narrativeCue: 'idle' | 'opened' | 'ended' = 'idle'

const isArtifact = computed(() => route.name === 'artifact-detail')
const guideStore = guideEnabled ? useLuoshengStore() : null

watch([artifact, loading], ([item, pending]) => {
  if (!guideStore || pending || !item || route.name !== 'artifact-detail' || route.params.slug !== item.slug) return
  guideStore.setPageContext({
    route: 'artifact-detail',
    path: route.path,
    title: item.title,
    artifactSlug: item.slug,
    exhibitSlug: item.exhibits[0]?.slug ?? null,
    articleSlug: null,
  })
})

watch([article, loading], ([item, pending]) => {
  if (!guideStore || pending || !item || route.name !== 'article-detail' || route.params.slug !== item.slug) return
  guideStore.setPageContext({
    route: 'article-detail',
    path: route.path,
    title: item.title,
    artifactSlug: null,
    exhibitSlug: null,
    articleSlug: item.slug,
  })
})

const detail = computed(() => {
  const source = artifact.value ?? article.value
  return source ? localizedContent(source, locale.value) : null
})
const titleParts = computed(() => {
  const raw = detail.value?.title?.trim() ?? ''
  const match = raw.match(/^(.+?)\s*[（(]([^）)]+)[）)]$/)
  if (!match) return { main: raw, edition: '' }
  return { main: match[1]!.trim(), edition: match[2]!.trim() }
})
const materialProfile = computed(() => getCuratorialMaterialProfile(artifact.value?.slug))

const editorialCoverOverrides: Record<string, string> = {
  'heluo-bronze-ding': '/media/editorial/explore-bronze-ding-user-v2.webp',
  'water-bird-bronze': '/media/editorial/explore-water-bird-bronze-user-v2.webp',
  'heluo-bronze-jue': '/media/editorial/explore-bronze-jue-user-v2.webp',
  'river-map-jade-bi': '/media/editorial/explore-jade-bi-user-v2.webp',
  'painted-pottery-water-jar': '/media/editorial/explore-painted-pottery-jar-user-v2.webp',
  'river-map-pattern-stone': '/media/editorial/explore-river-map-stone-user-v2.webp',
  'why-negative-space-matters': '/media/editorial/explore-jade-bi-user-v2.webp',
  'river-as-timeline': '/media/editorial/explore-river-map-stone-user-v2.webp',
  'how-to-read-bronze': '/media/editorial/explore-bronze-jue-user-v2.webp',
}

const detailCoverUrl = computed(() => {
  if (!detail.value) return ''
  return editorialCoverOverrides[detail.value.slug] ?? detail.value.coverImageUrl
})

const hasStaticLookpoints = computed(() => Boolean(
  LuoshengPreset
  && artifact.value?.slug === GUIDE_ARTIFACT_SLUG
  && artifact.value.exhibits.some(item => item.slug === GUIDE_EXHIBIT_SLUG),
))

function scrollToLookpoints() {
  document.getElementById('luosheng-static-plates')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function cleanCuratorialProse(raw: string): string {
  return raw
    .replace(/(?:当前公开|模型衍生)?\s*(?:v\d+\.\d+)\s*(?:版本)?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const contentBlocks = computed(() => (detail.value?.content.split(/\n\s*\n/).filter(Boolean) ?? []).map((rawBlock) => {
  const text = cleanCuratorialProse(rawBlock)
  return {
    text,
    heading: text.length <= 72 && (text.includes('｜') || text.includes(' | ') || text === '留给观众的问题' || text === 'A Question for the Viewer'),
  }
}))

const questionSplitIndex = computed(() => contentBlocks.value.findIndex((block) => (
  block.heading && (block.text === '留给观众的问题' || block.text === 'A Question for the Viewer')
)))

const essayBlocks = computed(() => {
  const idx = questionSplitIndex.value
  return idx >= 0 ? contentBlocks.value.slice(0, idx) : contentBlocks.value
})

const firstProseBlockIndex = computed(() => essayBlocks.value.findIndex((block) => !block.heading))

const viewerQuestion = computed(() => {
  const idx = questionSplitIndex.value
  if (idx < 0) return null
  const heading = contentBlocks.value[idx]!.text
  const paragraphs = contentBlocks.value.slice(idx + 1).map((b) => b.text).filter(Boolean)
  if (!paragraphs.length) return null
  return {
    id: `reading-section-${idx}`,
    heading,
    paragraphs,
    promptText: paragraphs.join(' '),
  }
})

let cancelExhibitPrefetch: (() => void) | undefined
function warmRelatedExhibit(exhibitSlug: string, coverUrl?: string | null) {
  cancelExhibitPrefetch?.()
  const path = `/exhibits/${encodeURIComponent(exhibitSlug)}`
  cancelExhibitPrefetch = schedulePrefetch(path, () => apiGet(path), { delayMs: 90, imageUrl: coverUrl })
}
function enterExhibitTransition(artifactSlug: string) {
  markActiveArtifactPlate(artifactSlug)
}
function askLuoshengViewerQuestion(event: MouseEvent) {
  if (!guideStore || !viewerQuestion.value) return
  const titlePrefix = detail.value?.title ? `关于《${detail.value.title}》：` : ''
  const prompt = isEnglish.value
    ? `About "${detail.value?.title ?? 'this object'}": ${viewerQuestion.value.promptText}`
    : `${titlePrefix}${viewerQuestion.value.promptText}`
  guideStore.openGuide(event.currentTarget as HTMLElement, prompt)
}

const localizedExhibit = (exhibit: ArtifactDetail['exhibits'][number]) => localizedContent(exhibit, locale.value)
const exhibitCoverOverrides: Record<string, string> = {
  'heluo-bronze-ding-3d': '/media/editorial/explore-bronze-ding-user-v2.webp',
  'river-map-stone-raking': '/media/editorial/explore-river-map-stone-user-v2.webp',
}
const exhibitThumb = (exhibit: ArtifactDetail['exhibits'][number]) => exhibitCoverOverrides[exhibit.slug] ?? exhibit.coverImageUrl

const contents = computed(() => contentBlocks.value.flatMap((block, index) => block.heading ? [{ title: block.text, id: `reading-section-${index}` }] : []))
const ARTIFACT_NARRATION_MAP: Record<string, NarrationClipId> = {
  'heluo-bronze-ding': 'artifact-bronze-ding',
  'river-map-jade-bi': 'artifact-jade-bi',
  'water-bird-bronze': 'artifact-water-bird',
}
const detailNarrationClipId = computed<NarrationClipId | null>(() => {
  if (!artifact.value) return null
  return ARTIFACT_NARRATION_MAP[artifact.value.slug] ?? null
})
const activeSectionIndex = computed(() => {
  if (!contents.value.length) return 0
  const idx = contents.value.findIndex((item) => item.id === activeSectionId.value)
  return idx >= 0 ? idx : 0
})
const scrollytellingFocal = computed(() => (
  detail.value ? resolveScrollytellingFocalPoint(detail.value.slug, activeSectionIndex.value) : null
))
const scrollytellingImageStyle = computed(() => {
  const focal = scrollytellingFocal.value
  if (!focal) return undefined
  return {
    transformOrigin: `${focal.originX}% ${focal.originY}%`,
    transform: `scale(${focal.scale})`,
  }
})
function handleLoupeFeedback(payload: { kind: 'toggle' | 'zoom' | 'lightbox-open' | 'lightbox-close'; zoom?: number }) {
  if (payload.kind === 'zoom') {
    void audioSystem.playSpatialCue('raking-tick', { volume: 0.14 })
    return
  }
  void audioSystem.playSpatialCue('loupe-latch', { volume: 0.2 })
}
const isConcept = computed(() => (artifact.value ?? article.value)?.title.includes('概念展品') ?? false)
const bookmarks = useCuratorialBookmarks()
const currentBookmarkKind = computed(() => (isArtifact.value ? 'artifact' : 'article') as 'artifact' | 'article')
const savedInJournal = computed(() => (
  detail.value ? bookmarks.isBookmarked(currentBookmarkKind.value, detail.value.slug) : false
))
function toggleDetailBookmark() {
  const raw = artifact.value ?? article.value
  if (!raw || !detail.value) return
  bookmarks.toggleBookmark({
    kind: currentBookmarkKind.value,
    slug: raw.slug,
    title: raw.title,
    titleEn: raw.titleEn || detail.value.title,
    subtitle: raw.category.name,
    subtitleEn: raw.category.nameEn || raw.category.name,
    imageUrl: detailCoverUrl.value,
    path: route.path,
  })
}

function returnToCollection() {
  const previous = window.history.state?.back
  if (typeof previous === 'string' && (previous === '/explore' || previous.startsWith('/explore?'))) router.back()
  else void router.push('/explore')
}

watch([detail, locale], () => {
  if (!detail.value) return
  document.title = `${detail.value.title} | ${isEnglish.value ? 'Heluo Digital Museum' : '河洛数字博物馆'}`
  document.querySelector('meta[name="description"]')?.setAttribute('content', detail.value.summary)
}, { flush: 'post' })

function canAnimateContentReveal(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return false
  if (document.documentElement.dataset.motionTier === 'static') return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

let narrativeObserver: IntersectionObserver | undefined

function setupScrollNarrative() {
  narrativeObserver?.disconnect()
  narrativeObserver = undefined
  if (!root.value || !detail.value) return
  narrativeCue = 'opened'
  void audioSystem.playNarrative('opening', { volume: 0.26 })

  if (typeof IntersectionObserver !== 'function') return
  const animateReveal = canAnimateContentReveal()
  const targets = root.value.querySelectorAll<HTMLElement>(
    '[data-motion="facts"], [data-motion="paragraph"], [data-motion="related"]',
  )
  if (!targets.length) return

  narrativeObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const el = entry.target as HTMLElement
      el.classList.add('is-revealed')
      if (animateReveal && typeof el.animate === 'function') {
        el.animate(
          [{ opacity: 0.15, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        )
      }
      if (el.dataset.motion === 'related' && narrativeCue !== 'ended') {
        narrativeCue = 'ended'
        void audioSystem.playNarrative('ending', { volume: 0.28 })
      }
      narrativeObserver?.unobserve(el)
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.08 })

  targets.forEach((el) => narrativeObserver?.observe(el))
}

let detailRequestId = 0
async function loadDetail() {
  const requestId = ++detailRequestId
  const path = route.path
  const slug = String(route.params.slug)
  const apiPath = isArtifact.value
    ? `/artifacts/${encodeURIComponent(slug)}`
    : `/articles/${encodeURIComponent(slug)}`

  error.value = ''
  imageFailed.value = false
  activeSectionId.value = ''
  narrativeCue = 'idle'
  audio.stopNarration()

  const cached = isArtifact.value
    ? readPrefetchCache<ArtifactDetail>(apiPath)
    : readPrefetchCache<ArticleDetail>(apiPath)

  if (cached) {
    if (isArtifact.value) {
      artifact.value = cached as ArtifactDetail
      article.value = null
    } else {
      article.value = cached as ArticleDetail
      artifact.value = null
    }
    loading.value = false
    await nextTick()
    if (contents.value.length) activeSectionId.value = contents.value[0]!.id
    setupScrollNarrative()
    return
  }

  loading.value = true
  artifact.value = null
  article.value = null
  try {
    if (isArtifact.value) {
      const data = await apiGet<ArtifactDetail>(apiPath)
      if (requestId === detailRequestId) artifact.value = data
    } else {
      const data = await apiGet<ArticleDetail>(apiPath)
      if (requestId === detailRequestId) article.value = data
    }
  } catch (reason) {
    if (requestId === detailRequestId && path === route.path) {
      error.value = reason instanceof Error ? reason.message : '内容加载失败，请稍后重试。'
    }
  } finally {
    if (requestId !== detailRequestId) return
    loading.value = false
    await nextTick()
    if (contents.value.length) activeSectionId.value = contents.value[0]!.id
    setupScrollNarrative()
  }
}

function updateReadingProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight
  readingProgress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
  if (contents.value.length) {
    const threshold = Math.min(280, Math.max(160, Math.round(window.innerHeight * 0.36)))
    let current = contents.value[0]!.id
    for (const item of contents.value) {
      const el = document.getElementById(item.id)
      if (el && el.getBoundingClientRect().top <= threshold) current = item.id
    }
    if (max > 0 && window.scrollY >= max - 32) {
      current = contents.value[contents.value.length - 1]!.id
    }
    activeSectionId.value = current
  }
}

watch(() => route.path, loadDetail)
onMounted(() => {
  void loadDetail()
  window.addEventListener('scroll', updateReadingProgress, { passive: true })
  updateReadingProgress()
})
onBeforeUnmount(() => {
  cancelExhibitPrefetch?.()
  detailRequestId += 1
  narrativeObserver?.disconnect()
  audio.stopNarration()
  window.removeEventListener('scroll', updateReadingProgress)
})
</script>

<template>
  <LoadingSkeleton v-if="loading" class="detail-state" :lines="6" :label="copy.loading" />
  <section v-else-if="error" class="state-panel detail-state state-panel--action">
    <InlineStatus kind="error" :message="error" />
    <h1>{{ copy.failure }}</h1>
    <p>{{ copy.failureDetail }}</p>
    <div class="detail-state__actions">
      <button type="button" class="fluid-button fluid-button--primary" @click="loadDetail">{{ copy.retry }}</button>
      <RouterLink class="fluid-button fluid-button--secondary" to="/explore">{{ copy.back }}</RouterLink>
    </div>
  </section>

  <div v-else-if="detail" ref="root" class="detail-page-shell" data-motion-page="content-detail">
    <div
      class="reading-progress"
      :style="{ '--progress': readingProgress }"
      role="progressbar"
      :aria-label="copy.reading"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(readingProgress * 100)"
    ></div>

    <article class="detail-page curatorial-enter">
      <RouterLink class="back-link" to="/explore" @click.prevent="returnToCollection">← {{ copy.back }}</RouterLink>

      <!-- Editorial Spread Header: 60% Object Plinth + 40% Museum Plaque -->
      <header class="detail-header" :class="{ 'detail-header--article': !artifact }">
        <div
          class="detail-media surface-plinth"
          data-motion="detail-cover"
          :style="!artifact ? artifactPlateTransitionStyle(detail.slug) : undefined"
        >
          <ArtifactLoupeStage
            v-if="artifact && detailCoverUrl && !imageFailed"
            :src="detailCoverUrl"
            :srcset="mediaSrcset(detailCoverUrl)"
            sizes="(max-width: 760px) calc(100vw - 32px), 720px"
            :alt="detail.title"
            :transition-style="artifactPlateTransitionStyle(detail.slug)"
            @loupe-feedback="handleLoupeFeedback"
            @error="imageFailed = true"
          />
          <img
            v-else-if="detailCoverUrl && !imageFailed"
            :src="detailCoverUrl"
            :srcset="mediaSrcset(detailCoverUrl)"
            sizes="(max-width: 760px) calc(100vw - 32px), 720px"
            :alt="detail.title"
            decoding="async"
            @error="imageFailed = true"
          />
          <p v-else class="detail-image-fallback" role="status">{{ copy.image }}</p>
        </div>

        <div class="detail-header__body" data-motion="detail-header">
          <div class="detail-header__meta">
            <p class="eyebrow">{{ detail.category.name }} · {{ isArtifact ? 'OBJECT ARCHIVE' : 'CURATORIAL JOURNAL' }}</p>
            <span v-if="titleParts.edition" class="detail-edition-tag">{{ titleParts.edition }}</span>
            <span v-if="isConcept" class="detail-concept-tag">{{ copy.conceptBadge }}</span>
          </div>
          <h1>{{ titleParts.main }}</h1>
          <p class="detail-summary">{{ detail.summary }}</p>

          <!-- Specimen Plaque Card -->
          <dl v-if="artifact" class="object-facts" :aria-label="copy.plaqueTitle">
            <div v-if="(detail as ArtifactDetail).period" data-motion="facts"><dt>{{ copy.period }}</dt><dd>{{ (detail as ArtifactDetail).period }}</dd></div>
            <div v-if="(detail as ArtifactDetail).material" data-motion="facts"><dt>{{ copy.material }}</dt><dd>{{ (detail as ArtifactDetail).material }}</dd></div>
            <div v-if="(detail as ArtifactDetail).dimensions" data-motion="facts"><dt>{{ copy.dimensions }}</dt><dd>{{ (detail as ArtifactDetail).dimensions }}</dd></div>
            <div v-if="(detail as ArtifactDetail).collectionLocation" data-motion="facts"><dt>{{ copy.location }}</dt><dd>{{ (detail as ArtifactDetail).collectionLocation }}</dd></div>
          </dl>

          <!-- Mineral Pigment Swatches & Craft Clues -->
          <section
            v-if="artifact && materialProfile"
            class="curatorial-material-block"
            data-testid="artifact-mineral-swatches"
            :aria-label="isEnglish ? 'Mineral palette and craft clues' : '器物矿物色谱与工艺线索'"
          >
            <div class="curatorial-material-block__head">
              <span>{{ isEnglish ? 'MINERAL PALETTE' : '器物矿物色谱' }}</span>
            </div>
            <ul class="mineral-swatch-row mineral-swatch-row--compact">
              <li v-for="swatch in materialProfile.swatches" :key="swatch.nameEn" class="mineral-swatch-item">
                <span class="mineral-swatch-dot" :style="{ background: swatch.oklch }" aria-hidden="true"></span>
                <span class="mineral-swatch-meta">
                  <strong>{{ isEnglish ? swatch.nameEn : swatch.nameZh }}</strong>
                </span>
              </li>
            </ul>
            <ul class="craft-clue-list" :aria-label="isEnglish ? 'Craft clues' : '传统工艺线索'">
              <li v-for="clue in materialProfile.craftClues" :key="clue.en" class="craft-clue-tag">
                {{ isEnglish ? clue.en : clue.zh }}
              </li>
            </ul>
          </section>

          <div class="detail-header__actions">
            <RouterLink
              v-if="artifact && artifact.exhibits.length"
              class="fluid-button fluid-button--primary"
              :to="{ path: `/exhibits/${artifact.exhibits[0]!.slug}`, query: { from: route.path } }"
              @pointerenter="warmRelatedExhibit(artifact.exhibits[0]!.slug, artifact.exhibits[0]!.coverImageUrl)"
              @click="enterExhibitTransition(artifact.slug)"
            >
              {{ copy.enter }} →
            </RouterLink>
            <button
              v-if="hasStaticLookpoints"
              type="button"
              class="fluid-button fluid-button--secondary museum-button"
              @click="scrollToLookpoints"
            >
              {{ isEnglish ? '3 Key Lookpoints ↓' : '查看 3 处细节图版 ↓' }}
            </button>
            <button
              v-else-if="guideStore"
              type="button"
              class="fluid-button fluid-button--secondary museum-button"
              @click="guideStore.openGuide($event.currentTarget as HTMLElement)"
            >
              {{ isEnglish ? 'Ask Luosheng' : '问洛笙' }}
            </button>
            <button
              type="button"
              class="fluid-button fluid-button--secondary museum-button"
              data-testid="detail-bookmark-btn"
              :aria-pressed="savedInJournal"
              @click="toggleDetailBookmark"
            >
              {{ savedInJournal ? (isEnglish ? '★ Saved in Journal' : '★ 已收入手账') : (isEnglish ? '☆ Save to Journal' : '☆ 收入观展手账') }}
            </button>
          </div>

          <NarrationCaptionBar
            v-if="detailNarrationClipId"
            :clip-id="detailNarrationClipId"
            variant="inline"
            :darkroom="false"
            :label-zh="`${titleParts.main} · 策展字幕导览`"
            :label-en="`${titleParts.main} · Curatorial Captions`"
          />
        </div>
      </header>

      <LuoshengPreset
        v-if="hasStaticLookpoints"
        :exhibit-slug="GUIDE_EXHIBIT_SLUG"
      />

      <!-- Long-form Curatorial Reading Layout (68ch + Sticky TOC) -->
      <section class="detail-reading">
        <aside class="detail-aside" data-motion="reading-note">
          <span class="detail-aside__title">{{ copy.contents }}</span>
          <nav v-if="contents.length > 1" class="detail-toc" :aria-label="copy.contents">
            <a
              v-for="item in contents"
              :key="item.id"
              :href="`#${item.id}`"
              :class="{ 'is-active': activeSectionId === item.id }"
            >
              {{ item.title }}
            </a>
          </nav>
          <p v-else class="detail-aside__note">{{ copy.note }}</p>
          <figure
            v-if="detailCoverUrl && !imageFailed && scrollytellingFocal && contents.length > 1"
            class="detail-scrollytelling"
            data-testid="detail-scrollytelling-lens"
            :data-focal-step="activeSectionIndex"
          >
            <div class="detail-scrollytelling__frame">
              <img
                :src="detailCoverUrl"
                :alt="detail.title"
                :style="scrollytellingImageStyle"
                loading="lazy"
                decoding="async"
              />
            </div>
            <figcaption class="detail-scrollytelling__caption">
              <span class="font-mono">{{ String(activeSectionIndex + 1).padStart(2, '0') }} / {{ String(contents.length).padStart(2, '0') }}</span>
              <span>{{ isEnglish ? scrollytellingFocal.captionEn : scrollytellingFocal.captionZh }}</span>
            </figcaption>
          </figure>
          <p v-if="isConcept" class="detail-source">{{ copy.source }}</p>
        </aside>

        <div class="detail-content">
          <template v-for="(block, index) in essayBlocks" :key="`${index}-${block.text}`">
            <h2 v-if="block.heading" :id="`reading-section-${index}`" data-motion="paragraph">{{ block.text }}</h2>
            <p
              v-else
              :class="{
                'detail-content__lead': index === firstProseBlockIndex,
                'detail-content__lead--en': index === firstProseBlockIndex && isEnglish,
              }"
              data-motion="paragraph"
            >
              <PlainTextLinks :text="block.text" :enable-artifact-preview="true" :friendly-source-labels="true" :exclude-slug="detail.slug" />
            </p>
          </template>

          <!-- Cinnabar-Ruled End-of-Essay Curatorial Question Note -->
          <aside
            v-if="viewerQuestion"
            :id="viewerQuestion.id"
            class="curatorial-question-note"
            data-testid="curatorial-question-note"
          >
            <div class="curatorial-question-note__head">
              <span class="curatorial-question-note__seal">{{ viewerQuestion.heading }}</span>
              <span class="font-mono">{{ isEnglish ? 'CURATORIAL MARGINALIA' : '朱砂策展批注笺' }}</span>
            </div>
            <p
              v-for="(paragraph, pIdx) in viewerQuestion.paragraphs"
              :key="pIdx"
              class="curatorial-question-note__body"
            >
              <PlainTextLinks :text="paragraph" :enable-artifact-preview="true" :friendly-source-labels="true" :exclude-slug="detail.slug" />
            </p>
            <button
              v-if="guideStore"
              type="button"
              class="curatorial-question-note__ask"
              data-testid="ask-luosheng-viewer-question"
              @click="askLuoshengViewerQuestion"
            >
              {{ isEnglish ? 'Ask Luosheng this question →' : '带着这个问题问洛笙 →' }}
            </button>
          </aside>
        </div>
      </section>

      <!-- Dual Closing Cards: Related 3D Exhibit + Visit Booking -->
      <div class="detail-closing" :class="{ 'detail-closing--single': !(artifact && artifact.exhibits.length) }">
        <section v-if="artifact && artifact.exhibits.length" class="related-exhibits">
          <p class="eyebrow" data-motion="related-heading">{{ copy.related }}</p>
          <h2 data-motion="related-heading">{{ copy.next }}</h2>
          <RouterLink
            v-for="exhibit in artifact.exhibits"
            :key="exhibit.slug"
            class="related-exhibit"
            data-motion="related"
            :to="`/exhibits/${exhibit.slug}`"
          >
            <img
              v-if="exhibitThumb(exhibit)"
              data-motion="related-media"
              :src="exhibitThumb(exhibit)"
              :alt="localizedExhibit(exhibit).title"
              decoding="async"
            />
            <div data-motion="related-copy">
              <h3>{{ localizedExhibit(exhibit).title }}</h3>
              <p>{{ localizedExhibit(exhibit).summary }}</p>
              <span class="related-exhibit__cta">{{ copy.enter }} →</span>
            </div>
          </RouterLink>
        </section>

        <section class="detail-cta" data-motion="cta">
          <div class="detail-cta__copy">
            <p class="eyebrow">{{ copy.visitEyebrow }}</p>
            <h2>{{ copy.booking }}</h2>
            <p>{{ copy.visit }}</p>
          </div>
          <RouterLink class="fluid-button fluid-button--primary" to="/appointment">{{ copy.booking }} →</RouterLink>
        </section>
      </div>
    </article>
  </div>
</template>

<style scoped>
.detail-state {
  width: min(calc(100% - 4rem), 760px);
  margin: var(--space-10) auto;
}

.detail-state__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.detail-page-shell {
  background: transparent;
  color: var(--ink-secondary);
}

/* Fixed 2px Seal-Cinnabar Reading Progress Hairline */
.reading-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 90;
  height: 2px;
  pointer-events: none;
  background: transparent;
}

.reading-progress::before {
  content: '';
  display: block;
  width: 100%;
  height: 100%;
  background: var(--accent-seal);
  transform-origin: left;
  transform: scaleX(var(--progress, 0));
  transition: transform 160ms linear;
}

.detail-page {
  width: min(calc(100% - 4rem), var(--container-max));
  margin: 0 auto;
  padding: clamp(2rem, 4vw, 3rem) 0 clamp(4rem, 7vw, 6rem);
}

.back-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-min);
  margin-bottom: var(--space-6);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink-muted);
  transition: color var(--duration-fast) var(--ease-curatorial);
}

.back-link:hover {
  color: var(--ink-primary);
}

/* ── Spread Header (60% Plinth / 40% Plaque) ── */
.detail-header {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: clamp(2rem, 5vw, 4rem);
  align-items: start;
  padding-bottom: clamp(2.5rem, 5vw, 4rem);
  border-bottom: 1px solid var(--border-hairline);
}

.detail-media {
  position: relative;
  min-height: 360px;
  max-height: 540px;
  display: grid;
  place-items: center;
  padding: var(--space-6);
  background-color: var(--surface-vitrine);
  background-image: var(--surface-vitrine-spotlight);
  box-shadow: var(--shadow-md);
}

.detail-media::before {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 7%;
  width: 56%;
  height: 13%;
  transform: translateX(-50%);
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  background: radial-gradient(
    ellipse at center,
    var(--plinth-contact-shadow) 0%,
    color-mix(in oklch, var(--plinth-contact-shadow) 40%, transparent) 50%,
    transparent 76%
  );
}

.detail-media img {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  max-height: 484px;
  object-fit: contain;
  border-radius: var(--radius-xs);
  -webkit-mask-image: radial-gradient(ellipse 84% 84% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
  mask-image: radial-gradient(ellipse 84% 84% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
  filter: drop-shadow(0 20px 28px var(--plinth-contact-shadow));
}

.detail-header__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.detail-concept-tag,
.detail-edition-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.625rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--surface-subtle);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--ink-secondary);
}

.detail-image-fallback {
  padding: var(--space-8);
  color: var(--ink-muted);
  font-size: var(--text-sm);
}

.detail-header__body {
  display: grid;
  gap: var(--space-4);
  padding: clamp(1.5rem, 3vw, 2.25rem);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-lg);
  background: var(--surface-elevated);
  box-shadow: var(--card-frame-sheen), var(--shadow-sm);
}

.detail-header__body h1 {
  font-size: clamp(1.875rem, 3vw, 2.5rem);
  line-height: 1.2;
  text-wrap: balance;
}

.detail-summary {
  font-size: var(--text-md);
  line-height: 1.8;
  color: var(--ink-secondary);
}

/* Specimen Plaque Grid — Ruled Divider Style (Flat, Zero Nested Boxes) */
.object-facts {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3) var(--space-5);
  margin: var(--space-1) 0;
  padding: var(--space-3) 0;
  border-top: 1px solid var(--border-hairline);
  border-bottom: 1px solid var(--border-hairline);
  background: transparent;
}

.object-facts > div {
  display: grid;
  gap: 0.18rem;
  padding: 0;
  background: transparent;
}

.mineral-swatch-row--compact {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem var(--space-4);
}

.object-facts dt {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}

.object-facts dd {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--ink-primary);
}

.detail-header__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding-top: var(--space-2);
}

/* ── Long-form Reading Body (68ch + Sticky TOC) ── */
.detail-reading {
  display: grid;
  grid-template-columns: 260px minmax(0, var(--reading-max));
  justify-content: space-between;
  gap: clamp(2.5rem, 5vw, 5rem);
  padding-block: clamp(3rem, 6vw, 4.5rem);
}

.detail-aside {
  position: sticky;
  top: calc(var(--header-height) + var(--space-6));
  align-self: start;
  display: grid;
  gap: var(--space-4);
}

.detail-aside__title {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent-bronze);
}

.detail-toc {
  display: grid;
  gap: 0.25rem;
  border-left: 1px solid var(--border-hairline);
}

.detail-toc a {
  display: block;
  padding: 0.375rem 0 0.375rem var(--space-4);
  margin-left: -1px;
  border-left: 2px solid transparent;
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--ink-muted);
  text-wrap: pretty;
  transition: color var(--duration-fast) var(--ease-curatorial),
              border-color var(--duration-fast) var(--ease-curatorial);
}

.detail-toc a:hover,
.detail-toc a.is-active {
  color: var(--ink-primary);
  border-left-color: var(--accent-bronze);
  font-weight: 600;
}

.detail-aside__note,
.detail-source {
  font-size: var(--text-xs);
  line-height: 1.7;
  color: var(--ink-muted);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-hairline);
}

.detail-scrollytelling {
  margin: 0;
  display: grid;
  gap: 0.5rem;
  padding: 0.65rem;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  background: var(--surface-elevated);
}

.detail-scrollytelling__frame {
  position: relative;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border-radius: var(--radius-xs);
  background: var(--surface-vitrine);
}

.detail-scrollytelling__frame img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  transition: transform 640ms var(--ease-curatorial);
}

.detail-scrollytelling__caption {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  font-size: var(--text-xs);
  line-height: 1.45;
  color: var(--ink-secondary);
}

.detail-scrollytelling__caption .font-mono {
  color: var(--accent-bronze);
  flex-shrink: 0;
}

@media (max-width: 1099px) {
  .detail-scrollytelling {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .detail-scrollytelling__frame img {
    transform: none !important;
    transition: none;
  }
}

.detail-content {
  display: grid;
  gap: var(--space-5);
  max-width: var(--reading-max);
  font-size: var(--text-md);
  line-height: 1.9;
  color: var(--ink-secondary);
}

.detail-content h2 {
  position: relative;
  margin-top: var(--space-6);
  padding-left: var(--space-4);
  font-size: var(--text-xl);
  line-height: 1.35;
  color: var(--ink-primary);
  scroll-margin-top: 96px;
}

.detail-content h2::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.2em;
  bottom: 0.2em;
  width: 3px;
  border-radius: 2px;
  background: var(--accent-bronze);
}

.detail-header--article {
  align-items: center;
}

.detail-content__lead {
  font-size: 1.0625rem;
  color: var(--ink-primary);
}

.detail-content__lead::first-letter {
  float: left;
  margin: 0.06em 0.45rem 0 0;
  padding: 0;
  border: 0;
  background: transparent;
  font-family: var(--font-display);
  font-size: 2.55rem;
  font-weight: 600;
  line-height: 0.92;
  color: var(--ink-primary);
}

.detail-content__lead--en::first-letter {
  margin-right: 0.36rem;
  padding: 0;
}

/* ── Bottom Closing Cards ── */
.detail-closing {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: var(--space-6);
  padding-top: var(--space-8);
  border-top: 1px solid var(--border-hairline);
}

.detail-closing--single {
  grid-template-columns: 1fr;
}

.detail-closing--single .detail-cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
}

.detail-cta__copy {
  display: grid;
  gap: var(--space-2);
  max-width: 56ch;
}

.related-exhibits,
.detail-cta {
  display: grid;
  align-content: start;
  gap: var(--space-4);
  padding: var(--space-6);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-md);
  background: var(--surface-elevated);
}

.related-exhibits h2,
.detail-cta h2 {
  font-size: var(--text-xl);
}

.related-exhibit {
  display: grid;
  grid-template-columns: 132px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: center;
  padding: var(--space-3);
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  transition: border-color var(--duration-ui) var(--ease-curatorial);
}

.related-exhibit:hover {
  border-color: var(--accent-bronze);
}

.related-exhibit img {
  width: 132px;
  height: 96px;
  padding: 6px;
  border-radius: var(--radius-xs);
  object-fit: contain;
  background: radial-gradient(circle at 50% 42%, oklch(20% 0.008 238), oklch(10% 0.005 238));
}

.related-exhibit h3 {
  font-family: var(--font-display);
  font-size: var(--text-md);
  margin-bottom: 0.25rem;
}

.related-exhibit p {
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--ink-muted);
  margin-bottom: var(--space-2);
}

.related-exhibit__cta {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--accent-jade);
}

.detail-cta p:not(.eyebrow) {
  font-size: var(--text-sm);
  line-height: 1.75;
  color: var(--ink-secondary);
}

.detail-cta a {
  justify-self: start;
}

/* ── Responsive ── */
@media (max-width: 960px) {
  .detail-header,
  .detail-reading,
  .detail-closing {
    grid-template-columns: 1fr;
  }

  .detail-aside {
    position: static;
    padding-bottom: var(--space-5);
    border-bottom: 1px solid var(--border-hairline);
  }

  .detail-toc a {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 0.5rem 0 0.5rem var(--space-4);
  }

  .detail-source a {
    overflow-wrap: anywhere;
    word-break: break-word;
  }
}

@media (max-width: 760px) {
  .detail-page,
  .detail-state {
    width: calc(100% - 2rem);
  }

  .object-facts {
    grid-template-columns: 1fr;
  }

  .related-exhibit {
    grid-template-columns: 1fr;
  }

  .related-exhibit img {
    width: 100%;
    height: 160px;
  }
}
</style>
