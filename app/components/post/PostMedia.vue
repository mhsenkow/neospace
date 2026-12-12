<script setup lang="ts">
/**
 * Media attachments on a post card.
 * `plain` (inside an opened content warning) lists every attachment as-is; otherwise
 * attachments sit in a grid / swipe carousel behind the sensitive-media gate.
 */
import type { mastodon } from 'masto'
import PostVideoPlayer from '~/components/post/PostVideoPlayer.vue'
import { blurhashGradient, focusToObjectPosition, type MediaFocus } from '~/utils/mediaLoupe'

const props = withDefaults(
  defineProps<{
    items: mastodon.v1.MediaAttachment[]
    /** Inside an opened CW: no gate, grid or carousel */
    plain?: boolean
    /** Sensitive-media gate is closed */
    hidden?: boolean
    /** Two or more attachments → horizontal swipe track */
    carousel?: boolean
    /** Server "autoplay GIFs" reading preference */
    autoplayGifs?: boolean
  }>(),
  { plain: false, hidden: false, carousel: false, autoplayGifs: false },
)

const emit = defineEmits<{
  open: [media: mastodon.v1.MediaAttachment]
  reveal: []
}>()

const GRID_VISIBLE = 4

const visibleItems = computed(() => {
  if (props.plain || props.carousel) return props.items
  return props.items.slice(0, GRID_VISIBLE)
})

const overflowCount = computed(() => {
  if (props.plain || props.carousel) return 0
  return Math.max(0, props.items.length - GRID_VISIBLE)
})

const carouselLive = ref('')

const announceCarouselScroll = (track: HTMLElement) => {
  if (!props.carousel || !props.items.length) return
  const width = Math.max(1, track.clientWidth * 0.82)
  const approx = Math.min(
    props.items.length,
    Math.max(1, Math.round(track.scrollLeft / width) + 1),
  )
  carouselLive.value = `Media ${approx} of ${props.items.length}`
}

const onCarouselScroll = (e: Event) => {
  const track = e.currentTarget as HTMLElement | null
  if (track) announceCarouselScroll(track)
}

const onCarouselKeydown = (e: KeyboardEvent) => {
  if (!props.carousel) return
  const track = e.currentTarget as HTMLElement | null
  if (!track) return
  if (e.key === 'Home') {
    e.preventDefault()
    track.scrollTo({ left: 0, behavior: 'smooth' })
    carouselLive.value = `Media 1 of ${props.items.length}`
    return
  }
  if (e.key === 'End') {
    e.preventDefault()
    track.scrollTo({ left: track.scrollWidth, behavior: 'smooth' })
    carouselLive.value = `Media ${props.items.length} of ${props.items.length}`
    return
  }
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  const delta = e.key === 'ArrowRight' ? Math.round(track.clientWidth * 0.85) : -Math.round(track.clientWidth * 0.85)
  track.scrollBy({ left: delta, behavior: 'smooth' })
  const approx = Math.min(
    props.items.length,
    Math.max(1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth * 0.82)) + 1),
  )
  carouselLive.value = `Media ${approx} of ${props.items.length}`
}

type MediaSize = { width?: number | null; height?: number | null; duration?: number | null }
/** Reserve the box before the image loads: original → small → 16:9 default. */
const mediaAspectRatio = (media: mastodon.v1.MediaAttachment) => {
  const meta = media.meta as { original?: MediaSize; small?: MediaSize } | null | undefined
  for (const size of [meta?.original, meta?.small]) {
    const w = size?.width
    const h = size?.height
    if (w && h && w > 0 && h > 0) return `${w} / ${h}`
  }
  return '16 / 9'
}

const mediaImageStyle = (media: mastodon.v1.MediaAttachment, includeAspect: boolean) => {
  const meta = media.meta as { focus?: MediaFocus | null } | null | undefined
  const objectPosition = focusToObjectPosition(meta?.focus)
  const backgroundImage = blurhashGradient(media.blurhash)
  return {
    ...(includeAspect ? { aspectRatio: mediaAspectRatio(media) } : {}),
    ...(objectPosition ? { objectPosition } : {}),
    ...(backgroundImage ? { backgroundImage } : {}),
  }
}

const onImageLoad = (e: Event) => {
  const img = e.currentTarget as HTMLImageElement | null
  img?.classList.add('is-loaded')
}

const mediaDurationLabel = (media: mastodon.v1.MediaAttachment): string | null => {
  const meta = media.meta as { original?: MediaSize; length?: string | null } | null | undefined
  const sec = meta?.original?.duration
  if (typeof sec === 'number' && Number.isFinite(sec) && sec > 0) {
    const mins = Math.floor(sec / 60)
    const rem = Math.round(sec % 60)
    return `${mins}:${rem.toString().padStart(2, '0')}`
  }
  return null
}

const cwBackdropStyle = (items: mastodon.v1.MediaAttachment[]) => {
  const firstHash = items.find((m) => m.blurhash)?.blurhash
  const grad = blurhashGradient(firstHash)
  return grad ? { backgroundImage: grad } : undefined
}

const openOverflow = () => {
  const firstHidden = props.items[GRID_VISIBLE]
  if (firstHidden) emit('open', firstHidden)
}

const overflowAriaLabel = computed(() => {
  const start = GRID_VISIBLE + 1
  return `Open media ${start} of ${props.items.length}`
})
</script>

<template>
  <div class="status-media" :class="{ 'status-media--carousel': !plain && carousel && !hidden }">
    <template v-if="plain">
      <template v-for="(media, mediaIdx) in items" :key="media.id">
        <button
          v-if="media.type === 'image'"
          type="button"
          class="status-media-hit"
          :aria-label="media.description || (items.length > 1 ? `View image ${mediaIdx + 1} of ${items.length}` : 'View image')"
          @click.stop="emit('open', media)"
        >
          <img
            :src="media.previewUrl ?? media.url ?? undefined"
            :alt="media.description || ''"
            class="status-media-image"
            :style="mediaImageStyle(media, true)"
            loading="lazy"
            decoding="async"
            @load="onImageLoad"
          />
          <span
            v-if="media.description?.trim()"
            class="status-media-alt-badge"
            title="Has alt text"
          >ALT</span>
          <span
            v-else
            class="status-media-alt-badge status-media-alt-badge--missing"
            title="No description"
            aria-label="No description"
          >!</span>
        </button>
        <PostVideoPlayer
          v-else-if="media.type === 'video' || media.type === 'gifv'"
          :media="media"
          :autoplay-gifs="autoplayGifs"
          :duration-label="mediaDurationLabel(media)"
          class="status-media-video"
          @open="emit('open', $event)"
        />
        <div
          v-else-if="media.type === 'audio'"
          class="status-media-audio-wrap"
        >
          <audio
            :src="media.url ?? undefined"
            controls
            :aria-label="media.description?.trim() || 'Audio attachment'"
            class="status-media-audio status-media-audio--chrome"
          />
          <button
            type="button"
            class="status-media-audio-expand"
            aria-label="Open audio player"
            @click.stop="emit('open', media)"
          >
            Expand
          </button>
        </div>
      </template>
    </template>
    <template v-else>
      <button
        v-if="hidden"
        type="button"
        class="status-media-cw"
        aria-label="Sensitive media — tap to reveal"
        :style="cwBackdropStyle(items)"
        @click.stop="emit('reveal')"
      >
        <span class="status-media-cw__label">Sensitive media</span>
        <span class="status-media-cw__hint">Tap to reveal</span>
      </button>
      <template v-else>
        <div
          :class="carousel ? 'status-media__track' : 'status-media__grid'"
          :tabindex="carousel ? 0 : undefined"
          :aria-label="carousel ? `Media carousel, ${items.length} items` : undefined"
          :aria-roledescription="carousel ? 'carousel' : undefined"
          @keydown="onCarouselKeydown"
          @scroll.passive="onCarouselScroll"
        >
          <template v-for="(media, mediaIdx) in visibleItems" :key="media.id">
            <button
              v-if="media.type === 'image'"
              type="button"
              class="status-media-hit"
              :aria-label="media.description || (items.length > 1 ? `View image ${mediaIdx + 1} of ${items.length}` : 'View image')"
              @click.stop="emit('open', media)"
            >
              <img
                :src="media.previewUrl ?? media.url ?? undefined"
                :alt="media.description || ''"
                class="status-media-image"
                :style="mediaImageStyle(media, !carousel)"
                loading="lazy"
                decoding="async"
                @load="onImageLoad"
              />
              <span
                v-if="media.description?.trim()"
                class="status-media-alt-badge"
                title="Has alt text"
              >ALT</span>
              <span
                v-else
                class="status-media-alt-badge status-media-alt-badge--missing"
                title="No description"
                aria-label="No description"
              >!</span>
              <span
                v-if="carousel"
                class="status-media__index"
                aria-hidden="true"
              >{{ mediaIdx + 1 }}/{{ items.length }}</span>
            </button>
            <PostVideoPlayer
              v-else-if="media.type === 'video' || media.type === 'gifv'"
              :media="media"
              :autoplay-gifs="autoplayGifs"
              :duration-label="mediaDurationLabel(media)"
              class="status-media-video"
              @open="emit('open', $event)"
            />
            <div
              v-else-if="media.type === 'audio'"
              class="status-media-audio-wrap"
            >
              <audio
                :src="media.url ?? undefined"
                controls
                :aria-label="media.description?.trim() || 'Audio attachment'"
                class="status-media-audio status-media-audio--chrome"
              />
              <button
                type="button"
                class="status-media-audio-expand"
                aria-label="Open audio player"
                @click.stop="emit('open', media)"
              >
                Expand
              </button>
            </div>
          </template>
          <button
            v-if="overflowCount > 0"
            type="button"
            class="status-media-hit status-media-overflow"
            :aria-label="overflowAriaLabel"
            @click.stop="openOverflow"
          >
            <span class="status-media-overflow__label">+{{ overflowCount }}</span>
          </button>
        </div>
        <span v-if="carousel" class="sr-only" aria-live="polite">{{ carouselLive }}</span>
      </template>
    </template>
  </div>
</template>

<style lang="scss" scoped>
// Media
.status-media {
  position: relative;
  margin-top: 0.5rem;
  border-radius: 12px;
  overflow: hidden;
  max-width: 100%;

  &__grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 2px;
    border-radius: 12px;
    overflow: hidden;

    // X 4-layout Photo Bento Grid:
    // 2-up: symmetric 7:8 split
    &:has(> *:nth-child(2)):not(:has(> *:nth-child(3))) {
      grid-template-columns: repeat(2, 1fr);

      .status-media-image {
        aspect-ratio: 7 / 8;
        height: 100%;
        border-radius: 0;
      }
    }

    // 3-up: tall left tile spanning 2 rows + two stacked right tiles
    &:has(> *:nth-child(3)):not(:has(> *:nth-child(4))) {
      grid-template-columns: repeat(2, 1fr);
      grid-template-rows: repeat(2, minmax(0, 145px));

      > *:first-child {
        grid-row: span 2;
      }

      .status-media-hit,
      .status-media-image {
        height: 100%;
        border-radius: 0;
      }
    }

    // 4-up (+ overflow): crisp 2x2 mosaic
    &:has(> *:nth-child(4)) {
      grid-template-columns: repeat(2, 1fr);
      grid-template-rows: repeat(2, minmax(0, 145px));

      .status-media-hit,
      .status-media-image {
        height: 100%;
        border-radius: 0;
      }
    }
  }

  &--carousel {
    overflow: visible;
    // Threads right-bleed carousel: aligned to left content rail, bleeds past right card edge
    margin-right: calc(var(--neo-card-pad-x, 1rem) * -1);
  }

  &__track {
    display: flex;
    gap: 0.5rem;
    overflow-x: auto;
    overflow-y: hidden;
    scroll-snap-type: x mandatory;
    scroll-padding-inline: 0;
    -webkit-overflow-scrolling: touch;
    padding-right: var(--neo-card-pad-x, 1rem);
    padding-bottom: 0.15rem;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    .status-media-hit,
    .status-media-video,
    .status-media-audio {
      flex: 0 0 82%;
      max-width: 82%;
      scroll-snap-align: start;
      border-radius: 12px;
      overflow: hidden;
      background: var(--neo-bg-tertiary);
    }

    .status-media-image,
    .status-media-video {
      width: 100%;
      height: min(52vw, 22rem);
      object-fit: cover;
      aspect-ratio: auto;
    }
  }

  &__index {
    position: absolute;
    top: 0.45rem;
    right: 0.45rem;
    padding: 0.15rem 0.4rem;
    border-radius: 999px;
    background: color-mix(in srgb, #000 55%, transparent);
    color: #fff;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
}

.status-media-hit {
  position: relative;
  display: block;
  padding: 0;
  margin: 0;
  border: none;
  background: none;
  cursor: zoom-in;
  overflow: hidden;
  max-width: 100%;
}

.status-media-overflow {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 145px;
  background: var(--neo-bg-tertiary);
  cursor: pointer;

  &__label {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--neo-text-primary);
  }
}

.status-media-cw {
  grid-column: 1 / -1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 140px;
  padding: 1rem;
  border: 1px dashed var(--neo-border-color);
  border-radius: 12px;
  background: var(--neo-bg-secondary);
  color: var(--neo-text-secondary);
  font: inherit;
  cursor: pointer;
  text-align: center;

  &__hint {
    font-size: 0.8em;
    color: var(--neo-text-muted);
  }
}

.status-media-alt-badge {
  position: absolute;
  left: 0.5rem;
  bottom: 0.5rem;
  padding: 0.125rem 0.375rem;
  border-radius: var(--neo-radius-xs, 2px);
  background: color-mix(in srgb, var(--neo-bg-primary) 82%, transparent);
  color: var(--neo-text-secondary);
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  pointer-events: none;

  &--missing {
    font-weight: 600;
    text-transform: none;
    letter-spacing: 0;
    color: var(--neo-text-muted);
    opacity: 0;
    transition: opacity 0.12s ease;
  }
}

.status-media-hit:hover .status-media-alt-badge--missing,
.status-media-hit:focus-visible .status-media-alt-badge--missing {
  opacity: 1;
}

.status-media-image {
  width: 100%;
  max-width: 100%;
  height: auto;
  max-height: min(68dvh, 520px);
  object-fit: cover;
  border-radius: var(--neo-radius-md, 8px);
  display: block;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.2s ease;
  background: var(--neo-bg-tertiary);

  &.is-loaded {
    opacity: 1;
  }

  @media (max-height: 500px) and (orientation: landscape) {
    max-height: calc(100dvh - 4.5rem);
  }

  @media (hover: hover) {
    &:hover { opacity: 0.95; }
  }
}

.status-media-video,
.status-media-audio {
  width: 100%;
  max-width: 100%;
  border-radius: var(--neo-radius-md, 8px);
  display: block;
}

.status-media-video {
  max-height: min(68dvh, 560px);
  object-fit: contain;
  background: #000;

  @media (max-height: 500px) and (orientation: landscape) {
    max-height: calc(100dvh - 4.5rem);
  }
}

.status-media-audio--chrome {
  padding: 0.65rem 0.75rem;
  background: var(--neo-bg-secondary);
  border: 1px solid var(--neo-border-color);
}

.status-media-audio-wrap {
  position: relative;
  width: 100%;
}

.status-media-audio-expand {
  position: absolute;
  right: 0.55rem;
  top: 0.55rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--neo-border-color);
  background: color-mix(in srgb, var(--neo-bg-secondary) 92%, transparent);
  color: var(--neo-text-secondary);
  font: inherit;
  font-size: 0.6875rem;
  font-weight: 650;
  cursor: pointer;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (min-width: 1024px) {
  .status-media-image {
    max-height: 400px;
  }
}

:global(.status-card--reduce-motion) .status-media-image {
  transition: none !important;
  animation: none !important;
  opacity: 1;
}
</style>
