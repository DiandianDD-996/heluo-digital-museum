<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import HomeActionIcon from '../HomeActionIcon.vue'

interface CuratedCopy {
  curation: string
  note: string
  closeLabel: string
  closeTitle: string
  closeText: string
  closeNote: string
  closePlaqueType: string
  closePlaqueMaterial: string
  closeAction: string
  close3dAction: string
  observations: Array<{ label: string; detail: string }>
  themesIntro: string
  visitTitle: string
  visitText: string
  visitCta: string
}

defineProps<{
  locale: string
  copy: CuratedCopy
}>()

const activeObservation = ref(0)
const closeupZoomed = ref(false)
const observationParts = ['ear', 'motif', 'feet'] as const
type ObservationPart = (typeof observationParts)[number]
const activeObservationPart = computed<ObservationPart>(() => observationParts[activeObservation.value] ?? 'motif')

const closeupCameraMap: Record<ObservationPart, { origin: string; scale: number; spotX: string; spotY: string; labelZh: string; labelEn: string }> = {
  ear: { origin: '50% 18%', scale: 1.44, spotX: '50%', spotY: '20%', labelZh: '局部推镜 · 立耳轮廓', labelEn: 'Macro Focus · Upright Handles' },
  motif: { origin: '50% 48%', scale: 1.52, spotX: '50%', spotY: '48%', labelZh: '局部推镜 · 器腹饕餮纹', labelEn: 'Macro Focus · Taotie Relief' },
  feet: { origin: '50% 84%', scale: 1.48, spotX: '50%', spotY: '82%', labelZh: '局部推镜 · 三足合范', labelEn: 'Macro Focus · Tripod Legs' },
}
const activeCloseupCamera = computed(() => closeupCameraMap[activeObservationPart.value])

function selectObservation(index: number) {
  if (activeObservation.value === index) {
    closeupZoomed.value = !closeupZoomed.value
    return
  }
  activeObservation.value = index
  closeupZoomed.value = true
}

const closeupStageStyle = computed(() => {
  const cam = activeCloseupCamera.value
  return {
    '--closeup-origin': cam.origin,
    '--closeup-scale': closeupZoomed.value ? String(cam.scale) : '1',
    '--closeup-spot-x': cam.spotX,
    '--closeup-spot-y': cam.spotY,
  }
})

function featureCardsFor(locale: string) {
  return locale === 'zh-CN'
    ? [
        { index: '01', category: 'BRONZE', material: 'bronze' as const, title: '青铜礼器', text: '礼乐承载，制度与信仰', image: '/media/editorial/explore-bronze-jue-user-v2.webp', srcset: '/media/responsive/explore-bronze-jue-user-v2-320w.webp 320w, /media/responsive/explore-bronze-jue-user-v2-640w.webp 640w, /media/responsive/explore-bronze-jue-user-v2-960w.webp 960w', to: '/explore' },
        { index: '02', category: 'JADE', material: 'jade' as const, title: '玉石意象', text: '温润致远，观念与美学', image: '/media/editorial/explore-jade-bi-user-v2.webp', srcset: '/media/responsive/explore-jade-bi-user-v2-320w.webp 320w, /media/responsive/explore-jade-bi-user-v2-640w.webp 640w, /media/responsive/explore-jade-bi-user-v2-960w.webp 960w', to: '/explore' },
        { index: '03', category: 'RIVER', material: 'ink' as const, title: '河洛故事', text: '从地理到文脉，河洛的千年流转', image: '/media/editorial/heluo-river-map-home-640w-v1.webp', srcset: '/media/editorial/heluo-river-map-home-192w-v1.webp 192w, /media/editorial/heluo-river-map-home-384w-v1.webp 384w, /media/editorial/heluo-river-map-home-640w-v1.webp 640w', to: '/explore' },
      ]
    : [
        { index: '01', category: 'BRONZE', material: 'bronze' as const, title: 'Bronze rituals', text: 'Ritual order and belief', image: '/media/editorial/explore-bronze-jue-user-v2.webp', srcset: '/media/responsive/explore-bronze-jue-user-v2-320w.webp 320w, /media/responsive/explore-bronze-jue-user-v2-640w.webp 640w, /media/responsive/explore-bronze-jue-user-v2-960w.webp 960w', to: '/explore' },
        { index: '02', category: 'JADE', material: 'jade' as const, title: 'Jade imagery', text: 'Ideas and aesthetics', image: '/media/editorial/explore-jade-bi-user-v2.webp', srcset: '/media/responsive/explore-jade-bi-user-v2-320w.webp 320w, /media/responsive/explore-jade-bi-user-v2-640w.webp 640w, /media/responsive/explore-jade-bi-user-v2-960w.webp 960w', to: '/explore' },
        { index: '03', category: 'RIVER', material: 'ink' as const, title: 'Heluo stories', text: 'A river of cultural memory', image: '/media/editorial/heluo-river-map-home-640w-v1.webp', srcset: '/media/editorial/heluo-river-map-home-192w-v1.webp 192w, /media/editorial/heluo-river-map-home-384w-v1.webp 384w, /media/editorial/heluo-river-map-home-640w-v1.webp 640w', to: '/explore' },
      ]
}

function trackAmbientSurface(event: PointerEvent) {
  if (event.pointerType && event.pointerType !== 'mouse') return
  const target = event.currentTarget as HTMLElement | null
  if (!target) return
  const rect = target.getBoundingClientRect()
  const x = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * 100 : 50
  const y = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * 100 : 50
  target.style.setProperty('--surface-mx', `${x.toFixed(1)}%`)
  target.style.setProperty('--surface-my', `${y.toFixed(1)}%`)
  target.dataset.ambientLit = 'true'
}

function clearAmbientSurface(event: PointerEvent) {
  const target = event.currentTarget as HTMLElement | null
  target?.removeAttribute('data-ambient-lit')
}
</script>

<template>
  <div class="home-curated-chapters">
    <!-- Chapter Cadence I: 礼 · 玉 · 河 · 洛 -->
    <div class="home-chapter-folio home-content" aria-hidden="true">
      <span class="home-chapter-folio__glyphs">{{ locale === 'zh-CN' ? '礼 · 玉 · 河 · 洛' : 'RITUAL · JADE · RIVER · HELUO' }}</span>
      <i class="home-chapter-folio__rule"></i>
      <span class="home-chapter-folio__index font-mono">{{ locale === 'zh-CN' ? '卷壹 · 礼器精读' : 'CHAPTER I · BRONZE CLOSE-UP' }}</span>
    </div>

    <!-- Section 2: 5:7 Asymmetric Object Close-up with Synchronized Macro Push-In -->
    <section class="home-closeup home-content" aria-labelledby="closeup-title">
      <figure
        class="home-closeup__figure surface-plinth"
        @pointermove="trackAmbientSurface"
        @pointerleave="clearAmbientSurface"
      >
        <div
          class="home-closeup__stage vitrine-contact-stage"
          :class="{ 'is-focused': closeupZoomed }"
          :data-focus-part="activeObservationPart"
          :style="closeupStageStyle"
        >
          <img
            src="/media/editorial/explore-bronze-ding-user-v2.webp"
            srcset="/media/responsive/explore-bronze-ding-user-v2-320w.webp 320w, /media/responsive/explore-bronze-ding-user-v2-640w.webp 640w, /media/responsive/explore-bronze-ding-user-v2-960w.webp 960w"
            sizes="(max-width: 760px) calc(100vw - 40px), 480px"
            width="640"
            height="640"
            :alt="copy.closeNote"
            loading="lazy"
            decoding="async"
          />
          <div class="home-closeup__focus-beam" aria-hidden="true"></div>
          <button
            type="button"
            class="home-closeup__zoom-pill font-mono"
            data-glass="dark"
            :aria-pressed="closeupZoomed"
            @click="closeupZoomed = !closeupZoomed"
          >
            {{ closeupZoomed ? (locale === 'zh-CN' ? activeCloseupCamera.labelZh : activeCloseupCamera.labelEn) : (locale === 'zh-CN' ? '全器总览 · 点击推镜' : 'Full Vessel · Click to Zoom') }}
          </button>
        </div>
        <figcaption class="home-closeup__plaque">
          <span class="home-closeup__plaque-type">{{ copy.closePlaqueType }}</span>
          <span class="home-closeup__plaque-meta">{{ copy.closePlaqueMaterial }} · {{ copy.closeNote }}</span>
        </figcaption>
      </figure>

      <div class="home-closeup__copy">
        <h2 id="closeup-title">{{ copy.closeTitle }}</h2>
        <p class="home-closeup__text">{{ copy.closeText }}</p>

        <div class="home-closeup__prompts" role="tablist" :aria-label="copy.closeLabel">
          <button
            v-for="(item, idx) in copy.observations"
            :key="item.label"
            type="button"
            role="tab"
            :aria-selected="activeObservation === idx"
            class="home-closeup__chip"
            :class="{ 'is-active': activeObservation === idx }"
            @click="selectObservation(idx)"
          >
            <span>{{ item.label }}</span>
          </button>
        </div>
        <p class="home-closeup__prompt-detail" role="tabpanel">
          {{ copy.observations[activeObservation]?.detail }}
        </p>

        <div class="home-closeup__actions">
          <RouterLink class="home-inline-primary" to="/artifacts/heluo-bronze-ding">
            <HomeActionIcon name="exhibit" />
            <span>{{ copy.closeAction }}</span>
            <HomeActionIcon name="next" />
          </RouterLink>
          <RouterLink
            class="home-inline-link"
            :to="{ path: '/exhibits/heluo-bronze-ding-3d', query: { focus: activeObservationPart } }"
          >
            <span>{{ copy.close3dAction }}</span>
            <HomeActionIcon name="next" />
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- Chapter Cadence II -->
    <div class="home-chapter-folio home-content" aria-hidden="true">
      <span class="home-chapter-folio__glyphs">{{ locale === 'zh-CN' ? '玉 · 河 · 洛' : 'JADE · RIVER · HELUO' }}</span>
      <i class="home-chapter-folio__rule"></i>
      <span class="home-chapter-folio__index font-mono">{{ locale === 'zh-CN' ? '卷贰 · 三脉馆藏' : 'CHAPTER II · THREE THREADS' }}</span>
    </div>

    <!-- Section 3: 1.35fr : 1fr : 1fr Golden Three-Column Theme Gallery -->
    <section
      class="home-themes home-content"
      aria-labelledby="curation-title"
    >
      <header class="home-section-heading">
        <h2 id="curation-title">{{ copy.note }}</h2>
        <p class="home-section-heading__sub">{{ copy.themesIntro }}</p>
      </header>

      <div class="home-themes__grid">
        <RouterLink
          v-for="card in featureCardsFor(locale)"
          :key="card.index"
          v-artifact-awaken="{ material: card.material }"
          :to="{ path: card.to, query: { category: card.category } }"
          class="home-theme"
        >
          <div
            class="home-theme__media surface-plinth vitrine-contact-stage"
            :class="{ 'home-theme__media--panoramic': card.category === 'RIVER' }"
          >
            <img
              :src="card.image"
              :srcset="card.srcset"
              sizes="(max-width: 760px) 112px, (max-width: 1100px) 30vw, 380px"
              width="384"
              height="384"
              alt=""
              loading="eager"
              decoding="async"
            />
          </div>
          <div class="home-theme__copy">
            <h3>{{ card.title }}</h3>
            <p>{{ card.text }}</p>
          </div>
          <HomeActionIcon name="next" class="home-theme__arrow" />
        </RouterLink>
      </div>
    </section>

    <!-- Section 4: Curatorial Visit Invitation Band -->
    <section class="home-visit-wrap home-content">
      <div class="home-visit">
        <i class="home-visit__rule" aria-hidden="true"></i>
        <div class="home-visit__copy">
          <h2>{{ copy.visitTitle }}</h2>
          <p>{{ copy.visitText }}</p>
        </div>
        <RouterLink class="home-visit__cta" to="/appointment">
          <HomeActionIcon name="calendar" />
          <span>{{ copy.visitCta }}</span>
          <HomeActionIcon name="next" />
        </RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home-curated-chapters { display: contents; }
.home-curated-chapters svg { width: 18px; height: 18px; flex-shrink: 0; }
.home-content {
  width: min(calc(100% - 4rem), var(--container-max));
  margin-inline: auto;
}
.home-chapter-folio {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding-top: clamp(2.25rem, 4.5vw, 3.5rem);
  color: var(--ink-muted);
}

.home-chapter-folio__glyphs {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  font-weight: 600;
  letter-spacing: 0.28em;
  color: var(--accent-bronze);
  white-space: nowrap;
}

.home-chapter-folio__rule {
  flex: 1 1 auto;
  height: 1px;
  background: linear-gradient(90deg, var(--border-strong) 0%, transparent 100%);
}

.home-chapter-folio__index {
  font-size: var(--text-xs);
  letter-spacing: 0.14em;
  color: var(--ink-muted);
  white-space: nowrap;
}

.home-chapter-folio:lang(en) :is(.home-chapter-folio__glyphs, .home-chapter-folio__index) {
  white-space: normal;
  overflow-wrap: anywhere;
}

@media (max-width: 560px) {
  .home-chapter-folio:lang(en) {
    display: grid;
    gap: var(--space-2);
  }

  .home-chapter-folio:lang(en) :is(.home-chapter-folio__glyphs, .home-chapter-folio__index) {
    letter-spacing: 0.1em;
  }

  .home-chapter-folio:lang(en) .home-chapter-folio__rule {
    width: 100%;
  }
}

.home-closeup {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: clamp(2.5rem, 6vw, 5.5rem);
  align-items: center;
  padding-block: clamp(4rem, 8vw, 6.5rem);
}

.home-closeup__figure {
  position: relative;
  display: flex;
  flex-direction: column;
  margin: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-md);
}

.home-closeup__stage {
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  aspect-ratio: 5 / 5;
  padding: 0;
  background-color: var(--surface-vitrine);
  background-image: var(--surface-vitrine-spotlight);
  background-repeat: no-repeat;
  background-size: 100% 100%;
  overflow: hidden;
}

.home-closeup__stage::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  box-shadow: inset 0 1px 0 oklch(100% 0 0 / 0.08), inset 0 -18px 36px oklch(6% 0.005 238 / 0.38);
}

.home-closeup__stage img {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  max-height: none;
  object-fit: cover;
  transform-origin: var(--closeup-origin, 50% 50%);
  transform: scale(var(--closeup-scale, 1));
  transition: transform 620ms var(--ease-curatorial), transform-origin 620ms var(--ease-curatorial);
}

.home-closeup__focus-beam {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle 36% at var(--closeup-spot-x, 50%) var(--closeup-spot-y, 50%),
    oklch(86% 0.056 78 / 0.14) 0%,
    transparent 56%,
    oklch(8% 0.006 238 / 0.44) 100%
  );
  transition: opacity 420ms var(--ease-curatorial);
}

.home-closeup__stage.is-focused .home-closeup__focus-beam {
  opacity: 1;
}

.home-closeup__zoom-pill {
  position: absolute;
  left: var(--space-3);
  bottom: var(--space-3);
  z-index: 3;
  min-height: 36px;
  padding: 0 0.75rem;
  border-radius: var(--radius-pill);
  color: var(--ink-on-dark);
  font-size: var(--text-xs);
  letter-spacing: 0.04em;
  cursor: pointer;
}

@media (pointer: coarse) {
  .home-closeup__zoom-pill {
    min-block-size: var(--control-min);
    min-inline-size: var(--control-min);
  }
}

@media (prefers-reduced-motion: reduce) {
  .home-closeup__stage img {
    transform: none;
    transition: none;
  }
}

.home-closeup__plaque {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--border-hairline);
  background-color: var(--surface-elevated);
  box-shadow: var(--card-frame-sheen);
}

.home-closeup__plaque-type {
  font-family: var(--font-display);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--ink-primary);
}

.home-closeup__plaque-meta {
  font-size: var(--text-xs);
  color: var(--ink-muted);
}

.home-closeup__copy h2 {
  margin: var(--space-3) 0 var(--space-5);
  font-size: clamp(2.125rem, 3.6vw, 3rem);
  line-height: 1.2;
  white-space: pre-line;
}

.home-closeup__text {
  max-width: 54ch;
  margin-bottom: var(--space-6);
  font-size: var(--text-md);
  line-height: 1.85;
  color: var(--ink-secondary);
}

.home-closeup__prompts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  margin-bottom: var(--space-4);
  border-bottom: 1px solid var(--border-hairline);
}

.home-closeup__chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 0.125rem;
  border: 0;
  background: transparent;
  color: var(--ink-muted);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  transition: color var(--duration-ui) var(--ease-curatorial);
}

.home-closeup__chip::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: var(--accent-seal);
  transform: scaleX(0);
  transform-origin: left;
  transition: transform var(--duration-ui) var(--ease-curatorial);
}

.home-closeup__chip:hover {
  color: var(--ink-primary);
}

.home-closeup__chip.is-active {
  color: var(--ink-primary);
  font-weight: 600;
}

.home-closeup__chip.is-active::after {
  transform: scaleX(1);
}

.home-closeup__prompt-detail {
  min-height: 3.4em;
  max-width: 52ch;
  margin-bottom: var(--space-6);
  padding: 0;
  border: 0;
  background: transparent;
  font-size: var(--text-sm);
  line-height: 1.8;
  color: var(--ink-secondary);
}

.home-closeup__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4);
}

.home-inline-primary {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: var(--control-min);
  padding: 0 1.25rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-elevated);
  color: var(--ink-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  box-shadow: var(--card-frame-sheen), var(--shadow-xs);
  transition: border-color var(--duration-ui) var(--ease-curatorial),
              background-color var(--duration-ui) var(--ease-curatorial),
              box-shadow var(--duration-ui) var(--ease-curatorial),
              transform var(--duration-ui) var(--ease-curatorial);
}

.home-inline-primary:hover {
  border-color: var(--accent-jade);
  background: var(--surface-elevated);
  box-shadow: var(--card-frame-sheen), var(--shadow-sm);
  transform: translateY(-1px);
}

.home-inline-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: var(--control-min);
  color: var(--accent-jade);
  font-size: var(--text-sm);
  font-weight: 600;
}

.home-inline-link:hover {
  text-decoration: underline;
  text-underline-offset: 5px;
}

/* ── Section 3: Open Architectural Three-Column Theme Gallery (Full-bleed Limestone Band) ── */
.home-themes {
  position: relative;
  isolation: isolate;
  margin-bottom: clamp(3.5rem, 6vw, 5.5rem);
  padding-block: clamp(3.5rem, 6vw, 5.25rem);
}

.home-themes::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 100vw;
  transform: translateX(-50%);
  z-index: -1;
  background:
    linear-gradient(180deg, color-mix(in oklch, var(--surface-stone-band) 86%, transparent) 0%, color-mix(in oklch, var(--surface-stone-band) 52%, transparent) 100%);
  border-top: 1px solid var(--border-hairline);
  border-bottom: 1px solid var(--border-hairline);
  pointer-events: none;
}

.home-section-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: var(--space-8);
  margin-bottom: var(--space-8);
}

.home-section-heading h2 {
  font-size: clamp(1.875rem, 3vw, 2.5rem);
  line-height: 1.22;
}

.home-section-heading > p {
  max-width: 34ch;
  font-size: var(--text-sm);
  line-height: 1.75;
  color: var(--ink-secondary);
  text-wrap: pretty;
}

.home-themes__grid {
  display: grid;
  grid-template-columns: 1.35fr 1fr 1fr;
  gap: var(--space-6);
}

.home-themes__grid > .home-theme:first-child .home-theme__media {
  aspect-ratio: 1.35 / 1;
}

.home-theme {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  align-content: start;
  gap: var(--space-4);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--ink-secondary);
  transition: transform var(--duration-ui) var(--ease-curatorial);
}

.home-theme:hover {
  transform: translateY(-2px);
}

.home-theme__media {
  position: relative;
  grid-column: 1 / -1;
  aspect-ratio: 1 / 1;
  display: grid;
  place-items: center;
  padding: var(--space-5);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-strong);
  background-color: var(--surface-vitrine);
  background-image: var(--surface-vitrine-spotlight);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  transition: border-color var(--duration-ui) var(--ease-curatorial),
              box-shadow var(--duration-ui) var(--ease-curatorial);
}

.home-theme__media--panoramic {
  padding: var(--space-5);
}

.home-theme__media::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  box-shadow: inset 0 1px 0 oklch(100% 0 0 / 0.18), inset 0 -1px 0 oklch(12% 0.01 72 / 0.14);
}

.home-theme:hover .home-theme__media {
  border-color: color-mix(in oklch, var(--accent-bronze) 56%, var(--border-strong));
  box-shadow: var(--shadow-md);
}

.home-theme__media img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  -webkit-mask-image: radial-gradient(ellipse 86% 86% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
  mask-image: radial-gradient(ellipse 86% 86% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
  transition: transform 420ms var(--ease-curatorial);
}

.home-theme__media--panoramic img {
  object-fit: contain;
  object-position: center;
  transform: none;
  -webkit-mask-image: radial-gradient(ellipse 86% 86% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
  mask-image: radial-gradient(ellipse 86% 86% at 50% 50%, oklch(0% 0 0) 58%, oklch(0% 0 0 / 0.72) 78%, transparent 100%);
}

.home-theme__copy {
  display: grid;
  gap: 0.25rem;
}

.home-theme__index {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--accent-bronze);
  letter-spacing: 0.08em;
}

.home-theme__copy h3 {
  margin-bottom: 0.25rem;
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink-primary);
}

.home-theme__copy p {
  font-size: var(--text-sm);
  line-height: 1.65;
  color: var(--ink-muted);
}

.home-theme__arrow {
  margin-top: 0.35rem;
  color: var(--accent-jade);
  transition: transform var(--duration-ui) var(--ease-curatorial);
}

@media (hover: hover) and (pointer: fine) {
  .home-theme:hover .home-theme__media img {
    transform: scale(1.03);
  }

  .home-theme:hover .home-theme__media--panoramic img {
    transform: scale(1.03);
  }

  .home-theme:hover .home-theme__arrow {
    transform: translateX(4px);
  }
}

/* ── Section 4: Open Architectural Visit Invitation Band ── */
.home-visit-wrap {
  padding-bottom: clamp(4rem, 6.5vw, 5.5rem);
}

.home-visit {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-8);
  padding: clamp(2rem, 3.8vw, 3rem) 0;
  background: transparent;
}

.home-visit__rule {
  position: absolute;
  top: 0;
  inset-inline: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--border-strong) 0%, var(--border-hairline) 72%, transparent 100%);
  transform-origin: left center;
  pointer-events: none;
}

.home-visit__copy {
  max-width: 58ch;
}

.home-visit__copy h2 {
  margin: var(--space-2) 0 var(--space-2);
  font-size: clamp(1.625rem, 2.6vw, 2.125rem);
  line-height: 1.28;
  text-wrap: balance;
}

.home-visit__copy p:last-child {
  font-size: var(--text-sm);
  line-height: 1.75;
  color: var(--ink-secondary);
  text-wrap: pretty;
}

.home-visit__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  flex-shrink: 0;
  min-height: 48px;
  padding: 0 1.6rem;
  border-radius: var(--radius-sm);
  background: var(--accent-jade);
  color: var(--accent-jade-ink);
  font-size: var(--text-sm);
  font-weight: 600;
  white-space: nowrap;
  box-shadow: var(--button-tactile-sheen);
  transition: background-color var(--duration-ui) var(--ease-curatorial),
              transform var(--duration-fast) var(--ease-curatorial);
}

.home-visit__cta:hover {
  background: var(--accent-jade-hover);
  transform: translateY(-1px);
}

@media (max-width: 1100px) {
  .home-content { width: calc(100% - 3rem); }
  .home-closeup {
    gap: var(--space-10);
  }

  .home-themes__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .home-themes__grid > .home-theme:first-child .home-theme__media {
    aspect-ratio: 1 / 1;
  }
}

@media (max-width: 760px) {
  .home-content { width: calc(100% - 2rem); }
  .home-chapter-folio {
    padding-top: var(--space-8);
  }

  .home-closeup {
    grid-template-columns: 1fr;
    gap: var(--space-5);
    padding-block: var(--space-6) var(--space-10);
  }

  .home-closeup__stage {
    aspect-ratio: 5 / 4;
    max-height: 280px;
    padding: 0;
  }

  .home-closeup__plaque {
    padding: var(--space-3) var(--space-4);
    justify-content: center;
  }

  .home-closeup__plaque-meta {
    display: none;
  }

  .home-closeup__copy h2 {
    margin: 0 0 var(--space-3);
    font-size: 1.5rem;
    line-height: 1.28;
  }

  .home-closeup__text {
    display: none;
  }

  .home-closeup__prompts {
    gap: var(--space-2) var(--space-4);
    margin-bottom: var(--space-3);
  }

  .home-closeup__chip {
    min-width: 44px;
    padding: 0 0.625rem;
    justify-content: center;
  }

  .home-closeup__prompt-detail {
    min-height: 2.8em;
    margin-bottom: var(--space-5);
  }

  .home-closeup__actions {
    gap: var(--space-3);
  }

  .home-themes {
    margin-bottom: var(--space-8);
    padding-block: var(--space-8);
  }

  .home-section-heading {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
    margin-bottom: var(--space-5);
  }

  .home-section-heading h2 {
    font-size: 1.5rem;
  }

  .home-section-heading > p {
    display: none;
  }

  .home-themes__grid {
    grid-template-columns: 1fr;
    gap: var(--space-4);
  }

  .home-theme {
    grid-template-columns: 112px minmax(0, 1fr) 20px;
    align-items: center;
    gap: var(--space-4);
    padding-bottom: var(--space-4);
    border-bottom: 1px solid var(--border-hairline);
  }

  .home-theme:last-child {
    border-bottom: 0;
    padding-bottom: 0;
  }

  .home-theme__media {
    grid-column: auto;
    aspect-ratio: 1;
    padding: var(--space-2);
  }

  .home-theme__copy {
    flex-direction: column;
    gap: 0.2rem;
  }

  .home-theme__copy h3 {
    font-size: var(--text-md);
    margin-bottom: 0.125rem;
  }

  .home-theme__copy p {
    font-size: var(--text-xs);
    line-height: 1.55;
  }

  .home-theme__arrow {
    margin-top: 0;
  }

  .home-visit-wrap {
    padding-bottom: var(--space-10);
  }

  .home-visit {
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--space-4);
    padding: var(--space-6) var(--space-4);
    border-top: 1px solid var(--border-hairline);
  }

  .home-visit__copy h2 {
    font-size: 1.375rem;
    margin: 0 0 var(--space-2);
  }

  .home-visit__copy p:last-child {
    font-size: var(--text-xs);
    line-height: 1.65;
    max-width: 34ch;
    margin-inline: auto;
  }

  .home-visit__cta {
    width: 100%;
    max-width: 280px;
    border-radius: var(--radius-pill);
  }
}

@media (max-width: 360px) {
  .home-theme {
    grid-template-columns: 88px minmax(0, 1fr) 18px;
    gap: var(--space-3);
  }
}

@media (forced-colors: active) {
  .home-visit__cta { background: Highlight; color: HighlightText; border-color: Highlight; }
}

/* Cursor-reactive "犹抱琵琶半遮面" smooth radial brocade reveal on close-up plinth, theme gallery & invitation pass */
.home-closeup__figure,
.home-themes,
.home-visit {
  --surface-mx: 50%;
  --surface-my: 50%;
}

.home-closeup__figure::after,
.home-themes::after,
.home-visit::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  pointer-events: none;
  opacity: 0;
  background-image:
    var(--pattern-brocade-lit),
    radial-gradient(
      360px circle at var(--surface-mx) var(--surface-my),
      oklch(99% 0.020 88 / 0.44) 0%,
      oklch(88% 0.058 82 / 0.14) 46%,
      transparent 76%
    );
  background-size: 48px 48px, 100% 100%;
  background-repeat: repeat, no-repeat;
  -webkit-mask-image: radial-gradient(
    340px circle at var(--surface-mx) var(--surface-my),
    oklch(0% 0 0 / 1) 0%,
    oklch(0% 0 0 / 0.66) 46%,
    oklch(0% 0 0 / 0.16) 74%,
    transparent 100%
  );
  mask-image: radial-gradient(
    340px circle at var(--surface-mx) var(--surface-my),
    oklch(0% 0 0 / 1) 0%,
    oklch(0% 0 0 / 0.66) 46%,
    oklch(0% 0 0 / 0.16) 74%,
    transparent 100%
  );
  transition: opacity 280ms var(--ease-curatorial);
}

.home-themes > *,
.home-visit > * {
  position: relative;
  z-index: 1;
}

.home-closeup__figure[data-ambient-lit="true"]::after,
.home-themes[data-ambient-lit="true"]::after,
.home-visit[data-ambient-lit="true"]::after {
  opacity: 1;
}
</style>
