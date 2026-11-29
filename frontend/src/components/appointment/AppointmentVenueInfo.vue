<script setup lang="ts">
import MuseumIcon from '../MuseumIcon.vue'

defineProps<{
  venueMedia: {
    src: string
    srcset: string
  }
  museumAlt: string
  conceptLabel: string
  passLabel: string
  museumName: string
  address: string
  duration: string
  arrival: string
}>()
</script>

<template>
  <div class="appointment-venue-card">
    <figure class="appointment-venue">
      <img
        :src="venueMedia.src"
        :srcset="venueMedia.srcset"
        sizes="(max-width: 760px) calc(100vw - 2rem), 360px"
        :alt="museumAlt"
        width="896"
        height="1200"
        loading="lazy"
        decoding="async"
        fetchpriority="low"
      />
      <span class="appointment-venue__scrim" aria-hidden="true"></span>
      <figcaption>{{ conceptLabel }}</figcaption>
    </figure>

    <div class="appointment-venue-info">
      <span class="museum-pass__kicker">{{ passLabel }}</span>
      <h2>{{ museumName }}</h2>
      <p><MuseumIcon name="location" /><span>{{ address }}</span></p>
      <div class="museum-pass__meta-row">
        <span><MuseumIcon name="timer" />{{ duration }}</span>
        <span><MuseumIcon name="clock" />{{ arrival }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.appointment-venue-card {
  display: contents;
}

.appointment-venue-card svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.appointment-venue {
  position: relative;
  margin: 0;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: var(--surface-darkroom);
}

.appointment-venue img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 42%;
}

.appointment-venue__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    transparent 42%,
    oklch(10% 0.008 238 / 0.58) 100%
  );
  pointer-events: none;
}

.appointment-venue figcaption {
  position: absolute;
  right: var(--space-3);
  bottom: var(--space-3);
  z-index: 2;
  padding: 0.25rem 0.65rem;
  border: 1px solid oklch(96% 0.006 86 / 0.22);
  border-radius: var(--radius-pill);
  background: oklch(11% 0.008 238 / 0.48);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: oklch(95% 0.006 86);
  font-size: var(--text-xs);
  letter-spacing: 0.08em;
}

.appointment-venue-info {
  display: grid;
  gap: 0.45rem;
  padding: var(--space-5) var(--space-5) var(--space-4);
}

.museum-pass__kicker {
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.12em;
  color: var(--accent-bronze);
}

.appointment-venue-info h2 {
  font-size: var(--text-xl);
}

.appointment-venue-info p {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  font-size: var(--text-xs);
  line-height: 1.55;
  color: var(--ink-muted);
}

.museum-pass__meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding-top: var(--space-1);
  font-size: var(--text-xs);
  color: var(--ink-secondary);
}

.museum-pass__meta-row span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

@media (max-width: 760px) {
  .appointment-venue {
    aspect-ratio: 16 / 7;
  }

  .appointment-venue-info {
    padding: var(--space-3) var(--space-4);
    gap: 0.3rem;
  }

  .appointment-venue-info h2 {
    font-size: var(--text-md);
  }

  .museum-pass__kicker {
    display: none;
  }
}
</style>
