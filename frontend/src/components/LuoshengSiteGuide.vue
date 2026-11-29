<script setup lang="ts">
import { ref } from 'vue'
import '../assets/luosheng-palette.css'
import LuoshengMessageList from './luosheng/LuoshengMessageList.vue'
import { useLuoshengChat } from '../composables/useLuoshengChat'

const logContainer = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLTextAreaElement | null>(null)
const fabEl = ref<HTMLButtonElement | null>(null)

const {
  route,
  store,
  guideLocale,
  strings,
  preset,
  quickIntents,
  contextLabel,
  inputText,
  streaming,
  streamError,
  lastFailedQuestion,
  isWideMode,
  showIdeas,
  isNearBottom,
  copiedMsgId,
  hasMessages,
  latestAssistantId,
  parsedBlocksByMsgId,
  toggleWideMode,
  autoResizeInput,
  handleLogScroll,
  scrollToBottom,
  openPanel,
  closePanel,
  stopGeneration,
  clearHistory,
  copyMessageText,
  regenerateLatest,
  retryLastQuestion,
  sendMessage,
  handleKeydown,
  handleAction,
  dividerQuickQuestion,
  askFromDivider,
} = useLuoshengChat({ logContainer, inputEl, fabEl })
</script>

<template>
  <div
    class="luosheng-root luosheng-palette"
    :class="{
      'is-exhibit-stage': route.name === 'exhibit-detail',
      'is-raking-stage': route.name === 'exhibit-detail' && route.params.slug === 'river-map-stone-raking',
      'is-appointment-stage': route.name === 'appointment',
    }"
  >
    <!-- Subtle mobile/3D action toast -->
    <Transition name="luosheng-fade">
      <div v-if="store.toastMessage" class="luosheng-toast" role="status" aria-live="polite">
        {{ store.toastMessage }}
      </div>
    </Transition>

    <!-- Floating trigger capsule -->
    <button
      v-show="!store.open"
      ref="fabEl"
      type="button"
      class="luosheng-fab"
      data-testid="luosheng-fab"
      :aria-label="strings.fabAria"
      :title="strings.shortcutHint"
      aria-haspopup="dialog"
      aria-expanded="false"
      @click="openPanel"
    >
      <span class="luosheng-fab__seal" aria-hidden="true">笙</span>
      <span class="luosheng-fab__label">{{ strings.fabLabel }}</span>
      <span v-if="hasMessages" class="luosheng-fab__dot" aria-hidden="true"></span>
    </button>

    <!-- Multi-turn streaming guide drawer -->
    <Transition name="luosheng-drawer">
      <section
        v-if="store.open"
        class="luosheng-drawer"
        :class="{ 'is-wide': isWideMode }"
        data-testid="luosheng-drawer"
        role="dialog"
        aria-modal="false"
        :aria-label="strings.title"
      >
        <header class="luosheng-drawer__header">
          <div class="luosheng-drawer__identity">
            <span class="luosheng-seal" aria-hidden="true">笙</span>
            <div>
              <h2>{{ strings.title }}</h2>
              <p>{{ strings.subtitle }}</p>
            </div>
          </div>
          <div class="luosheng-drawer__controls">
            <button
              type="button"
              class="luosheng-header-btn luosheng-header-btn--wide"
              data-testid="luosheng-expand"
              :aria-pressed="isWideMode"
              @click="toggleWideMode"
            >
              {{ isWideMode ? strings.compact : strings.expand }}
            </button>
            <button
              v-if="hasMessages"
              type="button"
              class="luosheng-header-btn"
              data-testid="luosheng-clear"
              :aria-label="strings.clearConfirmAria"
              @click="clearHistory"
            >
              {{ strings.clear }}
            </button>
            <button
              type="button"
              class="luosheng-header-btn luosheng-header-btn--close"
              data-testid="luosheng-close"
              :aria-label="strings.close"
              @click="closePanel"
            >
              ×
            </button>
          </div>
        </header>

        <!-- Live Page Context Ribbon & Always-Accessible Prompt Ideas Toggle -->
        <div class="luosheng-context-bar" data-testid="luosheng-context-bar">
          <span class="luosheng-context-bar__label">
            <i class="luosheng-context-bar__dot" aria-hidden="true"></i>
            <b>{{ strings.contextPrefix }}</b> · {{ contextLabel }}
          </span>
          <button
            type="button"
            class="luosheng-context-bar__ideas"
            :class="{ 'luosheng-context-bar__ideas--welcome': !hasMessages }"
            data-testid="luosheng-ideas-toggle"
            :aria-expanded="showIdeas"
            @click="showIdeas = !showIdeas"
          >
            {{ showIdeas ? strings.ideasClose : strings.ideasToggle }}
          </button>
        </div>

        <div class="luosheng-log-wrap">
          <div
            ref="logContainer"
            class="luosheng-log"
            role="log"
            aria-live="polite"
            :aria-busy="streaming"
            @scroll="handleLogScroll"
          >
            <LuoshengMessageList
              :has-messages="hasMessages"
              :messages="store.messages"
              :parsed-blocks-by-msg-id="parsedBlocksByMsgId"
              :preset="preset"
              :strings="strings"
              :guide-locale="guideLocale"
              :streaming="streaming"
              :copied-msg-id="copiedMsgId"
              :latest-assistant-id="latestAssistantId"
              :stream-error="streamError"
              :last-failed-question="lastFailedQuestion"
              :divider-quick-question="dividerQuickQuestion"
              @send="sendMessage($event)"
              @ask-from-divider="askFromDivider($event)"
              @action="handleAction($event)"
              @copy="copyMessageText($event)"
              @regenerate="regenerateLatest"
              @retry="retryLastQuestion"
            />
          </div>

          <div v-if="showIdeas" class="luosheng-ideas-drawer" data-testid="luosheng-ideas-drawer">
            <button
              v-for="starter in preset.starters"
              :key="starter"
              type="button"
              class="luosheng-starter-chip"
              :disabled="streaming"
              @click="sendMessage(starter)"
            >{{ starter }}</button>
          </div>

          <button
            v-if="hasMessages && !isNearBottom"
            type="button"
            class="luosheng-scroll-bottom"
            data-testid="luosheng-scroll-bottom"
            @click="scrollToBottom(true)"
          >
            {{ strings.scrollBottom }}
          </button>
        </div>

        <!-- Always-Available Route Quick-Intent Dock -->
        <div class="luosheng-quick-intents" data-testid="luosheng-quick-intents">
          <button
            v-for="intent in quickIntents"
            :key="intent.id"
            type="button"
            class="luosheng-intent-chip"
            :disabled="streaming"
            @click="sendMessage(intent.prompt)"
          >
            {{ intent.label }}
          </button>
        </div>

        <form class="luosheng-composer" @submit.prevent="sendMessage()">
          <div class="luosheng-composer__input-wrap">
            <textarea
              ref="inputEl"
              v-model="inputText"
              class="luosheng-input"
              data-testid="luosheng-input"
              rows="1"
              maxlength="500"
              :placeholder="strings.inputPlaceholder"
              :aria-label="strings.inputPlaceholder"
              :disabled="streaming"
              @input="autoResizeInput"
              @keydown="handleKeydown"
            ></textarea>
            <div class="luosheng-composer__meta">
              <span class="luosheng-composer__hint">{{ strings.composerHint }}</span>
              <span v-if="inputText.length >= 300" class="luosheng-composer__count font-mono">{{ inputText.length }}/500</span>
            </div>
          </div>
          <button
            v-if="streaming"
            type="button"
            class="luosheng-send luosheng-send--stop"
            data-testid="luosheng-stop"
            @click="stopGeneration"
          >
            {{ strings.stop }}
          </button>
          <button
            v-else
            type="submit"
            class="luosheng-send"
            data-testid="luosheng-send"
            :disabled="!inputText.trim()"
          >
            {{ strings.send }}
          </button>
        </form>
      </section>
    </Transition>
  </div>
</template>

<style scoped src="../styles/routes/luosheng-guide.css"></style>
