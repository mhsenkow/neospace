<script setup lang="ts">
/**
 * TikTok-ergonomic Video / GIFV Player:
 * - Tap-to-pause/resume with translucent centered play glyph
 * - Hold right 25% edge (320ms) for smooth 2x playback speed + haptic tick
 * - Session-wide synced mute/unmute floating pill
 * - Expandable bottom hairline scrub bar with timestamp tooltip
 */
import type { mastodon } from 'masto'
import { gifvAutoplay } from '~/utils/gifvAutoplay'
import { useSessionMediaMute } from '~/composables/useSessionMediaMute'
import { useOverlayStore } from '~/stores/overlay'
import { triggerHaptic } from '~/utils/nativeCapabilities'

const props = withDefaults(
  defineProps<{
    media: mastodon.v1.MediaAttachment
    autoplayGifs?: boolean
    durationLabel?: string | null
  }>(),
  { autoplayGifs: false, durationLabel: null },
)

const emit = defineEmits<{
  open: [media: mastodon.v1.MediaAttachment]
}>()

const vGifvAutoplay = gifvAutoplay
const { muted, toggleMuted } = useSessionMediaMute()
const overlayStore = useOverlayStore()

const videoEl = ref<HTMLVideoElement | null>(null)
const isPaused = ref(true)
const showPauseGlyph = ref(false)
const fastForward = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const scrubbing = ref(false)

let glyphTimer: ReturnType<typeof setTimeout> | null = null
let holdTimer: ReturnType<typeof setTimeout> | null = null
let suppressNextTap = false

const isGifv = computed(() => props.media.type === 'gifv')
const effectiveMuted = computed(() => isGifv.value || muted.value)
const progressPct = computed(() =>
  duration.value > 0 ? Math.min(100, Math.max(0, (currentTime.value / duration.value) * 100)) : 0,
)

const scrubValueText = computed(() => {
  if (!duration.value) return 'No duration'
  return `${fmtTime(currentTime.value)} of ${fmtTime(duration.value)}`
})

watch(
  () => overlayStore.lightbox.open,
  (open) => {
    if (!open) return
    const el = videoEl.value
    if (el && !el.paused) el.pause()
  },
)

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

function flashGlyph() {
  showPauseGlyph.value = true
  if (glyphTimer) clearTimeout(glyphTimer)
  glyphTimer = setTimeout(() => {
    showPauseGlyph.value = false
  }, 650)
}

function togglePlay() {
  if (suppressNextTap) {
    suppressNextTap = false
    return
  }
  const el = videoEl.value
  if (!el) return
  if (el.paused) {
    void el.play().catch(() => {})
  } else {
    el.pause()
  }
  flashGlyph()
}

function onPointerDown(e: PointerEvent) {
  if (isGifv.value) return
  const target = e.currentTarget as HTMLElement | null
  if (!target) return
  const rect = target.getBoundingClientRect()
  const rightZone = e.clientX >= rect.left + rect.width * 0.72
  if (!rightZone) return

  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = setTimeout(() => {
    holdTimer = null
    const el = videoEl.value
    if (!el || el.paused) return
    el.playbackRate = 2
    fastForward.value = true
    suppressNextTap = true
    void triggerHaptic('medium')
  }, 320)
}

function endFastForward() {
  if (holdTimer) {
    clearTimeout(holdTimer)
    holdTimer = null
  }
  if (fastForward.value) {
    fastForward.value = false
    if (videoEl.value) videoEl.value.playbackRate = 1
  }
}

function seekFromPointer(e: PointerEvent) {
  const el = videoEl.value
  const bar = e.currentTarget as HTMLElement | null
  if (!el || !bar || !duration.value) return
  const rect = bar.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)))
  el.currentTime = ratio * duration.value
  currentTime.value = el.currentTime
}

function onScrubDown(e: PointerEvent) {
  e.stopPropagation()
  scrubbing.value = true
  ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
  seekFromPointer(e)
}

function onScrubMove(e: PointerEvent) {
  if (!scrubbing.value) return
  e.stopPropagation()
  seekFromPointer(e)
}

function onScrubUp(e: PointerEvent) {
  if (!scrubbing.value) return
  e.stopPropagation()
  scrubbing.value = false
}

function onScrubKeydown(e: KeyboardEvent) {
  const el = videoEl.value
  if (!el || !duration.value) return
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    if (el.paused) void el.play().catch(() => {})
    else el.pause()
    flashGlyph()
    return
  }
  const step = e.shiftKey ? 10 : 5
  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    el.currentTime = Math.max(0, el.currentTime - step)
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    el.currentTime = Math.min(duration.value, el.currentTime + step)
  } else if (e.key === 'Home') {
    e.preventDefault()
    el.currentTime = 0
  } else if (e.key === 'End') {
    e.preventDefault()
    el.currentTime = duration.value
  }
  currentTime.value = el.currentTime
}

function openLightbox() {
  emit('open', props.media)
}

function onPlayerKeydown(e: KeyboardEvent) {
  if (isGifv.value) return
  if (e.target !== e.currentTarget) return
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault()
    togglePlay()
  }
}

onUnmounted(() => {
  if (glyphTimer) clearTimeout(glyphTimer)
  if (holdTimer) clearTimeout(holdTimer)
})
</script>

<template>
  <div
    class="pvp"
    :class="{ 'pvp--scrubbing': scrubbing }"
    tabindex="0"
    role="group"
    :aria-label="isGifv ? 'Animated image player' : 'Video player'"
    @pointerdown="onPointerDown"
    @pointerup="endFastForward"
    @pointercancel="endFastForward"
    @pointerleave="endFastForward"
    @keydown="onPlayerKeydown"
    @click.stop="togglePlay"
  >
    <video
      ref="videoEl"
      :src="media.url ?? undefined"
      :poster="media.previewUrl ?? undefined"
      preload="metadata"
      v-gifv-autoplay="isGifv && autoplayGifs"
      :loop="isGifv"
      :muted="effectiveMuted"
      playsinline
      :aria-label="media.description?.trim() || (isGifv ? 'Animated image' : 'Video attachment')"
      class="pvp__video"
      @play="isPaused = false"
      @pause="isPaused = true"
      @timeupdate="currentTime = videoEl?.currentTime || 0"
      @loadedmetadata="duration = videoEl?.duration || 0"
    />

    <span v-if="fastForward" class="pvp__speed-pill" aria-live="polite">2× ≫</span>

    <span
      v-else-if="isGifv || durationLabel"
      class="pvp__badge"
      aria-hidden="true"
    >{{ isGifv ? 'GIF' : durationLabel }}</span>

    <span
      v-if="showPauseGlyph || (isPaused && !isGifv)"
      class="pvp__glyph"
      aria-hidden="true"
    >
      <svg v-if="isPaused" width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5.5v13l11-6.5-11-6.5z" />
      </svg>
      <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <rect x="6" y="5" width="4" height="14" rx="1" />
        <rect x="14" y="5" width="4" height="14" rx="1" />
      </svg>
    </span>

    <button
      v-if="!isGifv"
      type="button"
      class="pvp__mute"
      :aria-label="muted ? 'Unmute video' : 'Mute video'"
      :aria-pressed="muted"
      @click.stop="toggleMuted"
    >
      {{ muted ? 'Muted' : 'Sound' }}
    </button>

    <button
      type="button"
      class="pvp__expand"
      aria-label="Open media viewer"
      title="Expand"
      @click.stop="openLightbox"
    >
      Expand
    </button>

    <p v-if="isGifv && !muted" class="pvp__gif-note" aria-live="polite">GIF stays silent</p>

    <div
      v-if="!isGifv && duration > 0"
      class="pvp__scrub"
      role="slider"
      aria-label="Video progress"
      :aria-valuemin="0"
      :aria-valuemax="Math.round(duration)"
      :aria-valuenow="Math.round(currentTime)"
      :aria-valuetext="scrubValueText"
      tabindex="0"
      @pointerdown="onScrubDown"
      @pointermove="onScrubMove"
      @pointerup="onScrubUp"
      @pointercancel="onScrubUp"
      @keydown="onScrubKeydown"
      @click.stop
    >
      <span v-if="scrubbing" class="pvp__scrub-tip">
        {{ fmtTime(currentTime) }} / −{{ fmtTime(Math.max(0, duration - currentTime)) }} · {{ fmtTime(duration) }}
      </span>
      <span class="pvp__scrub-track">
        <span class="pvp__scrub-fill" :style="{ width: `${progressPct}%` }" />
      </span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.pvp {
  position: relative;
  width: 100%;
  height: 100%;
  cursor: pointer;
  user-select: none;
  border-radius: inherit;
  overflow: hidden;
  background: #000;
}

.pvp__video {
  width: 100%;
  height: 100%;
  max-height: min(68dvh, 520px);
  display: block;
  object-fit: cover;
}

.pvp__badge,
.pvp__speed-pill {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  font-size: 0.6875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  backdrop-filter: blur(6px);
  pointer-events: none;
}

.pvp__speed-pill {
  left: 50%;
  transform: translateX(-50%);
  background: color-mix(in srgb, var(--neo-accent) 88%, #000);
}

.pvp__glyph {
  position: absolute;
  inset: 0;
  margin: auto;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.52);
  color: #fff;
  backdrop-filter: blur(6px);
  pointer-events: none;
}

.pvp__mute {
  position: absolute;
  right: 0.55rem;
  bottom: 0.85rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font: inherit;
  font-size: 0.6875rem;
  font-weight: 650;
  cursor: pointer;
  backdrop-filter: blur(6px);
}

.pvp__expand {
  position: absolute;
  right: 0.55rem;
  top: 0.55rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font: inherit;
  font-size: 0.6875rem;
  font-weight: 650;
  cursor: pointer;
  backdrop-filter: blur(6px);
  z-index: 2;
}

.pvp__gif-note {
  position: absolute;
  left: 0.55rem;
  bottom: 0.55rem;
  margin: 0;
  padding: 0.12rem 0.4rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 0.625rem;
  font-weight: 600;
  pointer-events: none;
}

.pvp__scrub {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 10px 0 0;
  cursor: ew-resize;
  touch-action: none;
}

.pvp__scrub-track {
  display: block;
  width: 100%;
  height: 3px;
  background: rgba(255, 255, 255, 0.28);
  transition: height 0.12s ease;
}

.pvp--scrubbing .pvp__scrub-track,
.pvp__scrub:hover .pvp__scrub-track {
  height: 6px;
}

.pvp__scrub-fill {
  display: block;
  height: 100%;
  background: var(--neo-accent, #fff);
}

.pvp__scrub-tip {
  position: absolute;
  bottom: 14px;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.78);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
</style>
