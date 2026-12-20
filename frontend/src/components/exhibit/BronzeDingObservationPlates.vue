<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLocale } from '../../stores/locale'
import { useCuratorialBookmarks } from '../../stores/curatorialBookmarks'

const props = defineProps<{
  slug: string
  interactive: boolean
  title: string
  titleEn?: string | null
}>()
const emit = defineEmits<{ (event: 'view-select', view: 'side' | 'back'): void }>()
const { locale } = useLocale()
const journal = useCuratorialBookmarks()
const heading = ref<HTMLElement>()
defineExpose({ focusHeading() {
  heading.value?.focus({ preventScroll: true })
  heading.value?.scrollIntoView?.({ block: 'start' })
} })
const saved = computed(() => journal.isBookmarked('exhibit', props.slug))
const copy = computed(() => locale.value === 'en-US'
  ? {
      title: 'Two views, one observation',
      intro: 'From the side, one leg hides behind the vessel. From the back, all three are visible.',
      source: 'Digital reconstruction based on the Cleveland Museum of Art mesh, 1962.281 (CC0). Occlusion does not establish damage or a casting technique. The finish is simulated.',
      side: 'Side view',
      sideCaption: 'Two legs are visible; the vessel body occludes the third in this view.',
      back: 'Back view',
      backCaption: 'All three legs can be seen in the current digital reconstruction.',
      sideAlt: 'Side view of the bronze ding showing two visible legs.',
      backAlt: 'Back view of the bronze ding showing three visible legs.',
      journalAdd: 'Keep in visit journal',
      journalSaved: 'Open visit journal',
      journalTitle: 'Heluo bronze ding',
      journalNote: 'Side and back views: compare the visible legs and the vessel body that occludes one in the side view.',
    }
  : {
      title: '两处视角，一次观察',
      intro: '侧面，一只足藏在器身后。转到背面，三只足都能辨认。',
      source: '数字重制参考克利夫兰艺术博物馆（CMA）1962.281 号网格（CC0）。遮挡不能说明原器受损或证明铸造工艺，色泽为模拟效果。',
      side: '侧面',
      sideCaption: '这一视角可见两只足，第三只被器身遮挡。',
      back: '背面',
      backCaption: '当前数字重制模型的三只足都能在画面中辨认。',
      sideAlt: '青铜鼎侧视图，可见两只足。',
      backAlt: '青铜鼎背视图，可见三只足。',
      journalAdd: '收入观展手札',
      journalSaved: '打开观展手札',
      journalTitle: '河洛青铜鼎',
      journalNote: '侧面与背面：对照可见的鼎足，以及侧面视角中被器身遮挡的一足。',
    })

function saveToJournal() {
  if (!saved.value) {
    journal.toggleBookmark({
      kind: 'exhibit',
      slug: props.slug,
      title: props.title || copy.value.journalTitle,
      titleEn: props.titleEn || 'Heluo Bronze Ding',
      subtitle: copy.value.title,
      subtitleEn: 'Side and back view observation',
      imageUrl: '/media/exhibits/views/bronze-ding-side.webp',
      path: '/exhibits/' + encodeURIComponent(props.slug),
      note: copy.value.journalNote,
    })
  }
  journal.openSheet()
}
</script>

<template>
  <section class="bronze-observation-plaque" data-testid="bronze-observation-plates" :aria-labelledby="'observation-plaque-title-' + slug">
    <header class="bronze-observation-plaque__heading">
      <div>
        <h2 ref="heading" tabindex="-1" :id="'observation-plaque-title-' + slug">{{ copy.title }}</h2>
        <p>{{ copy.intro }}</p>
      </div>
      <button class="bronze-observation-plaque__journal" type="button" data-testid="bronze-observation-journal" @click="saveToJournal">
        {{ saved ? copy.journalSaved : copy.journalAdd }}
      </button>
    </header>

    <div class="bronze-observation-plaque__views" role="group" :aria-label="copy.title">
      <component :is="interactive ? 'button' : 'figure'" class="bronze-observation-plaque__view" :type="interactive ? 'button' : undefined" data-testid="observation-plate-side" @click="interactive && emit('view-select', 'side')">
        <img src="/media/exhibits/views/bronze-ding-side.webp" :alt="copy.sideAlt" loading="lazy" decoding="async">
        <span class="bronze-observation-plaque__caption"><strong>{{ copy.side }}</strong><span>{{ copy.sideCaption }}</span></span>
      </component>
      <component :is="interactive ? 'button' : 'figure'" class="bronze-observation-plaque__view" :type="interactive ? 'button' : undefined" data-testid="observation-plate-back" @click="interactive && emit('view-select', 'back')">
        <img src="/media/exhibits/views/bronze-ding-back.webp" :alt="copy.backAlt" loading="lazy" decoding="async">
        <span class="bronze-observation-plaque__caption"><strong>{{ copy.back }}</strong><span>{{ copy.backCaption }}</span></span>
      </component>
    </div>
    <p>{{ copy.source }}</p>
  </section>
</template>

<style scoped>
@layer views {
.bronze-observation-plaque {
  width: min(calc(100% - 2rem), 68rem);
  margin: var(--space-8) auto;
  padding-bottom: var(--space-8);
  color: var(--ink-primary);
}

.bronze-observation-plaque__heading {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}

.bronze-observation-plaque h2 {
  scroll-margin-top: calc(var(--header-height) + 1rem);
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  line-height: 1.3;
}

.bronze-observation-plaque p {
  max-width: 48rem;
  margin: 0.45rem 0 0;
  color: var(--ink-secondary);
  font-size: var(--text-sm);
  line-height: 1.55;
}

.bronze-observation-plaque__views {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.bronze-observation-plaque__view {
  margin: 0;
  display: grid;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  color: inherit;
  text-align: start;
  transition: border-color var(--duration-fast) var(--ease-curatorial),
              box-shadow var(--duration-fast) var(--ease-curatorial);
}

button.bronze-observation-plaque__view {
  cursor: pointer;
}

button.bronze-observation-plaque__view:hover {
  border-color: var(--accent-bronze);
  box-shadow: var(--shadow-sm);
}

.bronze-observation-plaque__view:focus-visible,
.bronze-observation-plaque__journal:focus-visible {
  outline: 2px solid var(--accent-bronze);
  outline-offset: 3px;
}

.bronze-observation-plaque__view img {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: contain;
  padding: 0.5rem;
  background:
    radial-gradient(ellipse 68% 58% at 50% 48%, color-mix(in oklch, var(--accent-bronze) 8%, transparent) 0%, transparent 74%),
    var(--surface-vitrine);
}

.bronze-observation-plaque__caption {
  display: grid;
  gap: 0.25rem;
  padding: 0.75rem;
  font-size: var(--text-sm);
  line-height: 1.45;
}

.bronze-observation-plaque__caption strong {
  color: var(--accent-bronze);
}

.bronze-observation-plaque__caption span {
  color: var(--ink-secondary);
}

.bronze-observation-plaque__journal {
  flex: 0 0 auto;
  min-height: var(--control-min);
  padding: 0 0.9rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-subtle);
  color: var(--ink-primary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
}

@media (max-width: 620px) {
  .bronze-observation-plaque__heading {
    display: grid;
  }

  .bronze-observation-plaque__views {
    grid-template-columns: 1fr;
  }

  .bronze-observation-plaque__view img {
    aspect-ratio: 5 / 3;
  }
}
}
</style>
