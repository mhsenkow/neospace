<script setup lang="ts">
/**
 * Chat bubble for direct-message threads (Threads / IG style).
 */

import type { mastodon } from 'masto'
import { sanitizeDisplayName, sanitizeStatusHtml } from '~/utils/sanitizeHtml'
import { emojify, emojiUrlSet } from '~/utils/emojify'
import { usePrefersReducedMotion } from '~/composables/usePrefersReducedMotion'
import { stripParticipantMentions } from '~/utils/dmMentions'
import { safeHttpUrl } from '~/utils/dmHelpers'
import { useOverlayStore } from '~/stores/overlay'
import { useStatusStore } from '~/stores/status'
import { useInstancesStore } from '~/stores/instances'
import { useToastStore } from '~/stores/toast'
import { useSettingsStore } from '~/stores/settings'
import { activeClient } from '~/composables/useMasto'
import { mediaAttachmentLoupeMeta } from '~/utils/mediaLoupe'
import { formatAbsoluteTime } from '~/utils/relativeTime'

const props = defineProps<{
  status: mastodon.v1.Status
  mine: boolean
  /** Show avatar + name above bubble (start of a run from this person) */
  showMeta?: boolean
  /** Show the timestamp (hidden mid-run so consecutive lines aren't each stamped). Default true. */
  showTime?: boolean
  /** Same sender as the bubble above, close in time — squares the top corner on the sender's side */
  joinPrev?: boolean
  /** Same sender as the bubble below, close in time — squares the bottom corner */
  joinNext?: boolean
  /** Optimistic send state for own bubbles */
  delivery?: 'pending' | 'failed' | 'sent'
  /** Group-DM participant handles — only strip leading mention links for these */
  participantAccts?: string[]
}>()

const emit = defineEmits<{
  retry: []
  /** Failed send: drop the bubble and put the text back in the composer */
  edit: []
  deleted: [statusId: string]
}>()

const overlay = useOverlayStore()
const statusStore = useStatusStore()
const toast = useToastStore()
const instancesStore = useInstancesStore()
const revealed = ref(false)
const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)
const cwButtonRef = ref<HTMLButtonElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
let longPressTimer: ReturnType<typeof setTimeout> | null = null
let longPressOpened = false

const isPending = computed(() => props.delivery === 'pending')
const isFailed = computed(() => props.delivery === 'failed')

/** Strip only participant mention links at the start — keep "@home tonight" etc. */
const bubbleHtml = computed(() =>
  // Custom emoji go in after sanitising (allowlisted urls only), like post cards
  emojify(
    sanitizeStatusHtml(
      stripParticipantMentions(
        props.status.content || '',
        props.participantAccts || [],
        props.status.mentions || [],
      ),
    ),
    props.status.emojis,
    { escape: false },
  ),
)

const senderNameHtml = computed(() => {
  const account = props.status.account
  const emojis = account.emojis || []
  return sanitizeDisplayName(
    emojify(account.displayName || account.username, emojis),
    emojiUrlSet(emojis),
  )
})

const settingsStore = useSettingsStore()
const reduceMotion = usePrefersReducedMotion()
/** Reduced motion, or the server's "autoplay GIFs" preference off, means tap-to-play */
const gifAutoplay = computed(() => !reduceMotion.value && settingsStore.readingPrefs.autoplayGifs)

/** A public / unlisted post inside a DM thread must not look like a private bubble */
const visibilityChip = computed(() => {
  switch (props.status.visibility) {
    case 'public': return 'Public post'
    case 'unlisted': return 'Unlisted post'
    case 'private': return 'Followers only'
    default: return ''
  }
})

/** Optimistic / failed bubbles have no server id yet — only Copy makes sense */
const hasServerId = computed(() => !props.delivery || props.delivery === 'sent')

const hasText = computed(() =>
  bubbleHtml.value.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().length > 0,
)

const spoilerText = computed(() => props.status.spoilerText?.trim() || '')
const hasSpoilerText = computed(() => !!spoilerText.value)
/** `sensitive` with no CW only marks media — Mastodon still shows the text */
const blurMediaOnly = computed(
  () => !!props.status.sensitive && !hasSpoilerText.value && !revealed.value,
)
const showSpoilerGate = computed(() => hasSpoilerText.value && !revealed.value)

const createdDate = computed(() => new Date(props.status.createdAt))

const editedAt = computed(() => props.status.editedAt || '')

const timeTitle = computed(() => {
  const date = createdDate.value
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  const sent = date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  if (!editedAt.value) return sent
  const edited = formatAbsoluteTime(editedAt.value)
  return edited ? `${sent} · Edited ${edited}` : `${sent} · Edited`
})

const timeLabel = computed(() => {
  const date = createdDate.value
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  }
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
})

const knownMedia = computed(() =>
  (props.status.mediaAttachments || []).filter((m) =>
    ['image', 'gifv', 'video', 'audio'].includes(m.type),
  ),
)

const unknownMedia = computed(() =>
  (props.status.mediaAttachments || []).filter(
    (m) => !['image', 'gifv', 'video', 'audio'].includes(m.type),
  ),
)

/** Link preview — http(s) only, and not when media already carries the post (as on post cards) */
const linkCard = computed(() => {
  const card = props.status.card
  if (!card?.url || !/^https?:\/\//i.test(card.url)) return null
  if (props.status.mediaAttachments?.length) return null
  return card
})

// Polls: a DM lives on the viewer's own server, so the poll id votes directly
const poll = ref<mastodon.v1.Poll | null>(props.status.poll ?? null)
watch(() => props.status.poll, (next) => {
  poll.value = next ?? null
})
const isVoting = ref(false)
const votePoll = async (choices: number[]) => {
  const current = poll.value
  if (!current || isVoting.value || current.expired || current.voted || !choices.length) return
  isVoting.value = true
  try {
    poll.value = await activeClient().v1.polls.$select(current.id).votes.create({ choices })
    toast.show({ message: 'Vote sent', duration: 2200 })
  } catch (e: unknown) {
    // Already voted elsewhere / closed: show the real state instead of a vague failure
    try {
      poll.value = await activeClient().v1.polls.$select(current.id).fetch()
    } catch {
      /* keep what we have */
    }
    const msg = e instanceof Error ? e.message : ''
    toast.show({ message: msg ? `Couldn’t vote — ${msg}` : 'Couldn’t vote' })
  } finally {
    isVoting.value = false
  }
}

const speakerLabel = computed(() => {
  if (props.mine) return 'You said'
  const name = props.status.account.displayName || props.status.account.username
  return `${name} said`
})

const galleryMedia = computed(() =>
  knownMedia.value.filter(
    (m) => (m.type === 'image' || m.type === 'gifv') && !!(m.url || m.previewUrl),
  ),
)

const openLightbox = (item: mastodon.v1.MediaAttachment) => {
  const images = galleryMedia.value
  const items = images.map((m, i) => {
    const src = (m.type === 'gifv' ? m.previewUrl || m.url : m.url || m.previewUrl)!
    const caption = m.description?.trim() || undefined
    return {
      src,
      alt:
        caption ||
        (images.length > 1 ? `Image ${i + 1} of ${images.length}` : 'Image with no description'),
      caption,
      preview: m.previewUrl && m.previewUrl !== m.url ? m.previewUrl : undefined,
      meta: mediaAttachmentLoupeMeta(m),
    }
  })
  const index = images.findIndex((m) => m.id === item.id)
  const current = items[index]
  if (!current) return
  overlay.openLightbox({ ...current, items, index })
}

const mediaButtonLabel = (item: mastodon.v1.MediaAttachment) => {
  const desc = item.description?.trim()
  return desc ? `Open image: ${desc}` : 'Open image: no description'
}

const toggleReveal = () => {
  revealed.value = !revealed.value
  if (revealed.value) {
    nextTick(() => contentRef.value?.focus())
  } else {
    nextTick(() => cwButtonRef.value?.focus())
  }
}

/** Server-supplied link for an attachment we can't render — http(s) only */
const originalHref = (item: mastodon.v1.MediaAttachment) =>
  safeHttpUrl(item.url) || safeHttpUrl(props.status.url)

const copyText = async () => {
  // Keep line breaks and decode entities (tag-stripping alone copied "&amp;")
  const html = bubbleHtml.value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
  const text = (new DOMParser().parseFromString(html, 'text/html').body.textContent || '').trim()
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast.show({ message: 'Message copied', duration: 2000 })
  } catch {
    /* ignore */
  }
  menuOpen.value = false
}

const deleteOwn = async () => {
  menuOpen.value = false
  // Delete as the account that was acting when the user opened the menu
  const accountId = instancesStore.activeAccount?.id
  if (!accountId) return
  const ok = await overlay.openConfirm({
    title: 'Delete this message?',
    body: 'It will be removed for everyone in the conversation.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  if (instancesStore.activeAccount?.id !== accountId) {
    toast.show({ message: 'Your account changed — nothing was deleted.' })
    return
  }
  try {
    await statusStore.deleteStatus(props.status.id, accountId)
    emit('deleted', props.status.id)
    toast.show({ message: 'Message deleted', duration: 2500 })
  } catch (e: unknown) {
    toast.show({
      message: e instanceof Error && e.message ? e.message : 'Couldn’t delete message',
    })
  }
}

const openAsPost = () => {
  menuOpen.value = false
  navigateTo(`/status/${props.status.id}`)
}

const onPointerDown = (e: PointerEvent) => {
  // Long-press is a touch gesture — a held mouse button is a text selection
  if (e.pointerType === 'mouse') return
  longPressOpened = false
  if (longPressTimer) clearTimeout(longPressTimer)
  longPressTimer = setTimeout(() => {
    menuOpen.value = true
    longPressOpened = true
  }, 550)
}

const onContextMenu = (e: Event) => {
  if (!longPressOpened && !menuOpen.value) return
  e.preventDefault()
  longPressOpened = false
}

const onPointerUp = () => {
  if (longPressTimer) {
    clearTimeout(longPressTimer)
    longPressTimer = null
  }
}

const onBubbleKeydown = (e: KeyboardEvent) => {
  const openMenu =
    (e.key === 'F10' && e.shiftKey) ||
    e.key === 'ContextMenu' ||
    (e.key === 'F10' && e.altKey)
  if (!openMenu) return
  e.preventDefault()
  menuOpen.value = true
}

onBeforeUnmount(() => {
  if (longPressTimer) clearTimeout(longPressTimer)
})
</script>

<template>
  <article
    class="msg-bubble"
    :class="{
      'msg-bubble--mine': mine,
      'msg-bubble--theirs': !mine,
      'msg-bubble--meta': showMeta,
      'msg-bubble--join-prev': joinPrev,
      'msg-bubble--join-next': joinNext,
      'msg-bubble--pending': isPending,
      'msg-bubble--failed': isFailed,
      'msg-bubble--menu': menuOpen,
    }"
    :aria-label="`${speakerLabel}, ${timeTitle}${isPending ? ', sending' : isFailed ? ', not delivered' : ''}`"
    :aria-busy="isPending || undefined"
    tabindex="0"
    @keydown="onBubbleKeydown"
    @pointerdown="onPointerDown"
    @pointerup="onPointerUp"
    @pointerleave="onPointerUp"
    @pointercancel="onPointerUp"
    @contextmenu="onContextMenu"
  >
    <div v-if="showMeta && !mine" class="msg-bubble__who">
      <img
        :src="status.account.avatar"
        alt=""
        class="msg-bubble__avatar"
      />
      <span class="msg-bubble__name" v-html="senderNameHtml" />
    </div>

    <div class="msg-bubble__row">
      <div ref="menuRef" class="msg-bubble__stack">
        <button
          v-if="hasSpoilerText"
          ref="cwButtonRef"
          type="button"
          class="msg-bubble__cw"
          :aria-expanded="revealed"
          @click="toggleReveal"
        >
          <NeoIcon name="eye-off" :size="14" :stroke="2" />
          <span>{{ spoilerText || 'Sensitive content' }}</span>
          <span class="msg-bubble__cw-action">{{ revealed ? 'Hide' : 'Show' }}</span>
        </button>

        <div
          v-if="!showSpoilerGate"
          ref="contentRef"
          class="msg-bubble__content"
          tabindex="-1"
        >
          <span v-if="visibilityChip" class="msg-bubble__visibility">{{ visibilityChip }}</span>
          <div
            v-if="hasText"
            class="msg-bubble__body"
            v-html="bubbleHtml"
          />

          <div
            v-if="knownMedia.length || unknownMedia.length"
            class="msg-bubble__media-wrap"
          >
            <div
              class="msg-bubble__media"
              :class="{ 'msg-bubble__media--cw': blurMediaOnly }"
            >
            <template v-for="item in knownMedia" :key="item.id">
              <!-- GIFV is a looping muted mp4: play it inline, don't hand it to the image lightbox -->
              <video
                v-if="item.type === 'gifv'"
                :src="item.url || undefined"
                :poster="item.previewUrl || undefined"
                class="msg-bubble__img"
                :autoplay="gifAutoplay"
                loop
                muted
                playsinline
                :controls="!gifAutoplay"
                preload="metadata"
                :aria-label="item.description?.trim() || 'Animated image'"
              />
              <button
                v-else-if="item.type === 'image'"
                type="button"
                class="msg-bubble__media-btn"
                :aria-label="mediaButtonLabel(item)"
                @click="openLightbox(item)"
              >
                <img
                  :src="item.previewUrl || item.url || undefined"
                  :alt="item.description || ''"
                  class="msg-bubble__img"
                  loading="lazy"
                />
              </button>
              <video
                v-else-if="item.type === 'video'"
                :src="item.url || undefined"
                :poster="item.previewUrl || undefined"
                class="msg-bubble__img"
                controls
                playsinline
                preload="none"
                :aria-label="item.description?.trim() || 'Video attachment'"
              />
              <audio
                v-else-if="item.type === 'audio'"
                :src="item.url || undefined"
                class="msg-bubble__audio"
                controls
                preload="metadata"
                :aria-label="item.description?.trim() || 'Audio attachment'"
              />
            </template>
            <p v-for="item in unknownMedia" :key="item.id" class="msg-bubble__unknown">
              Attachment unavailable —
              <a
                v-if="originalHref(item)"
                :href="originalHref(item) || undefined"
                target="_blank"
                rel="noopener noreferrer"
              >open original</a>
              <span v-else>open original</span>
            </p>
            </div>
            <button
              v-if="blurMediaOnly"
              type="button"
              class="msg-bubble__media-reveal"
              @click="revealed = true"
            >
              Show media
            </button>
          </div>

          <PostPoll
            v-if="poll"
            class="msg-bubble__embed"
            :poll="poll"
            :can-vote="instancesStore.isAuthenticated"
            :voting="isVoting"
            @vote="votePoll"
          />
          <PreviewCard v-if="linkCard" class="msg-bubble__embed" :card="linkCard" />
        </div>

        <time
          v-if="!isPending && !isFailed && showTime !== false"
          class="msg-bubble__time"
          :datetime="status.createdAt"
          :title="timeTitle"
        >{{ timeLabel }}<template v-if="editedAt"> · Edited</template></time>
        <p v-else-if="isPending" class="msg-bubble__delivery" role="status">Sending…</p>
        <p v-else class="msg-bubble__delivery msg-bubble__delivery--failed">
          Not delivered ·
          <button type="button" class="msg-bubble__delivery-btn" @click="emit('retry')">Retry</button>
          ·
          <button type="button" class="msg-bubble__delivery-btn" @click="emit('edit')">Edit</button>
        </p>
      </div>

      <!-- Shared APG menu button: focus, arrows, Escape, outside-close -->
      <NeoMenu
        v-model:open="menuOpen"
        class="msg-bubble__actions-trigger"
        label="Message actions"
        teleport
        @click.stop
      >
        <NeoIcon name="more" :size="16" :stroke="2" />
        <template #items>
          <button type="button" role="menuitem" @click="copyText">Copy text</button>
          <button v-if="mine && hasServerId" type="button" role="menuitem" @click="deleteOwn">Delete</button>
          <!-- For a direct message "/status/:id" is this same chat, so only offer it for public replies -->
          <button
            v-if="hasServerId && status.visibility !== 'direct'"
            type="button"
            role="menuitem"
            @click="openAsPost"
          >Open as post</button>
        </template>
      </NeoMenu>
    </div>
  </article>
</template>

<style lang="scss" scoped>
/* Runs of messages from one sender: tighten the corners that touch their neighbours */
.msg-bubble--theirs.msg-bubble--join-prev .msg-bubble__body {
  border-top-left-radius: 0.3rem;
}
.msg-bubble--theirs.msg-bubble--join-next .msg-bubble__body {
  border-bottom-left-radius: 0.3rem;
}
.msg-bubble--mine.msg-bubble--join-prev .msg-bubble__body {
  border-top-right-radius: 0.3rem;
}
.msg-bubble--mine.msg-bubble--join-next .msg-bubble__body {
  border-bottom-right-radius: 0.3rem;
}

/* Polls / link cards sit on a neutral card so they stay legible on accent ("mine") bubbles */
.msg-bubble__embed {
  margin-top: 0.35rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--neo-border-color);
  border-radius: var(--neo-radius-md, 0.85rem);
  background: var(--neo-bg-card);
  color: var(--neo-text-primary);
  max-width: 18rem;
}

.msg-bubble__visibility {
  align-self: flex-start;
  margin-bottom: 0.25rem;
  padding: 0.05rem 0.4rem;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: 0.6875rem;
  font-weight: 600;
  opacity: 0.8;
}

.msg-bubble {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 100%;
  padding: 0.1rem 0.75rem;

  &--mine {
    align-items: flex-end;
  }

  &--theirs {
    align-items: flex-start;
  }

  &--meta {
    margin-top: 0.65rem;
  }

  &__who {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.15rem;
  }

  &__avatar {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
  }

  &__name {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--neo-text-secondary);
  }

  &__row {
    display: flex;
    align-items: flex-end;
    gap: 0.25rem;
    max-width: min(85%, 28rem);
  }

  &__stack {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    position: relative;
  }

  // NeoMenu root (class falls through); the button itself is .neo-menu__trigger
  &__actions-trigger {
    flex-shrink: 0;
    color: var(--neo-text-tertiary);
    opacity: 0;

    :deep(.neo-menu__trigger) {
      width: 28px;
      height: 28px;
      border-radius: 50%;
    }

    .msg-bubble:focus-within &,
    .msg-bubble--menu & {
      opacity: 1;
    }

    @media (hover: hover) {
      .msg-bubble:hover & {
        opacity: 1;
      }
    }

    // Touch: long-press opens the same menu — hide the ⋯ until focus
    @media (hover: none), (pointer: coarse) {
      opacity: 0;

      .msg-bubble:focus-within &,
      .msg-bubble--menu & {
        opacity: 1;
      }

      :deep(.neo-menu__trigger) {
        width: 36px;
        height: 36px;
      }
    }
  }

  &__cw {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.55rem 0.75rem;
    border: 1px solid var(--neo-border-color);
    border-radius: var(--neo-radius-lg, 1rem);
    background: var(--neo-bg-tertiary);
    color: var(--neo-text-secondary);
    font: inherit;
    font-size: 0.8125rem;
    cursor: pointer;
    text-align: left;
  }

  &__cw-action {
    margin-left: 0.25rem;
    font-weight: 600;
    color: var(--neo-accent);
  }

  &__body {
    // Long-press on text opens our menu — don't also raise the iOS callout.
    // (Media keeps the native sheet so images can still be saved.)
    -webkit-touch-callout: none;
    padding: 0.55rem 0.8rem;
    border-radius: var(--neo-radius-lg, 1.1rem);
    background: var(--neo-bg-tertiary);
    color: var(--neo-text-primary);
    font-size: 0.9375rem;
    line-height: 1.4;
    overflow-wrap: anywhere;

    :deep(p) {
      margin: 0;
    }

    :deep(a) {
      color: var(--neo-accent);
    }
  }

  &--mine &__body {
    background: var(--neo-accent);
    color: var(--neo-text-on-accent, var(--neo-text-inverse));

    // Accent links vanished on the accent bubble
    :deep(a) {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  &__media-wrap {
    position: relative;
  }

  &__media {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;

    &--cw {
      filter: blur(14px);
      user-select: none;
    }
  }

  &__media-reveal {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: grid;
    place-items: center;
    margin: 0;
    border: none;
    border-radius: var(--neo-radius-md, 0.85rem);
    background: color-mix(in srgb, var(--neo-bg-primary) 55%, transparent);
    color: var(--neo-text-primary);
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  &__media-btn {
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    border-radius: var(--neo-radius-md, 0.85rem);
    overflow: hidden;
  }

  &__img {
    display: block;
    max-width: 100%;
    max-height: 16rem;
    border-radius: var(--neo-radius-md, 0.85rem);
    object-fit: cover;
  }

  &__audio {
    width: min(100%, 16rem);
  }

  &__unknown {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: var(--neo-radius-md, 0.85rem);
    background: var(--neo-bg-tertiary);
    font-size: 0.8125rem;
    color: var(--neo-text-secondary);

    a {
      color: var(--neo-accent);
    }
  }

  &__time {
    font-size: 0.75rem;
    color: var(--neo-text-tertiary);
    padding: 0 0.35rem;
  }

  &--mine &__time {
    text-align: right;
  }

  &--pending &__body {
    opacity: 0.72;
  }

  &__delivery {
    margin: 0;
    padding: 0 0.35rem;
    border: none;
    background: none;
    font: inherit;
    font-size: 0.75rem;
    color: var(--neo-text-tertiary);
    text-align: right;

    &--failed {
      color: var(--neo-danger, #c44);
      font-weight: 600;
    }
  }

  &__delivery-btn {
    min-height: 24px;
    padding: 0 0.15rem;
    border: none;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
}
</style>
