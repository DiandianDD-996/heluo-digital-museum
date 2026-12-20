<script setup lang="ts">
import type { MessageBlock } from '../../composables/useLuoshengChat'
import type { getRoutePreset, GuideUiStrings } from '../../lib/guidePresets'
import type { GuideAction, GuideLocale, GuideMessage } from '../../lib/guideTypes'

type GuideRoutePreset = ReturnType<typeof getRoutePreset>
type GuideStrings = GuideUiStrings

defineProps<{
  hasMessages: boolean
  messages: GuideMessage[]
  parsedBlocksByMsgId: Record<string, MessageBlock[]>
  preset: GuideRoutePreset
  strings: GuideStrings
  guideLocale: GuideLocale
  streaming: boolean
  copiedMsgId: string
  latestAssistantId: string
  streamError: string
  lastFailedQuestion: string
  dividerQuickQuestion: (msg: GuideMessage) => string
}>()

const emit = defineEmits<{
  send: [question: string]
  askFromDivider: [msg: GuideMessage]
  action: [action: GuideAction]
  copy: [msg: GuideMessage]
  regenerate: []
  retry: []
}>()
</script>

<template>
  <div class="luosheng-msg-log-inner">
    <!-- Welcome & route-tailored starter pills -->
    <div v-if="!hasMessages" class="luosheng-welcome">
      <p class="luosheng-welcome__lead">{{ preset.welcome }}</p>
      <div class="luosheng-starters luosheng-starters--welcome">
        <button
          v-for="starter in preset.starters"
          :key="starter"
          type="button"
          class="luosheng-starter-chip"
          @click="emit('send', starter)"
        >
          {{ starter }}
        </button>
      </div>
    </div>
     <!-- Conversation messages -->
    <template v-for="msg in messages" :key="msg.id">
      <div v-if="msg.role === 'divider'" class="luosheng-divider-group" role="separator">
        <div class="luosheng-divider">
          <span>{{ strings.dividerPrefix }} · {{ msg.text }}</span>
        </div>
        <button
          v-if="!msg.dividerConsumed && dividerQuickQuestion(msg)"
          type="button"
          class="luosheng-divider-chip"
          data-testid="luosheng-divider-starter"
          :disabled="streaming"
          @click="emit('askFromDivider', msg)"
        >
          {{ dividerQuickQuestion(msg) }}
        </button>
      </div>
       <article
        v-else
        class="luosheng-msg"
        :class="`luosheng-msg--${msg.role}`"
        :data-role="msg.role"
      >
        <div v-if="msg.role === 'assistant'" class="luosheng-msg__meta">
          <span
            v-if="msg.mode"
            class="luosheng-mode-badge"
            :class="msg.mode === 'ai' ? 'is-ai' : 'is-archive'"
            data-testid="luosheng-mode-badge"
          >
            {{ msg.mode === 'ai' ? strings.aiBadge : strings.archiveBadge }}
          </span>
          <span v-if="msg.degraded" class="luosheng-degraded-hint">{{ strings.degradedHint }}</span>
        </div>
         <p v-if="msg.statusPhase" class="luosheng-status" role="status">
          <span class="luosheng-status__pulse" aria-hidden="true"></span>
          <span>{{ strings.statusLabels[msg.statusPhase] }}</span>
        </p>
         <div class="luosheng-bubble">
          <template v-if="msg.text && parsedBlocksByMsgId[msg.id]">
            <template v-for="(block, bIdx) in parsedBlocksByMsgId[msg.id]" :key="bIdx">
              <p v-if="block.kind === 'p'">
                <template v-for="(span, sIdx) in block.items[0]" :key="sIdx">
                  <strong v-if="span.bold">{{ span.text }}</strong>
                  <template v-else>{{ span.text }}</template>
                </template>
                <span
                  v-if="msg.streaming && bIdx === (parsedBlocksByMsgId[msg.id]?.length ?? 1) - 1"
                  class="luosheng-cursor"
                  aria-hidden="true"
                ></span>
              </p>
              <ul v-else-if="block.kind === 'ul'" class="luosheng-list">
                <li v-for="(item, iIdx) in block.items" :key="iIdx">
                  <template v-for="(span, sIdx) in item" :key="sIdx">
                    <strong v-if="span.bold">{{ span.text }}</strong>
                    <template v-else>{{ span.text }}</template>
                  </template>
                  <span
                    v-if="msg.streaming && bIdx === (parsedBlocksByMsgId[msg.id]?.length ?? 1) - 1 && iIdx === block.items.length - 1"
                    class="luosheng-cursor"
                    aria-hidden="true"
                  ></span>
                </li>
              </ul>
              <ol v-else class="luosheng-list luosheng-list--ordered">
                <li v-for="(item, iIdx) in block.items" :key="iIdx">
                  <template v-for="(span, sIdx) in item" :key="sIdx">
                    <strong v-if="span.bold">{{ span.text }}</strong>
                    <template v-else>{{ span.text }}</template>
                  </template>
                  <span
                    v-if="msg.streaming && bIdx === (parsedBlocksByMsgId[msg.id]?.length ?? 1) - 1 && iIdx === block.items.length - 1"
                    class="luosheng-cursor"
                    aria-hidden="true"
                  ></span>
                </li>
              </ol>
            </template>
          </template>
          <span v-else-if="msg.streaming" class="luosheng-cursor" aria-hidden="true"></span>
        </div>
         <!-- Validated structured action capsules -->
        <div v-if="msg.actions && msg.actions.length" class="luosheng-actions">
          <template v-for="(action, idx) in msg.actions" :key="`${msg.id}-act-${idx}`">
            <a
              v-if="action.type === 'open_source' && action.url"
              class="luosheng-action-btn luosheng-action-btn--source"
              :href="action.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ action.label }} ↗
            </a>
            <button
              v-else
              type="button"
              class="luosheng-action-btn"
              :class="{ 'luosheng-action-btn--3d': action.type === 'viewer_focus' || action.type === 'viewer_mode' || action.type === 'viewer_tour' }"
              :data-action-type="action.type"
              @click="emit('action', action)"
            >
              {{ action.label }}
            </button>
          </template>
        </div>
         <!-- Collapsible Sources & Boundaries drawer -->
        <details
          v-if="!msg.streaming && ((msg.citations && msg.citations.length) || msg.boundaryNote)"
          class="luosheng-sources"
        >
          <summary>{{ strings.sourcesToggle }}<span v-if="msg.citations?.length"> ({{ msg.citations.length }})</span></summary>
          <div class="luosheng-sources__body">
            <ul v-if="msg.citations?.length" class="luosheng-citation-list">
              <li v-for="c in msg.citations" :key="c.id">
                <span class="luosheng-citation-id font-mono">{{ c.id }} · {{ c.revision }}</span>
                <strong>{{ c.title }}</strong>
                <div class="luosheng-citation-links">
                  <a
                    v-if="c.publicSourceUrl"
                    :href="c.publicSourceUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {{ guideLocale === 'en-US' ? 'Public Record ↗' : '馆方公开档案 ↗' }}
                  </a>
                  <button
                    v-if="c.internalPath"
                    type="button"
                    class="luosheng-citation-nav"
                    @click="emit('action', { type: 'navigate', path: c.internalPath, label: c.title })"
                  >
                    {{ guideLocale === 'en-US' ? 'Open Page →' : '查看站内页面 →' }}
                  </button>
                </div>
              </li>
            </ul>
            <p v-if="msg.boundaryNote" class="luosheng-boundary">
              <strong>{{ strings.boundaryLabel }}：</strong>{{ msg.boundaryNote }}
            </p>
          </div>
        </details>
         <!-- Assistant Message Utility Bar (Copy & Regenerate) -->
        <div v-if="msg.role === 'assistant' && !msg.streaming && msg.text" class="luosheng-msg-tools">
          <button
            type="button"
            class="luosheng-msg-tool"
            data-testid="luosheng-copy-msg"
            @click="emit('copy', msg)"
          >
            {{ copiedMsgId === msg.id ? strings.copied : strings.copy }}
          </button>
          <button
            v-if="msg.id === latestAssistantId"
            type="button"
            class="luosheng-msg-tool"
            data-testid="luosheng-regenerate"
            :disabled="streaming"
            @click="emit('regenerate')"
          >
            {{ strings.regenerate }}
          </button>
        </div>
         <!-- Follow-up suggestion pills on the latest assistant message -->
        <div
          v-if="!msg.streaming && msg.id === latestAssistantId && msg.followUps && msg.followUps.length"
          class="luosheng-followups"
        >
          <button
            v-for="q in msg.followUps.slice(0, 2)"
            :key="q"
            type="button"
            class="luosheng-followup-chip"
            @click="emit('send', q)"
          >
            {{ q }}
          </button>
        </div>
      </article>
    </template>
     <div v-if="streamError" class="luosheng-error" role="alert">
      <span>{{ streamError }}</span>
      <button
        v-if="lastFailedQuestion"
        type="button"
        class="luosheng-error__retry"
        data-testid="luosheng-retry"
        :disabled="streaming"
        @click="emit('retry')"
      >
        {{ strings.retry }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.luosheng-msg-log-inner { display: contents; }
.luosheng-welcome {
  display: grid;
  gap: 0.85rem;
}

.luosheng-welcome__lead {
  margin: 0;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: var(--guide-reply);
  border: 1px solid var(--border-hairline);
  font-size: var(--text-sm);
  line-height: 1.7;
  color: var(--ink-secondary);
}

.luosheng-starters {
  display: grid;
  gap: 0.5rem;
}

.luosheng-starter-chip {
  text-align: left;
  min-height: 44px;
  padding: 0.55rem 0.9rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--guide-field);
  color: var(--guide-ink);
  font-size: var(--text-sm);
  line-height: 1.45;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial);
}

.luosheng-starter-chip:hover {
  border-color: var(--guide-metal);
}

.luosheng-divider-group {
  display: grid;
  justify-items: center;
  gap: 0.45rem;
}

.luosheng-divider {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-size: var(--text-xs);
  color: var(--guide-muted);
}

.luosheng-divider-chip {
  min-height: 34px;
  padding: 0.25rem 0.85rem;
  border: 1px solid color-mix(in oklch, var(--guide-metal) 55%, var(--border-strong));
  border-radius: var(--radius-pill);
  background: var(--guide-paper);
  color: var(--guide-ink);
  font-size: var(--text-xs);
  font-weight: 500;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial), transform 100ms ease-out;
}

.luosheng-divider-chip:hover:not(:disabled) {
  border-color: var(--guide-signal);
}

.luosheng-divider-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.luosheng-divider-chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.luosheng-divider::before,
.luosheng-divider::after {
  content: '';
  flex: 1 1 auto;
  height: 1px;
  background: var(--border-hairline);
}

.luosheng-msg {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.luosheng-msg--user {
  align-items: flex-end;
}

.luosheng-msg--assistant {
  align-items: flex-start;
}

.luosheng-msg__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.luosheng-mode-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.55rem;
  border-radius: var(--radius-pill);
  font-size: 0.75rem;
  font-weight: 600;
}

.luosheng-mode-badge.is-ai {
  background: color-mix(in oklch, var(--guide-signal) 15%, var(--guide-paper));
  color: var(--guide-signal);
  border: 1px solid color-mix(in oklch, var(--guide-signal) 35%, transparent);
}

.luosheng-mode-badge.is-archive {
  background: color-mix(in oklch, var(--guide-metal) 14%, var(--guide-paper));
  color: var(--guide-metal);
  border: 1px solid color-mix(in oklch, var(--guide-metal) 35%, transparent);
}

.luosheng-degraded-hint {
  font-size: 0.75rem;
  color: var(--guide-muted);
}

.luosheng-status {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: var(--text-xs);
  color: var(--guide-muted);
}

.luosheng-status__pulse {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--guide-metal);
  animation: luosheng-pulse 1.2s ease-in-out infinite;
}

.luosheng-bubble {
  max-width: 92%;
  padding: 0.7rem 0.95rem;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.72;
  overflow-wrap: anywhere;
}

.luosheng-bubble p {
  margin: 0;
}

.luosheng-bubble p + p,
.luosheng-bubble p + .luosheng-list,
.luosheng-bubble .luosheng-list + p,
.luosheng-bubble .luosheng-list + .luosheng-list {
  margin-top: 0.5rem;
}

.luosheng-list {
  margin: 0;
  padding-left: 1.15rem;
  display: grid;
  gap: 0.3rem;
}

.luosheng-bubble strong {
  font-weight: 600;
  color: inherit;
}

.luosheng-msg--user .luosheng-bubble {
  background: var(--guide-action);
  color: var(--guide-action-ink);
  border-bottom-right-radius: var(--radius-xs);
}

.luosheng-msg--assistant .luosheng-bubble {
  background: var(--guide-reply);
  border: 1px solid var(--border-hairline);
  color: var(--guide-ink);
  border-bottom-left-radius: var(--radius-xs);
}

.luosheng-cursor {
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: -0.15em;
  background: var(--guide-metal);
  animation: luosheng-blink 0.9s steps(2) infinite;
}

/* ── Action Capsules ── */
.luosheng-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  max-width: 96%;
}

.luosheng-action-btn {
  display: inline-flex;
  align-items: center;
  min-height: 38px;
  padding: 0.35rem 0.85rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--guide-paper);
  color: var(--guide-ink);
  font-size: var(--text-xs);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial), background var(--duration-fast) var(--ease-curatorial);
}

.luosheng-action-btn--3d {
  border-color: var(--guide-signal);
  background: color-mix(in oklch, var(--guide-signal) 12%, var(--guide-paper));
  color: var(--guide-ink);
}

.luosheng-action-btn:hover {
  border-color: var(--guide-metal);
}

/* ── Sources & Boundary Collapsible Drawer ── */
.luosheng-sources {
  width: 100%;
  max-width: 96%;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-sm);
  background: var(--guide-field);
  font-size: var(--text-xs);
}

.luosheng-sources summary {
  padding: 0.45rem 0.75rem;
  cursor: pointer;
  color: var(--guide-muted);
  font-weight: 600;
  user-select: none;
}

.luosheng-sources__body {
  padding: 0.5rem 0.75rem 0.75rem;
  border-top: 1px solid var(--border-hairline);
  display: grid;
  gap: 0.6rem;
}

.luosheng-citation-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.5rem;
}

.luosheng-citation-list li {
  display: grid;
  gap: 0.2rem;
}

.luosheng-citation-id {
  font-size: 0.75rem;
  color: var(--guide-metal);
}

.luosheng-citation-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.luosheng-citation-links a,
.luosheng-citation-nav {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--guide-signal);
  font-size: var(--text-xs);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.18em;
  cursor: pointer;
}

.luosheng-boundary {
  margin: 0;
  line-height: 1.6;
  color: var(--guide-muted);
}

.luosheng-msg-tools {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.luosheng-msg-tool {
  min-height: 28px;
  padding: 0.15rem 0.6rem;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--guide-muted);
  font-size: var(--text-xs);
  cursor: pointer;
  transition: border-color var(--duration-fast) var(--ease-curatorial), color var(--duration-fast) var(--ease-curatorial);
}

.luosheng-msg-tool:hover:not(:disabled) {
  border-color: var(--guide-metal);
  color: var(--guide-ink);
}

.luosheng-msg-tool:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* ── Follow-up Pills ── */
.luosheng-followups {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.luosheng-followup-chip {
  min-height: 36px;
  padding: 0.3rem 0.75rem;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-secondary);
  font-size: var(--text-xs);
  cursor: pointer;
}

.luosheng-followup-chip:hover {
  border-color: var(--guide-metal);
  color: var(--guide-ink);
}

.luosheng-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--danger, var(--guide-metal));
  background: var(--guide-field);
  color: var(--guide-ink);
  font-size: var(--text-xs);
}

.luosheng-error__retry {
  flex-shrink: 0;
  min-height: 30px;
  padding: 0.2rem 0.7rem;
  border: 1px solid var(--guide-signal);
  border-radius: var(--radius-pill);
  background: color-mix(in oklch, var(--guide-signal) 14%, var(--guide-paper));
  color: var(--guide-ink);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
}

/* ── Route Quick-Intent Dock ── */
@keyframes luosheng-pulse {
  0%, 100% { opacity: 0.35; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.1); }
}

@keyframes luosheng-blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}
@media (max-height: 550px) {
  .luosheng-starters--welcome { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .luosheng-msg-tool { transition: none; }
}
</style>
