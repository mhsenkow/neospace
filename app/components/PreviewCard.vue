<script setup lang="ts">
import type { mastodon } from 'masto'
import { resolvePeerTubeEmbed } from '~/utils/peertube'
import { blurhashGradient } from '~/utils/mediaLoupe'

const props = defineProps<{
  card: mastodon.v1.PreviewCard
  /** Blur link preview image while sensitive / CW content is still hidden */
  blurImage?: boolean
}>()

const hostname = computed(() => {
  try {
    return new URL(props.card.url).hostname.replace(/^www\./, '')
  } catch {
    return props.card.providerName || ''
  }
})

const imageFailed = ref(false)

watch(
  () => props.card.image,
  () => {
    imageFailed.value = false
  },
)

const hasImage = computed(() => !!props.card.image && !imageFailed.value)

const cardPlaceholderStyle = computed(() => {
  const grad = blurhashGradient(props.card.blurhash)
  return grad ? { backgroundImage: grad } : undefined
})

const cardAuthorNames = computed(() => {
  const raw = props.card as mastodon.v1.PreviewCard & {
    authors?: Array<{ name?: string | null; account?: { displayName?: string; acct?: string } | null }>
  }
  if (Array.isArray(raw.authors) && raw.authors.length) {
    return raw.authors
      .map((a) => a.account?.displayName || a.name || a.account?.acct || '')
      .filter(Boolean)
      .slice(0, 2)
      .join(', ')
  }
  return props.card.authorName?.trim() || ''
})

const cardImageAlt = computed(() => {
  const card = props.card as mastodon.v1.PreviewCard & { imageDescription?: string | null }
  const desc = card.imageDescription?.trim()
  if (desc) return desc
  if (props.card.title?.trim()) return props.card.title.trim()
  return ''
})

const embedSrc = computed(() => resolvePeerTubeEmbed(props.card))

const playing = ref(false)

const embedFailed = ref(false)
const embedReady = ref(false)
let embedTimeout: ReturnType<typeof setTimeout> | null = null

const clearEmbedTimeout = () => {
  if (embedTimeout) {
    clearTimeout(embedTimeout)
    embedTimeout = null
  }
}

watch(
  () => props.card.url,
  () => {
    playing.value = false
    embedFailed.value = false
    embedReady.value = false
    clearEmbedTimeout()
  },
)

const startPlayback = () => {
  if (!embedSrc.value) return
  playing.value = true
  embedFailed.value = false
  embedReady.value = false
  clearEmbedTimeout()
  embedTimeout = setTimeout(() => {
    if (!embedReady.value) embedFailed.value = true
  }, 12_000)
}

const onEmbedLoad = () => {
  embedReady.value = true
  embedFailed.value = false
  clearEmbedTimeout()
}

const onEmbedError = () => {
  embedFailed.value = true
  clearEmbedTimeout()
}

watch(playing, (on) => {
  if (!on) {
    embedReady.value = false
    embedFailed.value = false
    clearEmbedTimeout()
  }
})

const retryEmbed = () => {
  embedFailed.value = false
  embedReady.value = false
  const src = embedSrc.value
  if (!src || !playing.value) return
  clearEmbedTimeout()
  embedTimeout = setTimeout(() => {
    if (!embedReady.value) embedFailed.value = true
  }, 12_000)
  playing.value = false
  nextTick(() => {
    playing.value = true
  })
}

onUnmounted(() => clearEmbedTimeout())
</script>

<template>
  <div v-if="embedSrc" class="preview-card preview-card--video">
    <div v-if="!playing" class="preview-card__poster">
      <button
        type="button"
        class="preview-card__play-hit"
        :aria-label="card.title ? `Play ${card.title}` : 'Play video'"
        @click="startPlayback"
      >
        <span v-if="hasImage" class="preview-card__media preview-card__media--poster">
          <img
            :src="card.image!"
            :alt="cardImageAlt"
            class="preview-card__image"
            :class="{ 'preview-card__image--blurred': blurImage }"
            loading="lazy"
            decoding="async"
            @error="imageFailed = true"
          />
        </span>
        <span v-else class="preview-card__media preview-card__media--empty">
          <span class="preview-card__no-image">No preview image</span>
        </span>
        <span class="preview-card__play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
            <path d="M8 5.5v13l11-6.5-11-6.5z" />
          </svg>
        </span>
      </button>
      <a
        class="preview-card__body preview-card__body--link"
        :href="card.url"
        target="_blank"
        rel="noopener noreferrer nofollow"
        :aria-label="card.title ? `${card.title} — ${hostname}` : hostname || card.url"
      >
        <p v-if="hostname" class="preview-card__host">{{ hostname }}</p>
        <p v-if="card.title" class="preview-card__title">{{ card.title }}</p>
        <p v-if="card.description" class="preview-card__desc">{{ card.description }}</p>
      </a>
    </div>
    <div v-else class="preview-card__embed-wrap">
      <div v-if="embedFailed" class="preview-card__embed-error" role="alert">
        <p>Couldn’t load this video here.</p>
        <div class="preview-card__embed-error-actions">
          <button type="button" class="preview-card__close" @click="retryEmbed">Try again</button>
          <a
            class="preview-card__open"
            :href="card.url"
            target="_blank"
            rel="noopener noreferrer nofollow"
          >
            Open on {{ hostname || 'PeerTube' }}
          </a>
        </div>
      </div>
      <div
        v-else-if="playing && !embedReady && !embedFailed"
        class="preview-card__embed-loading"
        role="status"
        aria-live="polite"
      >
        <span class="preview-card__embed-spinner" aria-hidden="true" />
        <span>Loading video…</span>
      </div>
      <iframe
        v-else
        class="preview-card__embed"
        :src="embedSrc"
        :title="card.title || 'PeerTube video'"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        allow="fullscreen; picture-in-picture"
        allowfullscreen
        loading="lazy"
        referrerpolicy="strict-origin-when-cross-origin"
        @load="onEmbedLoad"
        @error="onEmbedError"
      />
      <div class="preview-card__embed-actions">
        <button type="button" class="preview-card__close" @click="playing = false">
          Close player
        </button>
        <a
          class="preview-card__open"
          :href="card.url"
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          Open on {{ hostname || 'PeerTube' }}
        </a>
      </div>
    </div>
  </div>

  <a
    v-else
    class="preview-card"
    :href="card.url"
    target="_blank"
    rel="noopener noreferrer nofollow"
    :aria-label="card.title ? `${card.title} — ${hostname}` : hostname || card.url"
  >
    <div class="preview-card__inner">
      <div v-if="hasImage" class="preview-card__media" :style="cardPlaceholderStyle">
        <img
          :src="card.image!"
          :alt="cardImageAlt"
          class="preview-card__image"
          :class="{ 'preview-card__image--blurred': blurImage }"
          loading="lazy"
          decoding="async"
          @error="imageFailed = true"
        />
        <span v-if="hostname" class="preview-card__domain-pill" aria-hidden="true">{{ hostname }}</span>
      </div>
      <div
        v-else
        class="preview-card__media preview-card__media--empty"
        :style="cardPlaceholderStyle"
      >
        <span class="preview-card__no-image">No preview image</span>
      </div>
      <div class="preview-card__body">
        <p v-if="hostname || cardAuthorNames" class="preview-card__host">
          {{ hostname }}<template v-if="hostname && cardAuthorNames"> · </template>{{ cardAuthorNames }}
        </p>
        <p v-if="card.title" class="preview-card__title">{{ card.title }}</p>
        <p v-if="card.description" class="preview-card__desc">{{ card.description }}</p>
      </div>
    </div>
  </a>
</template>

<style lang="scss" scoped>
.preview-card {
  display: block;
  // Lay out by the card's own width — board columns are ~250px even on wide screens
  container-type: inline-size;
  margin-top: 0.5rem;
  max-width: 100%;
  overflow: hidden;
  border: 1px solid var(--neo-border-color);
  border-radius: 12px;
  background: var(--neo-bg-secondary);
  color: inherit;
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease;

  :deep(.preview-card__media) {
    position: relative;
  }

  .preview-card__domain-pill {
    position: absolute;
    left: 0.6rem;
    bottom: 0.6rem;
    max-width: calc(100% - 1.2rem);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0.18rem 0.5rem;
    border-radius: 6px;
    font-size: 0.72rem;
    font-weight: 600;
    color: #fff;
    background: color-mix(in srgb, #000 62%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    pointer-events: none;
  }

  @media (hover: hover) {
    &:hover {
      background: var(--neo-bg-hover, var(--neo-bg-tertiary));
      border-color: color-mix(in srgb, var(--neo-border-color) 70%, var(--neo-accent));
    }
  }

  &--video {
    text-decoration: none;

    @media (hover: hover) {
      &:hover {
        background: var(--neo-bg-secondary);
        border-color: var(--neo-border-color);
      }
    }
  }
}

.preview-card__inner {
  display: flex;
  flex-direction: column;

  // Side-by-side only when the text column keeps ~240px
  @container (min-width: 360px) {
    flex-direction: row;
    align-items: stretch;
  }
}

.preview-card__poster {
  display: flex;
  flex-direction: column;
}

.preview-card__play-hit {
  position: relative;
  display: block;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  background: var(--neo-bg-tertiary);
  cursor: pointer;
  color: inherit;

  &:focus-visible {
    outline: 2px solid var(--neo-accent);
    outline-offset: -2px;
  }
}

.preview-card__media {
  flex-shrink: 0;
  width: 100%;
  // Reserve the box before the lazy image loads (link-card OG ratio) — no shift
  aspect-ratio: 1.91 / 1;
  max-height: 160px;
  overflow: hidden;
  background: var(--neo-bg-tertiary);

  @container (min-width: 360px) {
    width: 7.5rem;
    aspect-ratio: auto;
    max-height: none;
    min-height: 5.5rem;
  }

  &--poster {
    aspect-ratio: 16 / 9;
    max-height: none;

    @container (min-width: 360px) {
      width: 100%;
      min-height: 0;
    }
  }

  &--empty {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 16 / 9;
    max-height: none;
    min-height: 7rem;
    background: color-mix(in srgb, var(--neo-bg-tertiary) 80%, var(--neo-accent) 20%);
  }
}

.preview-card__no-image {
  padding: 0.5rem 0.75rem;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: var(--neo-text-muted);
  text-align: center;
}

.preview-card__embed-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  aspect-ratio: 16 / 9;
  padding: 1rem;
  background: #0a0a0a;
  color: rgba(255, 255, 255, 0.9);
  text-align: center;

  p {
    margin: 0;
    font-size: 0.875rem;
  }
}

.preview-card__embed-error-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.35rem 0.75rem;
}

.preview-card__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;

  &--blurred {
    filter: blur(18px);
    transform: scale(1.05);
  }
}

.preview-card__play {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  pointer-events: none;

  svg {
    width: 3rem;
    height: 3rem;
    padding: 0.55rem 0.55rem 0.55rem 0.7rem;
    border-radius: 999px;
    background: color-mix(in srgb, #000 55%, transparent);
    color: #fff;
    box-shadow: 0 2px 10px color-mix(in srgb, #000 35%, transparent);
  }
}

.preview-card__body {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
  padding: 0.65rem 0.75rem;

  &--link {
    color: inherit;
    text-decoration: none;

    @media (hover: hover) {
      &:hover .preview-card__title {
        color: var(--neo-accent);
      }
    }
  }
}

.preview-card__host {
  margin: 0;
  font-size: 0.75rem;
  color: var(--neo-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.preview-card__title,
.preview-card__desc {
  overflow-wrap: anywhere;
}

.preview-card__title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--neo-text-primary);
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.preview-card__desc {
  margin: 0;
  font-size: 0.8125rem;
  color: var(--neo-text-secondary);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.preview-card__embed-wrap {
  display: flex;
  flex-direction: column;
  gap: 0;
  background: #000;
}

.preview-card__embed {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  background: #000;
}

.preview-card__embed-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  aspect-ratio: 16 / 9;
  background: #0a0a0a;
  color: rgba(255, 255, 255, 0.88);
  font-size: 0.8125rem;
}

.preview-card__embed-spinner {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.22);
  border-top-color: #fff;
  animation: preview-embed-spin 0.75s linear infinite;
}

@keyframes preview-embed-spin {
  to {
    transform: rotate(360deg);
  }
}

.preview-card__embed-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  background: var(--neo-bg-secondary);
}

.preview-card__close {
  padding: 0.45rem 0.75rem;
  border: 0;
  background: transparent;
  color: var(--neo-text-secondary);
  font: inherit;
  font-size: 0.75rem;
  cursor: pointer;

  &:hover {
    color: var(--neo-accent);
  }
}

.preview-card__open {
  padding: 0.45rem 0.75rem;
  font-size: 0.75rem;
  color: var(--neo-text-muted);
  background: transparent;
  text-decoration: none;

  @media (hover: hover) {
    &:hover {
      color: var(--neo-accent);
    }
  }
}
</style>
