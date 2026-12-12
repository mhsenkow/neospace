<script setup lang="ts">
/**
 * Distraction-Free Reader Mode sheet (X Article / RSS Reader pattern):
 * 62ch measure-locked typography, top scroll progress bar, reading time, and font-size stepper.
 */
import { useReaderMode } from '~/composables/useReaderMode'

const { article, fontScale, closeReader, stepFontScale } = useReaderMode()
const panelEl = ref<HTMLElement | null>(null)
const bodyEl = ref<HTMLElement | null>(null)
const progress = ref(0)

const isOpen = computed(() => Boolean(article.value))
useFocusTrap(panelEl, isOpen, { onEscape: closeReader })

const profileTo = computed(() => {
  const handle = article.value?.authorHandle?.replace(/^@/, '')
  if (!handle) return null
  return { path: '/profile', query: { user: handle } }
})

const originalHost = computed(() => {
  const url = article.value?.sourceUrl
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
})

const originalAriaLabel = computed(() =>
  originalHost.value ? `Open original post on ${originalHost.value}` : 'Open original post',
)

function onScroll() {
  const el = bodyEl.value
  if (!el) return
  const max = el.scrollHeight - el.clientHeight
  progress.value = max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100
}

watch(article, () => {
  progress.value = 0
  if (bodyEl.value) bodyEl.value.scrollTop = 0
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="article" class="reader-backdrop" role="presentation" @click.self="closeReader">
        <div
          ref="panelEl"
          class="reader-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Reader view"
          tabindex="-1"
        >
          <div
            class="reader-progress"
            role="progressbar"
            aria-label="Reading progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="progress"
          >
            <span class="reader-progress__bar" :style="{ width: `${progress}%` }" />
          </div>

          <header class="reader-header">
            <div class="reader-meta">
              <img v-if="article.authorAvatar" :src="article.authorAvatar" alt="" class="reader-avatar" />
              <div class="reader-author">
                <NuxtLink
                  v-if="profileTo"
                  :to="profileTo"
                  class="reader-author__link"
                >
                  <strong>{{ article.authorName }}</strong>
                </NuxtLink>
                <strong v-else>{{ article.authorName }}</strong>
                <span>{{ article.readMinutes }} min read · {{ article.wordCount }} words</span>
              </div>
            </div>
            <div class="reader-controls">
              <button type="button" class="reader-btn" aria-label="Decrease text size" @click="stepFontScale(-0.1)">A−</button>
              <button type="button" class="reader-btn" aria-label="Increase text size" @click="stepFontScale(0.1)">A+</button>
              <a
                v-if="article.sourceUrl"
                :href="article.sourceUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="reader-btn"
                :aria-label="originalAriaLabel"
              >
                Original ↗
              </a>
              <button type="button" class="reader-btn" aria-label="Close reader" @click="closeReader">Close</button>
            </div>
          </header>

          <article
            ref="bodyEl"
            class="reader-body"
            :style="{ fontSize: `${fontScale}rem` }"
            @scroll.passive="onScroll"
          >
            <h1 v-if="article.title" class="reader-title">{{ article.title }}</h1>
            <div class="reader-content" v-html="article.html" />
          </article>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style lang="scss" scoped>
.reader-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--neo-z-modal, 1200);
  background: var(--neo-scrim);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.reader-sheet {
  width: min(720px, 100%);
  max-height: min(90dvh, 860px);
  display: flex;
  flex-direction: column;
  background: var(--neo-bg-primary);
  border: 1px solid var(--neo-border-color);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: var(--neo-shadow-lg, 0 24px 60px rgba(0, 0, 0, 0.35));
}

.reader-progress {
  height: 3px;
  background: var(--neo-bg-tertiary);
  flex-shrink: 0;

  &__bar {
    display: block;
    height: 100%;
    background: var(--neo-accent);
    transition: width 0.08s linear;
  }
}

.reader-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.7rem 1rem;
  border-bottom: 1px solid var(--neo-border-color);
  flex-wrap: wrap;
}

.reader-meta {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}

.reader-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
}

.reader-author {
  display: flex;
  flex-direction: column;
  font-size: 0.8125rem;

  span {
    font-size: 0.72rem;
    color: var(--neo-text-muted);
  }
}

.reader-controls {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.reader-btn {
  padding: 0.3rem 0.55rem;
  border-radius: 6px;
  border: 1px solid var(--neo-border-color);
  background: var(--neo-bg-secondary);
  color: var(--neo-text-primary);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
}

.reader-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.5rem clamp(1rem, 4vw, 2.25rem) 2.5rem;
  line-height: 1.68;
  color: var(--neo-text-primary);
}

.reader-title {
  margin: 0 0 1rem;
  font-size: 1.5em;
  line-height: 1.25;
  max-width: 62ch;
  margin-inline: auto;
}

.reader-content {
  max-width: 62ch;
  margin-inline: auto;

  :deep(p) {
    margin: 0 0 1em;
  }

  :deep(a) {
    color: var(--neo-accent);
  }

  :deep(img) {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
  }
}

.reader-author__link {
  color: inherit;
  text-decoration: none;

  @media (hover: hover) {
    &:hover strong {
      color: var(--neo-accent);
    }
  }
}

@media (prefers-reduced-motion: reduce) {
  .reader-progress__bar {
    transition: none;
  }
}
</style>
