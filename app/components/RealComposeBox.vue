<script setup lang="ts">
/**
 * Compose — Threads-easy posting: drag/drop, paste, previews, Cmd+Enter
 */

import { useStatusStore, POLL_MIN_OPTIONS } from '~/stores/status'
import { useInstancesStore } from '~/stores/instances'
import { useSettingsStore } from '~/stores/settings'
import { useComposeHandoffStore } from '~/stores/composeHandoff'
import { useComposeMedia } from '~/composables/useComposeMedia'
import { useComposePoll } from '~/composables/useComposePoll'
import {
  formatScheduleAnnounce,
  isScheduledResult,
  useComposeSchedule,
} from '~/composables/useComposeSchedule'
import { useComposeVoiceNote } from '~/composables/useComposeVoiceNote'
import { cycleActiveAccountWithToast } from '~/composables/useSwitchAccount'
import { useAccountSwitcher } from '~/composables/useAccountSwitcher'
import { useToastStore } from '~/stores/toast'
import { emitComposedStatus } from '~/composables/useComposedStatus'
import { useComposeSheetStore, type ComposeContextPost, type ComposeEditAttachment } from '~/stores/composeSheet'
import {
  COMPOSE_BASE_LANGUAGE_OPTIONS,
  COMPOSE_MEDIA_ACCEPT,
  type ComposeLanguageOption,
} from '~/utils/composeConstants'
import { isImeEvent } from '~/composables/useComposerCore'
import { draftSaveMessage, useDraft } from '~/composables/useDraft'
import { useOfflineQueue } from '~/composables/useOfflineQueue'
import { mastodonLength } from '~/utils/mastodonLength'
import { useComposeAutocomplete } from '~/composables/useComposeAutocomplete'
import type { ComposeSuggestion } from '~/utils/composeTokens'
import { useOverlayStore } from '~/stores/overlay'
import { httpStatusFrom, mapComposeError } from '~/utils/friendlyError'
import type { mastodon } from 'masto'
import { usePrefersReducedMotion } from '~/composables/usePrefersReducedMotion'
import { nextRovingIndex } from '~/utils/rovingTablist'
import {
  modalityFromPost,
  useComposeModality,
  type ComposeModality,
} from '~/composables/useComposeModality'

const isApplePlatform = (() => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
    ?.platform || navigator.platform || ''
  return /Mac|iPhone|iPad|iPod/i.test(platform) || /Mac OS|iPhone|iPad|iPod/i.test(ua)
})()
const submitModHint = isApplePlatform ? '⌘↵' : 'Ctrl+Enter'
const submitKeyshortcuts = isApplePlatform ? 'Meta+Enter' : 'Control+Enter'

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const props = withDefaults(
  defineProps<{
    /** When set, posts as a reply to this status */
    inReplyToId?: string
    /** Append this URL when quoting (fediverse-friendly quote) */
    quoteUrl?: string
    /** Quoted post preview + local id for quoted_status_id when supported */
    quoteContext?: {
      id?: string
      name: string
      handle: string
      avatar?: string | null
      text: string
    } | null
    placeholder?: string
    title?: string
    /** Slimmer chrome for sticky thread reply bars */
    compact?: boolean
    /** Prefill (e.g. @acct) — applied once on mount */
    initialText?: string
    /** Prefilled content warning (delete & redraft) — opens the CW field */
    initialSpoiler?: string
    /** Own draft slot (e.g. `redraft:<id>`): prefill is real content, never swapped for a saved draft */
    draftSlot?: string
    /** Override default posting visibility (e.g. direct for DMs) */
    initialVisibility?: 'public' | 'unlisted' | 'private' | 'direct'
    /** Threads-style group/hashtag to tag on post */
    initialGroupTag?: string | null
    /** Keep the group tag locked (no picker) — group page compose */
    lockGroup?: boolean
    /**
     * Absorb Loom / cross-app handoff drafts.
     * Only one visible composer should accept — mobile sheet vs desktop column.
     */
    acceptHandoff?: boolean
    /** Soft-disable (reply dock resolving, etc.) — keeps layout, blocks input/submit */
    disabled?: boolean
    /**
     * Handles to mention on send (not shown in the field) — Threads-style reply /
     * ChatComposer pattern so the field stays empty and readable.
     */
    mentionAccts?: string[]
    /** Hide the footer Post button — parent shows it in sheet footer/header instead */
    submitInHeader?: boolean
    /** Threads New thread layout: author rail, slim tools, Add to thread, context card */
    threadsLayout?: boolean
    /** Parent post preview under the composer (reply sheet) */
    replyContext?: ComposeContextPost | null
    /**
     * Entry modality from the peek FAB — `media` opens the photo picker,
     * `write` focuses the field, `voice` starts recording when supported.
     */
    initialModality?: ComposeModality | null
    /** When set, Post updates this status instead of creating a new one */
    editStatusId?: string | null
  }>(),
  {
    placeholder: "What's new?",
    title: "What's new?",
    compact: false,
    lockGroup: false,
    acceptHandoff: true,
    disabled: false,
    submitInHeader: false,
    threadsLayout: false,
    replyContext: null,
    initialModality: null,
    editStatusId: null,
  },
)

const emit = defineEmits<{
  posted: [status: mastodon.v1.Status]
  /** A post was queued for later rather than published */
  scheduled: [status: mastodon.v1.ScheduledStatus]
}>()

const statusStore = useStatusStore()
const instancesStore = useInstancesStore()
const settingsStore = useSettingsStore()
const handoffStore = useComposeHandoffStore()
const overlayStore = useOverlayStore()
const toastStore = useToastStore()
const { open: openAccountSwitcher } = useAccountSwitcher()
const { recordSuccess: recordComposeModality } = useComposeModality()
type ThreadSegment = { id: string; text: string }
const extraSegments = ref<ThreadSegment[]>([])
const postOptionsOpen = ref(false)
const emojiPickerOpen = ref(false)
const emojiRootRef = ref<HTMLElement | null>(null)

const dismissEmojiPicker = () => {
  emojiPickerOpen.value = false
}

const emojiFocusIndex = ref(0)

const onEmojiPanelKeydown = (e: KeyboardEvent) => {
  if (!emojiPickerOpen.value) return
  const next = nextRovingIndex(emojiFocusIndex.value, COMMON_EMOJI.length, e.key)
  if (next === null) return
  e.preventDefault()
  emojiFocusIndex.value = next
  const root = emojiRootRef.value
  const btn = root?.querySelectorAll<HTMLButtonElement>('.compose-emoji__item')[next]
  btn?.focus()
}

watch(emojiPickerOpen, (open) => {
  if (open) emojiFocusIndex.value = 0
})

useFocusTrap(emojiRootRef, emojiPickerOpen, { onEscape: dismissEmojiPicker })

const onEmojiOutside = (e: PointerEvent) => {
  if (!emojiPickerOpen.value) return
  const root = emojiRootRef.value
  if (root?.contains(e.target as Node)) return
  dismissEmojiPicker()
}

watch(emojiPickerOpen, (open) => {
  if (!import.meta.client) return
  if (open) document.addEventListener('pointerdown', onEmojiOutside, true)
  else document.removeEventListener('pointerdown', onEmojiOutside, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onEmojiOutside, true)
})
const contextExpanded = ref(false)
const COMMON_EMOJI = ['😀', '😂', '🥰', '😍', '🔥', '👍', '👏', '🙌', '💯', '✨', '🎉', '❤️', '💜', '👀', '😅', '🙏']

const newSegmentId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `seg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

const content = ref(props.initialText || '')
const spoilerText = ref(props.initialSpoiler || '')
const visibility = ref<'public' | 'unlisted' | 'private' | 'direct'>(
  props.initialVisibility || settingsStore.defaultVisibility,
)
/** datetime-local value (local wall clock); empty = post now */
const scheduledLocal = ref('')
const showCW = ref(!!props.initialSpoiler)
const markSensitive = ref(settingsStore.defaultSensitive)
const editAttachments = ref<ComposeEditAttachment[]>([])
watch(
  () => props.editStatusId,
  (id) => {
    if (!id) {
      editAttachments.value = []
      return
    }
    const sheet = useComposeSheetStore()
    editAttachments.value = sheet.editAttachments.map((a) => ({ ...a }))
    markSensitive.value = sheet.editSensitive
  },
  { immediate: true },
)
const postLanguage = ref(settingsStore.defaultLanguage)
const isPosting = ref(false)
const error = ref<string | null>(null)
const handoffNotice = ref<string | null>(null)
let handoffNoticeTimer: ReturnType<typeof setTimeout> | null = null
/** The status field (ComposeAutocompleteHost) — `.el` is the underlying <textarea> */
const fieldRef = ref<{ el: HTMLTextAreaElement | null } | null>(null)
const textareaRef = computed(() => fieldRef.value?.el ?? null)
/** Threads layout's own hidden file input (the footer bar owns the other one) */
const fileInputRef = ref<HTMLInputElement | null>(null)
const toolsBarRef = ref<{ fileInput: HTMLInputElement | null } | null>(null)
const composeMediaRef = ref<{ el: HTMLElement | null } | null>(null)
const composeFocused = ref(false)
const reduceMotion = usePrefersReducedMotion()
/** Smooth scroll unless the user asked for less motion */
const scrollBehavior = (): ScrollBehavior => (reduceMotion.value ? 'auto' : 'smooth')

/** Keep the field above the soft keyboard — sheets own their scrollport. */
const onComposeFocus = () => {
  composeFocused.value = true
  if (typeof window === 'undefined' || !textareaRef.value) return
  // Compose sheet / fixed docks: parent keyboard helpers already pin + inset
  if (textareaRef.value.closest('.compose-sheet, .chat-composer, [data-keyboard-fixed]')) return
  window.setTimeout(() => {
    if (!textareaRef.value) return
    scrollFieldIntoKeyboardView(textareaRef.value, { behavior: scrollBehavior() })
  }, 280)
}
const selectedGroupTag = ref<string | null>(
  props.initialGroupTag ? props.initialGroupTag.replace(/^#/, '') : null,
)
// Unique per composer — the sheet can open over a page composer (groups, thread)
const mentionListId = `compose-mention-list-${useId()}`
const counterAnnounce = ref('')

/** Only lock the visibility control when compose started as a DM */
const isLockedDirect = computed(() => props.initialVisibility === 'direct')

const composeAriaLabel = computed(() => {
  if (props.inReplyToId) return props.title || 'Write a reply'
  if (props.quoteUrl) return props.title || 'Write a quote post'
  if (props.initialVisibility === 'direct') return props.title || 'Write a direct message'
  return props.title || props.placeholder || 'Write a post'
})

const {
  hasSchedule,
  scheduleMinLocal,
  scheduledAtIso,
  scheduleProblem,
  scheduleZone,
  clearSchedule,
} = useComposeSchedule(scheduledLocal)

const submitAriaLabel = computed(() => {
  if (isPosting.value) {
    if (hasSchedule.value) return 'Scheduling'
    return props.inReplyToId ? 'Sending reply' : 'Posting'
  }
  if (isUploading.value) return 'Uploading attachments'
  if (hasSchedule.value) return 'Schedule post'
  if (props.compact) return props.inReplyToId ? 'Send reply' : 'Post'
  return props.inReplyToId ? 'Reply' : 'Post'
})

/** Current post is a private mention/DM (locked or user-chosen) */
const isDirectCompose = computed(
  () => isLockedDirect.value || visibility.value === 'direct',
)

const canAddSegment = computed(
  () =>
    props.threadsLayout &&
    !props.compact &&
    !isDirectCompose.value &&
    !hasSchedule.value &&
    !isPosting.value,
)

const addThreadSegment = () => {
  if (!canAddSegment.value) return
  extraSegments.value = [...extraSegments.value, { id: newSegmentId(), text: '' }]
}

const removeThreadSegment = (id: string) => {
  extraSegments.value = extraSegments.value.filter((s) => s.id !== id)
}

const filledExtraSegments = computed(() =>
  extraSegments.value.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => s.text.length > 0),
)

const hasExtraSegmentDraft = computed(() =>
  extraSegments.value.some((s) => s.text.trim().length > 0),
)

const showGroupPicker = computed(
  () => !isDirectCompose.value && !props.compact && !props.lockGroup,
)

const draftKey = computed(() => {
  if (props.draftSlot) return props.draftSlot
  // Per conversation / recipient: one shared 'dm' slot restored Alice's private
  // draft into a message to Bob.
  if (props.initialVisibility === 'direct') {
    const to = props.inReplyToId || (props.initialText || '').trim().toLowerCase()
    return to ? `dm:${to}` : 'dm'
  }
  if (props.inReplyToId) return `reply:${props.inReplyToId}`
  if (props.quoteUrl) return `quote:${props.quoteUrl}`
  const tag = props.initialGroupTag?.replace(/^#/, '').trim()
  if (tag) return `group:${tag}`
  return 'new'
})

const {
  text: draftText,
  spoiler: draftSpoiler,
  visibility: draftVisibility,
  poll: draftPoll,
  saveError: draftSaveError,
  conflict: draftConflict,
  resolveConflict: resolveDraftConflict,
  restore: restoreDraft,
  clear: clearDraft,
  flush: flushDraft,
  scheduleSave: scheduleDraftSave,
} = useDraft(draftKey)

const applyDraftPoll = () => {
  const snap = draftPoll.value
  if (!snap || hasMedia.value) return
  showPoll.value = true
  pollOptions.value = snap.options.length >= 2 ? [...snap.options] : ['', '']
  pollDuration.value = snap.duration
  pollMultiple.value = snap.multiple
  pollHideTotals.value = snap.hideTotals && canHidePollTotals.value
}

const applyDraft = () => {
  if (draftText.value) {
    content.value = draftText.value
  }
  if (draftSpoiler.value) {
    spoilerText.value = draftSpoiler.value
    showCW.value = true
  }
  if (draftVisibility.value && !isLockedDirect.value) {
    visibility.value = draftVisibility.value
  }
  applyDraftPoll()
}

/** Autosave couldn't keep the whole draft — say so instead of losing text quietly */
const draftWarning = computed(() =>
  draftSaveError.value ? draftSaveMessage(draftSaveError.value) : '',
)

/** Another tab saved different text into this draft — take theirs or keep ours */
const resolveConflictChoice = (choice: 'theirs' | 'mine') => {
  const theirs = resolveDraftConflict(choice)
  if (!theirs) return
  content.value = theirs.text
  spoilerText.value = theirs.spoiler
  showCW.value = !!theirs.spoiler
  if (theirs.visibility && !isLockedDirect.value) visibility.value = theirs.visibility
  draftPoll.value = theirs.poll ?? null
  if (theirs.poll) applyDraftPoll()
  else resetPoll()
}

const persistDraft = () => {
  // The prefilled "@handle " alone isn't a draft (and kept a junk key per reply)
  draftText.value =
    !props.draftSlot && content.value.trim() === (props.initialText || '').trim()
      ? ''
      : content.value
  draftSpoiler.value = showCW.value ? spoilerText.value : ''
  draftVisibility.value = visibility.value
  draftPoll.value =
    showPoll.value && filledPollOptions.value.length >= POLL_MIN_OPTIONS
      ? {
          options: [...pollOptions.value],
          duration: pollDuration.value,
          multiple: pollMultiple.value,
          hideTotals: pollHideTotals.value,
        }
      : showPoll.value
        ? {
            options: pollOptions.value.length >= 2 ? [...pollOptions.value] : ['', ''],
            duration: pollDuration.value,
            multiple: pollMultiple.value,
            hideTotals: pollHideTotals.value,
          }
        : null
  scheduleDraftSave()
}

const {
  attachments,
  isDragging,
  isUploading,
  hasMedia,
  mediaIds,
  allReady,
  canAddMore,
  maxAttachments,
  altMax,
  addFiles,
  removeAttachment,
  clearAttachments,
  clearHandoffAttachments,
  uploadAnnounce,
  mediaStorageHost,
  mediaOptimizeSummary,
  peerTubeHint,
  dismissPeerTubeHint,
  accountSwitchNotice,
  dismissAccountSwitchNotice,
  retryUpload,
  cancelUpload,
  setDescription,
  flushAltDescriptions,
  onDragEnter,
  onDragLeave,
  onDragOver,
  onDrop,
  onPaste,
} = useComposeMedia()

/** Typed something beyond the reply's prefilled @mention */
const hasOwnContent = computed(() => {
  const text = content.value.trim()
  // A redraft's prefill is the user's own (just-deleted) post — losing it needs a confirm
  return !!text && (!!props.draftSlot || text !== (props.initialText || '').trim())
})

// ── Poll (persisted with drafts as a scalar snapshot; media still is not) ──
const {
  pollLimits,
  POLL_MAX_OPTIONS_LIVE,
  POLL_DURATIONS,
  showPoll,
  pollOptions,
  pollDuration,
  pollMultiple,
  pollHideTotals,
  canHidePollTotals,
  pollEditorRef,
  filledPollOptions,
  pollValid,
  pollError,
  pollHint,
  resetPoll,
  togglePoll,
} = useComposePoll({ content, hasMedia, isPosting, scrollBehavior })

const { voiceNote, voiceBusy, voiceElapsedLabel, toggleVoiceNote } = useComposeVoiceNote({
  addFiles,
  showPoll,
  canAddMore,
})

/** Screen-reader confirmation — the form just resets on success otherwise */
const postAnnounce = ref('')
let postAnnounceTimer: ReturnType<typeof setTimeout> | null = null
const announcePosted = (message: string) => {
  postAnnounce.value = message
  if (postAnnounceTimer) clearTimeout(postAnnounceTimer)
  postAnnounceTimer = setTimeout(() => {
    postAnnounce.value = ''
  }, 4000)
}
onBeforeUnmount(() => {
  if (postAnnounceTimer) clearTimeout(postAnnounceTimer)
})

/** Threads pill: stay one row until you engage */
const compactExpanded = computed(
  () =>
    !props.compact ||
    composeFocused.value ||
    hasOwnContent.value ||
    hasMedia.value ||
    showCW.value ||
    !!error.value ||
    !!handoffNotice.value,
)

const maxLength = computed(() => instancesStore.statusMaxCharacters)
const urlOpts = computed(() => ({ urlWeight: instancesStore.statusUrlWeight }))

const groupTagSuffix = computed(() => {
  const tag = selectedGroupTag.value?.replace(/^#/, '').trim()
  if (!tag || isDirectCompose.value) return ''
  const already = new RegExp(`(?:^|\\s)#${escapeRegExp(tag)}(?=$|\\s|[\\p{P}\\p{S}])`, 'iu').test(
    content.value,
  )
  return already ? '' : ` #${tag}`
})

const effectiveMaxLength = computed(() => maxLength.value - groupTagSuffix.value.length)
/** Mentions added on send (not shown) still count toward the limit */
const mentionPrefixLen = computed(() => {
  let scratch = content.value.trim()
  let added = 0
  for (const raw of props.mentionAccts || []) {
    const acct = raw.replace(/^@/, '').trim()
    if (!acct) continue
    const mention = `@${acct}`
    const escaped = mention.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const already = new RegExp(
      `(?:^|[\\s\\u200B])${escaped}(?=$|[\\s\\u200B]|[^\\w.])`,
      'i',
    ).test(` ${scratch} `)
    if (!already) {
      added += mastodonLength(mention, urlOpts.value) + (scratch ? 1 : 0)
      scratch = scratch ? `${mention} ${scratch}` : mention
    }
  }
  return added
})

/** Count status body + quote URL + CW the way Mastodon weighs characters */
const characterCount = computed(() => {
  let body = content.value
  const quote = props.quoteUrl?.trim()
  if (quote && !body.includes(quote)) {
    body = `${body.trim()}${body.trim() ? '\n\n' : ''}${quote}`
  }
  const cw = showCW.value ? spoilerText.value : ''
  return (
    mastodonLength(body, urlOpts.value) +
    mentionPrefixLen.value +
    (cw ? mastodonLength(cw, urlOpts.value) : 0)
  )
})
const isOverLimit = computed(() => characterCount.value > effectiveMaxLength.value)
const isNearLimit = computed(
  () => characterCount.value > effectiveMaxLength.value * 0.9 && !isOverLimit.value,
)
const CHAR_RING_CIRCUMFERENCE = 2 * Math.PI * 8
const charRingOffset = computed(() => {
  const ratio = Math.min(1, Math.max(0, characterCount.value / Math.max(1, effectiveMaxLength.value)))
  return CHAR_RING_CIRCUMFERENCE * (1 - ratio)
})
const charsRemaining = computed(() => effectiveMaxLength.value - characterCount.value)
const missingAltCount = computed(
  () =>
    attachments.value.filter(
      (a) => !a.uploading && !a.error && a.remoteId && !a.description?.trim(),
    ).length,
)
const canPost = computed(() => {
  const hasText = content.value.trim().length > 0
  const hasExtras = filledExtraSegments.value.length > 0
  const hasQuote = !!props.quoteUrl
  // Multi-segment: first segment may be media-only; extras need their own text
  const hasBody = hasText || hasMedia.value || hasQuote || hasExtras
  return (
    hasBody &&
    !isOverLimit.value &&
    !isPosting.value &&
    !isUploading.value &&
    !props.disabled &&
    pollValid.value &&
    !(showPoll.value && hasMedia.value) &&
    (!showPoll.value || hasText) &&
    !(hasSchedule.value && hasExtras) &&
    allReady.value &&
    instancesStore.isAuthenticated
  )
})

const inputLocked = computed(() => isPosting.value || props.disabled)

const postingAs = computed(() => {
  const account = instancesStore.activeAccount
  if (!account?.user) return null
  const acct = account.user.acct || account.user.username
  const host = account.url.replace(/^https?:\/\//, '')
  return acct.includes('@') ? `@${acct}` : `@${acct}@${host}`
})

/** Media / reply IDs belong to the active server — switching mid-compose breaks the post */
const canSwitchPostingAccount = computed(
  () =>
    instancesStore.authenticatedInstances.length > 1 &&
    !hasMedia.value &&
    !isUploading.value &&
    !props.inReplyToId &&
    !props.quoteUrl &&
    !hasExtraSegmentDraft.value,
)

/** Why the account pill is locked — keep it tappable so the reason isn’t a mystery */
const accountSwitchLockReason = computed(() => {
  if (instancesStore.authenticatedInstances.length < 2) return null
  if (props.inReplyToId) return 'Replies use the account viewing this thread'
  if (props.quoteUrl) return 'Quotes use the account that resolved this post'
  if (hasMedia.value || isUploading.value) return 'Remove uploaded media to switch posting server'
  if (hasExtraSegmentDraft.value) return 'Finish or clear extra thread parts to switch accounts'
  return null
})

const cyclePostingAccount = () => {
  if (!canSwitchPostingAccount.value) {
    if (accountSwitchLockReason.value) {
      toastStore.show({ message: accountSwitchLockReason.value, duration: 3200 })
    }
    return
  }
  cycleActiveAccountWithToast()
}

const openPostingAccountPicker = () => {
  if (!canSwitchPostingAccount.value) {
    if (accountSwitchLockReason.value) {
      toastStore.show({ message: accountSwitchLockReason.value, duration: 3200 })
    }
    return
  }
  openAccountSwitcher()
}

const insertEmoji = (emoji: string) => {
  const ta = textareaRef.value
  const start = ta?.selectionStart ?? content.value.length
  const end = ta?.selectionEnd ?? start
  content.value = `${content.value.slice(0, start)}${emoji}${content.value.slice(end)}`
  emojiPickerOpen.value = false
  nextTick(() => {
    const caret = start + emoji.length
    ta?.focus()
    ta?.setSelectionRange(caret, caret)
  })
}

const openPostOptions = () => {
  postOptionsOpen.value = true
}

const closePostOptions = () => {
  postOptionsOpen.value = false
}

watch(hasSchedule, (on) => {
  if (on && extraSegments.value.length) {
    // Scheduling is single-segment only — drop empty trailers, keep text as toast if needed
    const kept = filledExtraSegments.value
    if (kept.length) {
      toastStore.show({
        message: 'Scheduling posts one segment at a time — extra thread parts were cleared.',
        duration: 4500,
      })
    }
    extraSegments.value = []
  }
})

watch([characterCount, isOverLimit, isNearLimit], () => {
  if (isOverLimit.value) {
    counterAnnounce.value = `Over character limit by ${characterCount.value - effectiveMaxLength.value}`
  } else if (isNearLimit.value) {
    counterAnnounce.value = `${effectiveMaxLength.value - characterCount.value} characters left`
  } else {
    counterAnnounce.value = ''
  }
})

const languageOptions = computed<ComposeLanguageOption[]>(() => {
  const cur = postLanguage.value
  if (cur && !COMPOSE_BASE_LANGUAGE_OPTIONS.some((o) => o.code === cur)) {
    return [{ code: cur, label: cur.toUpperCase() }, ...COMPOSE_BASE_LANGUAGE_OPTIONS]
  }
  return [...COMPOSE_BASE_LANGUAGE_OPTIONS]
})

const mentionFlipUp = ref(false)

const syncMentionPlacement = () => {
  if (typeof window === 'undefined' || !mentionOpen.value) return
  const ta = textareaRef.value
  if (!ta) return
  const rect = ta.getBoundingClientRect()
  const vv = window.visualViewport
  const viewportBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  mentionFlipUp.value = viewportBottom - rect.bottom < 240
}

const resetForm = () => {
  content.value = props.inReplyToId && props.initialText ? props.initialText : ''
  spoilerText.value = ''
  showCW.value = false
  markSensitive.value = settingsStore.defaultSensitive
  visibility.value = props.initialVisibility || settingsStore.defaultVisibility
  scheduledLocal.value = ''
  selectedGroupTag.value = props.initialGroupTag
    ? props.initialGroupTag.replace(/^#/, '')
    : null
  clearAttachments()
  resetPoll()
  extraSegments.value = []
  postOptionsOpen.value = false
  emojiPickerOpen.value = false
  error.value = null
  closeMentions()
}

// While the popup is open, re-place it when the viewport or on-screen keyboard changes
// (resize / visualViewport) — never touches focus or the caret.
let placementRaf = 0
const replaceMentionPopup = () => {
  if (placementRaf) return
  placementRaf = requestAnimationFrame(() => {
    placementRaf = 0
    syncMentionPlacement()
  })
}
const unwatchPlacement = ref<(() => void) | null>(null)
const stopPlacementWatch = () => {
  unwatchPlacement.value?.()
  unwatchPlacement.value = null
  if (placementRaf) cancelAnimationFrame(placementRaf)
  placementRaf = 0
}
const startPlacementWatch = () => {
  if (unwatchPlacement.value || typeof window === 'undefined') return
  const vv = window.visualViewport
  window.addEventListener('resize', replaceMentionPopup)
  vv?.addEventListener('resize', replaceMentionPopup)
  vv?.addEventListener('scroll', replaceMentionPopup)
  unwatchPlacement.value = () => {
    window.removeEventListener('resize', replaceMentionPopup)
    vv?.removeEventListener('resize', replaceMentionPopup)
    vv?.removeEventListener('scroll', replaceMentionPopup)
  }
}
onBeforeUnmount(stopPlacementWatch)

/** @mention / #hashtag / :emoji: autocomplete — one token machine, shared keyboard nav */
const autocomplete = useComposeAutocomplete({
  text: () => content.value,
  caret: () => textareaRef.value?.selectionStart ?? content.value.length,
})
const {
  items: suggestions,
  searching: mentionSearching,
  outcome: mentionOutcome,
  index: mentionIndex,
  open: mentionOpen,
  listShown: mentionListShown,
} = autocomplete
const suggestionKind = computed(() => autocomplete.token.value?.kind ?? 'mention')
const activeMentionId = computed(() => autocomplete.activeId(mentionListId))
watch(mentionOpen, (isOpen) => (isOpen ? startPlacementWatch() : stopPlacementWatch()))

const submitShortcutTitle = computed(() => {
  if (isUploading.value) return 'Waiting for uploads…'
  if (props.inReplyToId) return `Reply (${submitModHint})`
  if (isDirectCompose.value) return `Send (${submitModHint})`
  return `Post (${submitModHint})`
})

const closeMentions = () => {
  autocomplete.close()
  mentionFlipUp.value = false
}

const syncMentions = () => {
  autocomplete.sync()
  if (autocomplete.open.value) nextTick(syncMentionPlacement)
  else mentionFlipUp.value = false
}

/** Replaces only the active token — text around (and other tokens) stay intact */
const insertSuggestion = (item: ComposeSuggestion) => {
  const out = autocomplete.pick(item)
  if (!out) return
  content.value = out.text
  mentionFlipUp.value = false
  nextTick(() => {
    textareaRef.value?.focus()
    textareaRef.value?.setSelectionRange(out.caret, out.caret)
  })
}

/** Combobox wiring + popup state shared by every ComposeAutocompleteHost mount */
const hostBindings = computed(() => ({
  listId: mentionListId,
  listShown: mentionListShown.value,
  activeDescendantId: activeMentionId.value,
  open: mentionOpen.value,
  items: suggestions.value,
  kind: suggestionKind.value,
  searching: mentionSearching.value,
  outcome: mentionOutcome.value,
  activeIndex: mentionIndex.value,
  flipUp: mentionFlipUp.value,
}))

watch(
  () => [settingsStore.defaultVisibility, settingsStore.defaultSensitive] as const,
  ([vis, sensitive]) => {
    // Only apply defaults when compose is empty (don't yank mid-draft)
    if (!content.value.trim() && !hasMedia.value && !isPosting.value) {
      visibility.value = vis
      markSensitive.value = sensitive
    }
  },
)

const prependMentions = (text: string) => {
  let body = text.trim()
  const accts = (props.mentionAccts || [])
    .map((a) => a.replace(/^@/, '').trim())
    .filter(Boolean)
  for (const acct of accts) {
    const mention = `@${acct}`
    const escaped = mention.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const already = new RegExp(
      `(?:^|[\\s\\u200B])${escaped}(?=$|[\\s\\u200B]|[^\\w.])`,
      'i',
    ).test(` ${body} `)
    if (!already) body = body ? `${mention} ${body}` : mention
  }
  return body
}

const handlePost = async () => {
  if (!canPost.value) return

  if (missingAltCount.value > 0) {
    const ok = await overlayStore.openConfirm({
      title: 'Add image descriptions?',
      body:
        missingAltCount.value === 1
          ? 'One image has no alt text. Post anyway?'
          : `${missingAltCount.value} images have no alt text. Post anyway?`,
      confirmLabel: 'Post without alt',
    })
    // The world may have moved while the dialog was up (another submit, upload error)
    if (!ok || !canPost.value) return
  }

  isPosting.value = true
  error.value = null

  try {
    // In-place edit — text / CW only (media & poll edits stay on delete-&-redraft)
    if (props.editStatusId) {
      const accountId = instancesStore.activeAccountId
      if (!accountId) throw new Error('Sign in to edit')
      const edited = await statusStore.updateStatus(props.editStatusId, content.value.trim(), {
        accountId,
        spoilerText: showCW.value ? spoilerText.value : undefined,
        sensitive: markSensitive.value,
        language: postLanguage.value || undefined,
        mediaAttributes: editAttachments.value.map((media) => ({
          id: media.id,
          description: media.description,
        })),
      })
      clearDraft()
      resetForm()
      emitComposedStatus(edited)
      emit('posted', edited)
      announcePosted('Post updated')
      return
    }

    let body = prependMentions(content.value)
    const quote = props.quoteUrl?.trim()
    const quotedStatusIdEarly = props.quoteContext?.id?.trim() || undefined
    // Native quotedStatusId servers don't need the URL stuffed into the body;
    // keep URL append only as a fallback for instances without quote support.
    if (quote && !quotedStatusIdEarly && !body.includes(quote)) {
      body = `${body.trim()}\n\n${quote}`
    }
    const tag = selectedGroupTag.value?.replace(/^#/, '').trim()
    // Never append community tags to private messages
    if (tag && visibility.value !== 'direct' && props.initialVisibility !== 'direct') {
      const hasTag = new RegExp(`(?:^|\\s)#${escapeRegExp(tag)}(?=$|\\s|[\\p{P}\\p{S}])`, 'iu').test(body)
      if (!hasTag) body = `${body.trim()} #${tag}`.trim()
    }

    await flushAltDescriptions()
    const postVisibility: typeof visibility.value =
      props.initialVisibility === 'direct' || visibility.value === 'direct'
        ? 'direct'
        : visibility.value

    if (hasSchedule.value && (!scheduledAtIso.value || scheduleProblem.value)) {
      throw new Error(scheduleProblem.value || 'Pick a valid schedule time')
    }

    const chain = filledExtraSegments.value
    if (hasSchedule.value && chain.length) {
      throw new Error('Clear the schedule or remove extra thread parts before posting')
    }

    // First segment may be media/quote-only; extras are text-only follow-ups
    if (!body.trim() && !mediaIds.value.length && !quote && !chain.length) {
      throw new Error('Write something or add a photo')
    }
    if (!body.trim() && !mediaIds.value.length && !quote && chain.length) {
      // Promote first extra into the lead post when the main field is empty
      body = chain[0]!.text
      chain.shift()
    }

    const quotedStatusId = quotedStatusIdEarly
    const postOpts = {
      visibility: postVisibility,
      spoilerText: showCW.value ? spoilerText.value : undefined,
      mediaIds: mediaIds.value,
      sensitive: markSensitive.value || undefined,
      inReplyToId: props.inReplyToId,
      language: postLanguage.value || undefined,
      scheduledAt: scheduledAtIso.value,
      ...(showPoll.value
        ? {
            poll: {
              options: filledPollOptions.value,
              expiresIn: pollDuration.value,
              multiple: pollMultiple.value || undefined,
              hideTotals: pollHideTotals.value || undefined,
            },
          }
        : {}),
    }

    if (import.meta.client && !navigator.onLine && !props.editStatusId) {
      if (mediaIds.value.length || quote || showPoll.value || hasSchedule.value || chain.length) {
        throw new Error('That post needs a connection. A text post or reply can wait until you’re back online.')
      }
      const accountId = instancesStore.activeAccountId
      if (!accountId) throw new Error('Sign in to post')
      const { enqueue } = useOfflineQueue()
      enqueue({
        kind: 'status',
        statusId: `offline:${Date.now()}`,
        instanceId: accountId,
        text: body,
        inReplyToId: props.inReplyToId || undefined,
        visibility: postVisibility,
        spoilerText: showCW.value ? spoilerText.value : undefined,
        language: postLanguage.value || undefined,
      })
      clearDraft()
      resetForm()
      toastStore.show({
        message: props.inReplyToId
          ? 'Reply queued — it’ll send when you’re back online'
          : 'Post queued — it’ll send when you’re back online',
        duration: 4000,
      })
      useComposeSheetStore().hide()
      return
    }

    let result: mastodon.v1.Status | mastodon.v1.ScheduledStatus
    try {
      result = await statusStore.postStatus(body, {
        ...postOpts,
        quotedStatusId,
      })
    } catch (e: unknown) {
      // Native quotes aren't universal — fall back to URL-in-body quote posts
      const code = httpStatusFrom(e)
      if (quotedStatusId && (code === 404 || code === 422)) {
        let fallback = body
        if (quote && !fallback.includes(quote)) {
          fallback = `${fallback.trim()}\n\n${quote}`
        }
        result = await statusStore.postStatus(fallback, postOpts)
      } else {
        throw e
      }
    }

    if (isScheduledResult(result)) {
      clearDraft()
      resetForm()
      announcePosted(`Scheduled for ${formatScheduleAnnounce(result.scheduledAt)}`)
      emit('scheduled', result)
      return
    }

    let lastStatus = result
    // Fan-out every segment to timelines; emit `posted` once so the sheet closes once
    emitComposedStatus(lastStatus)

    // Threads "Add to thread" — each following segment replies to the previous
    let postedCount = 1
    for (let segIdx = 0; segIdx < chain.length; segIdx++) {
      const seg = chain[segIdx]!
      try {
        const next = await statusStore.postStatus(seg.text, {
          visibility: postVisibility,
          inReplyToId: lastStatus.id,
          language: postLanguage.value || undefined,
        })
        if (isScheduledResult(next)) break
        lastStatus = next
        emitComposedStatus(lastStatus)
        postedCount += 1
      } catch (e: unknown) {
        // Keep unposted remaining segments so the user can copy or retry them instead of losing work
        const remaining = chain.slice(segIdx)
        content.value = remaining[0]?.text || ''
        extraSegments.value = remaining.slice(1).map((r) => ({ id: newSegmentId(), text: r.text }))
        toastStore.show({
          message: `Posted ${postedCount} part${postedCount === 1 ? '' : 's'}, remaining ${remaining.length} kept in composer to retry.`,
          duration: 7000,
        })
        error.value = mapComposeError(e, {
          inReplyToId: lastStatus.id,
          hasMedia: false,
        })
        emit('posted', lastStatus)
        return
      }
    }

    // Teach the peek FAB what you usually post (skip replies — those aren't "new thread")
    if (!props.inReplyToId && !props.quoteUrl) {
      recordComposeModality(
        modalityFromPost({
          hasMedia: mediaIds.value.length > 0,
          hasVoice: attachments.value.some((a) => /^audio\//i.test(a.file.type)),
        }),
      )
    }
    clearDraft()
    resetForm()
    emit('posted', lastStatus)
    announcePosted(
      postedCount > 1
        ? `Posted ${postedCount} parts`
        : props.inReplyToId
          ? 'Reply posted'
          : 'Posted',
    )
    nextTick(() => {
      textareaRef.value?.focus()
      if (props.initialText && content.value === props.initialText) {
        const len = content.value.length
        textareaRef.value?.setSelectionRange(len, len)
      }
    })
  } catch (e: unknown) {
    error.value = mapComposeError(e, {
      inReplyToId: props.inReplyToId,
      quotedStatusId: props.quoteContext?.id,
      hasMedia: mediaIds.value.length > 0,
    })
  } finally {
    isPosting.value = false
  }
}

const submitLabel = computed(() => {
  if (isPosting.value) {
    if (props.editStatusId) return 'Saving…'
    if (hasSchedule.value) return 'Scheduling…'
    return props.inReplyToId ? 'Sending…' : 'Posting…'
  }
  if (isUploading.value) return 'Uploading…'
  if (props.editStatusId) return 'Save'
  if (hasSchedule.value) return 'Schedule'
  if (props.inReplyToId) return 'Reply'
  if (isDirectCompose.value) return 'Send'
  return 'Post'
})

const cwInputRef = ref<HTMLInputElement | null>(null)

const toggleCW = () => {
  showCW.value = !showCW.value
  if (!showCW.value) spoilerText.value = ''
  else nextTick(() => cwInputRef.value?.focus())
}

const openFilePicker = () => {
  if (!canAddMore.value || isPosting.value || showPoll.value) return
  ;(fileInputRef.value ?? toolsBarRef.value?.fileInput)?.click()
}

const onFilePicked = async (e: Event) => {
  const input = e.target as HTMLInputElement
  await addFiles(input.files)
  input.value = ''
}

const onKeydown = (e: KeyboardEvent) => {
  if (isImeEvent(e)) return
  const handled = autocomplete.handleKeydown(e)
  if (handled) {
    e.preventDefault()
    e.stopPropagation()
    if (typeof handled === 'object') insertSuggestion(handled.picked)
    else if (e.key === 'Escape') mentionFlipUp.value = false
    return
  }
  // Compact reply / Threads pill: Enter sends (Shift+Enter keeps a newline)
  if (props.compact && e.key === 'Enter' && !e.shiftKey && !(e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    void handlePost()
    return
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault()
    void handlePost()
  }
}

const onComposeInput = () => {
  syncMentions()
}

const onMentionKeyup = (e: KeyboardEvent) => {
  // Don't reset arrow selection when navigating the popup
  if (['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) return
  if (isImeEvent(e)) return
  syncMentions()
}

const hostHandlers = {
  focus: onComposeFocus,
  blur: () => {
    composeFocused.value = false
  },
  paste: onPaste,
  keydown: onKeydown,
  keyup: onMentionKeyup,
  input: onComposeInput,
  caretClick: () => syncMentions(),
  select: insertSuggestion,
}

const focusComposer = () => {
  textareaRef.value?.focus()
}

/** True when `next` looks like the same handoff plus a page/story URL (or is simply fuller). */
const handoffIsUpgrade = (current: string, next: string): boolean => {
  if (next.length <= current.length) return false
  const urlIn = (s: string) => /https?:\/\/\S+/i.test(s)
  if (urlIn(next) && !urlIn(current)) return true
  // Same first line (title / lead) → treat as the postMessage upgrade of the query caption
  const first = (s: string) => s.split(/\n/)[0]?.trim() || ''
  return !!first(current) && first(current) === first(next)
}

const applyHandoff = async () => {
  // Only the active composer absorbs Loom shares — not reply bars / hidden mounts
  if (
    !props.acceptHandoff ||
    props.inReplyToId ||
    !handoffStore.hasPending
  ) {
    return
  }
  const draft = handoffStore.take()
  if (!draft) return
  // Prefer handoff text; keep existing if user already typed and draft is media-only.
  // bruh often lands a short query caption first, then upgrades with caption + page link —
  // replace when the new draft is a strict upgrade of what's already in the box.
  if (draft.text) {
    const current = content.value.trim()
    const next = draft.text.trim()
    if (!current) {
      content.value = draft.text
    } else if (next === current || current.includes(next)) {
      /* already have it (or a longer version) */
    } else if (next.includes(current) || handoffIsUpgrade(current, next)) {
      content.value = draft.text
    } else {
      content.value = `${current}\n\n${draft.text}`
    }
  }
  // Replace prior handoff media only — keep attachments the user added themselves
  if (draft.files.length) {
    clearHandoffAttachments()
    await addFiles(draft.files, draft.descriptions, { source: 'handoff' })
  }
  if (handoffNoticeTimer) {
    clearTimeout(handoffNoticeTimer)
    handoffNoticeTimer = null
  }
  handoffNotice.value = draft.notice
  await nextTick()
  const ta = textareaRef.value
  if (ta) {
    // preventScroll: browser default scroll fights the sheet's visualViewport pin (bruh/loom)
    if (document.activeElement !== ta) ta.focus({ preventScroll: true })
    const len = content.value.length
    ta.setSelectionRange(len, len)
    window.setTimeout(() => {
      scrollFieldIntoKeyboardView(ta, { behavior: scrollBehavior() })
    }, 320)
  }
  // After media attaches, keep chart + caption in view above the keyboard / Post bar
  if (draft.files.length) {
    await nextTick()
    if (composeMediaRef.value?.el) {
      scrollFieldIntoKeyboardView(composeMediaRef.value.el, { behavior: scrollBehavior() })
    }
  }
}

watch(
  () => handoffStore.hasPending,
  (ready) => {
    if (ready) void applyHandoff()
  },
)

watch(
  [content, spoilerText, visibility, showCW, showPoll, pollOptions, pollDuration, pollMultiple, pollHideTotals],
  () => {
    persistDraft()
  },
  { deep: true },
)

const dismissHandoffNotice = () => {
  handoffNotice.value = null
  if (handoffNoticeTimer) {
    clearTimeout(handoffNoticeTimer)
    handoffNoticeTimer = null
  }
}

onMounted(() => {
  restoreDraft()
  applyDraft()
  // Compact reply dock: don't auto-focus (avoids keyboard jump on open).
  // Full reply compose with prefill: caret after mentions.
  if (props.inReplyToId && props.initialText && !props.compact) {
    nextTick(() => {
      const ta = textareaRef.value
      if (!ta) return
      ta.focus({ preventScroll: true })
      const len = content.value.length
      ta.setSelectionRange(len, len)
      window.setTimeout(() => {
        scrollFieldIntoKeyboardView(ta, { behavior: scrollBehavior() })
      }, 320)
    })
  }
  void applyHandoff()
  // Peek FAB modality — run after draft/handoff so we don't fight restored text
  void nextTick(() => {
    const mode = props.initialModality
    if (!mode || props.inReplyToId || props.quoteUrl || props.compact) return
    if (mode === 'media') {
      if (!hasMedia.value && canAddMore.value && !showPoll.value) {
        // Brief delay so the sheet finish opening before the system picker covers it
        window.setTimeout(() => openFilePicker(), 280)
      }
      return
    }
    if (mode === 'voice') {
      if (voiceNote.supported.value && !hasMedia.value && !showPoll.value) {
        // Open straight into record — mic permission prompt is the modality
        window.setTimeout(() => {
          void toggleVoiceNote()
        }, 280)
      } else if (!voiceNote.supported.value) {
        toastStore.show({
          message: 'Voice notes need a browser that can record audio',
          duration: 3600,
        })
      }
    }
    textareaRef.value?.focus({ preventScroll: true })
  })
})

onUnmounted(() => {
  if (handoffNoticeTimer) clearTimeout(handoffNoticeTimer)
})

defineExpose({
  submit: handlePost,
  canPost,
  isPosting,
  submitLabel,
  openPostOptions,
  openFilePicker,
  /** Anything the user would lose by closing — own text, CW, attachments, poll, or schedule */
  isDirty: computed(
    () =>
      hasOwnContent.value ||
      hasExtraSegmentDraft.value ||
      hasMedia.value ||
      (showCW.value && !!spoilerText.value.trim()) ||
      (showPoll.value && filledPollOptions.value.length > 0) ||
      hasSchedule.value,
  ),
  /** Text or CW a draft can actually keep */
  hasDraftText: computed(
    () =>
      hasOwnContent.value ||
      hasExtraSegmentDraft.value ||
      (showCW.value && !!spoilerText.value.trim()),
  ),
  /** Edits a text-only draft would drop (named for the close dialog) */
  unsavedExtras: computed(() => {
    const out: string[] = []
    if (hasMedia.value) out.push('attachments')
    if (showPoll.value && filledPollOptions.value.length > 0) out.push('poll')
    if (hasSchedule.value) out.push('scheduled time')
    if (hasExtraSegmentDraft.value) out.push('extra thread parts')
    return out
  }),
  /**
   * "Save draft and close" — write the (text-only) draft now; attachments, poll and
   * schedule aren't restored. Returns an error message when it couldn't be stored.
   */
  saveDraft: (): string | null => {
    persistDraft()
    return flushDraft() ? null : draftSaveMessage(draftSaveError.value || 'storage')
  },
  /** Confirmed "Discard" — drop the saved draft too, or it comes back next open */
  discardDraft: () => clearDraft(),
})
</script>

<template>
  <div
    class="compose neo-card"
    :class="{
      'compose--dragging': isDragging,
      'compose--compact': compact,
      'compose--expanded': compactExpanded,
      'compose--header-submit': submitInHeader,
      'compose--threads': threadsLayout && !compact,
      'compose--modality-media': initialModality === 'media',
      'compose--modality-voice': initialModality === 'voice',
    }"
    @dragenter="instancesStore.isAuthenticated ? onDragEnter($event) : undefined"
    @dragleave="instancesStore.isAuthenticated ? onDragLeave($event) : undefined"
    @dragover="instancesStore.isAuthenticated ? onDragOver($event) : undefined"
    @drop="instancesStore.isAuthenticated ? onDrop($event) : undefined"
    @click="focusComposer"
  >
    <div
      v-if="isDragging"
      class="compose-drop"
      aria-hidden="true"
    >
      <span class="compose-drop__icon"><NeoIcon name="image" :size="36" :stroke="1.5" /></span>
      <span class="compose-drop__label">Drop photos to add</span>
    </div>

    <div
      v-if="!instancesStore.isAuthenticated && !compact"
      class="compose-guest-banner"
      role="status"
    >
      <p class="compose-guest-banner__text">Sign in to post, reply, and upload media.</p>
      <NuxtLink to="/login" class="compose-guest-banner__cta">Sign in</NuxtLink>
    </div>

    <div
      v-if="compact && !instancesStore.isAuthenticated"
      class="compose-guest-chip"
    >
      <NuxtLink to="/login" class="compose-guest-chip__link">Sign in to post</NuxtLink>
    </div>

    <!-- Threads pill: avatar · field with Send tucked inside -->
    <div v-else-if="compact" class="compose-pill" @click.stop>
      <img
        v-if="instancesStore.userAvatar"
        :src="instancesStore.userAvatar"
        alt=""
        class="compose-avatar neo-avatar"
      />
      <ComposeAutocompleteHost
        ref="fieldRef"
        v-model="content"
        send
        :placeholder="placeholder"
        :rows="1"
        enterkeyhint="send"
        :locked="inputLocked"
        :busy="isPosting || isUploading || props.disabled"
        :invalid="isOverLimit"
        :label="composeAriaLabel"
        :keyshortcuts="compact ? 'Enter' : submitKeyshortcuts"
        v-bind="hostBindings"
        v-on="hostHandlers"
      >
        <button
          type="button"
          class="compose-send"
          :class="{ 'compose-send--ready': canPost, 'compose-send--alt-warn': missingAltCount > 0 }"
          :disabled="!canPost"
          :aria-label="submitAriaLabel"
          :title="compact ? (inReplyToId ? 'Send reply · Enter' : 'Post · Enter') : submitShortcutTitle"
          @click.stop="handlePost"
        >
          <span
            v-if="missingAltCount > 0"
            class="compose-send__badge"
            aria-hidden="true"
          >{{ missingAltCount }}</span>
          <FunLoader
            v-if="isPosting || isUploading"
            variant="seed"
            :size="26"
            :label="isUploading ? 'Uploading' : 'Sending'"
          />
          <NeoIcon v-else name="send" :size="17" :stroke="2" filled />
        </button>
      </ComposeAutocompleteHost>
    </div>

    <template v-else-if="threadsLayout">
      <div class="compose-thread" @click.stop>
        <div class="compose-thread__rail" aria-hidden="true">
          <img
            v-if="instancesStore.userAvatar"
            :src="instancesStore.userAvatar"
            alt=""
            class="compose-avatar neo-avatar"
          />
          <div
            v-else
            class="compose-avatar compose-avatar--placeholder neo-avatar"
          />
          <div
            v-if="canAddSegment || extraSegments.length || replyContext || (quoteUrl && quoteContext)"
            class="compose-thread__line"
          />
        </div>

        <div class="compose-thread__main">
          <div class="compose-thread__author">
            <button
              v-if="instancesStore.authenticatedInstances.length > 1"
              type="button"
              class="compose-title compose-title--btn"
              :class="{ 'compose-title--locked': !!accountSwitchLockReason }"
              :title="accountSwitchLockReason || 'Switch account'"
              :aria-label="accountSwitchLockReason || 'Switch posting account'"
              @click="openPostingAccountPicker"
            >
              <span>{{ postingAs || instancesStore.userDisplayName || 'You' }}</span>
              <NeoIcon name="chevron-down" :size="14" :stroke="2" />
            </button>
            <span v-else class="compose-title">
              {{ postingAs || instancesStore.userDisplayName || title }}
            </span>
            <ComposeGroupPicker
              v-if="showGroupPicker"
              v-model="selectedGroupTag"
              inline
            />
          </div>

          <ComposeAutocompleteHost
            ref="fieldRef"
            v-model="content"
            :placeholder="placeholder"
            :rows="3"
            enterkeyhint="enter"
            :locked="inputLocked"
            :busy="isPosting || isUploading || props.disabled"
            :invalid="isOverLimit"
            :label="composeAriaLabel"
            :keyshortcuts="submitKeyshortcuts"
            v-bind="hostBindings"
            v-on="hostHandlers"
          />

          <div class="compose-thread__tools">
            <input
              ref="fileInputRef"
              type="file"
              class="compose-file"
              tabindex="-1"
              aria-hidden="true"
              :accept="COMPOSE_MEDIA_ACCEPT"
              multiple
              @change="onFilePicked"
            />
            <button
              type="button"
              class="compose-tool"
              :class="{ 'compose-tool--emphasis': initialModality === 'media' }"
              aria-label="Add photo or video"
              title="Add photo or video"
              :disabled="!canAddMore || isPosting || showPoll"
              @click="openFilePicker"
            >
              <NeoIcon :name="initialModality === 'media' ? 'camera' : 'image'" :size="18" :stroke="1.75" />
            </button>
            <button
              v-if="voiceNote.supported"
              type="button"
              class="compose-tool"
              :class="{
                'compose-tool--emphasis': initialModality === 'voice',
                'compose-tool--active': voiceBusy,
                'compose-tool--recording': voiceBusy,
              }"
              :aria-label="voiceBusy ? `Stop recording ${voiceElapsedLabel}` : 'Record voice note'"
              :title="voiceBusy ? `Stop · ${voiceElapsedLabel}` : 'Record voice note'"
              :aria-pressed="voiceBusy"
              :disabled="isPosting || showPoll || (!canAddMore && !voiceBusy)"
              @click="toggleVoiceNote"
            >
              <NeoIcon name="mic" :size="18" :stroke="1.75" />
            </button>
            <div ref="emojiRootRef" class="compose-emoji">
              <button
                type="button"
                class="compose-tool"
                :class="{ 'compose-tool--active': emojiPickerOpen }"
                aria-label="Add emoji"
                title="Add emoji"
                :aria-expanded="emojiPickerOpen"
                :disabled="isPosting"
                @click="emojiPickerOpen = !emojiPickerOpen"
              >
                <span aria-hidden="true">☺</span>
              </button>
              <div
                v-if="emojiPickerOpen"
                class="compose-emoji__panel"
                role="listbox"
                aria-label="Emoji"
                @keydown="onEmojiPanelKeydown"
              >
                <button
                  v-for="(emoji, emojiIdx) in COMMON_EMOJI"
                  :key="emoji"
                  type="button"
                  class="compose-emoji__item"
                  role="option"
                  :aria-selected="emojiIdx === emojiFocusIndex"
                  :tabindex="emojiIdx === emojiFocusIndex ? 0 : -1"
                  :aria-label="emoji"
                  @click="insertEmoji(emoji)"
                >
                  {{ emoji }}
                </button>
              </div>
            </div>
            <button
              v-if="instancesStore.canCreatePolls || showPoll"
              type="button"
              class="compose-tool"
              :class="{ 'compose-tool--active': showPoll }"
              :aria-label="showPoll ? 'Remove poll' : 'Add poll'"
              :title="hasMedia && !showPoll ? 'Polls can’t include media' : showPoll ? 'Remove poll' : 'Add poll'"
              :aria-pressed="showPoll"
              :disabled="isPosting || (hasMedia && !showPoll)"
              @click="togglePoll"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
                <path d="M4 6h10M4 12h16M4 18h7" />
              </svg>
            </button>
            <span
              class="compose-counter compose-counter--inline compose-counter--ring"
              :class="{
                'compose-counter--warning': isNearLimit,
                'compose-counter--error': isOverLimit,
                'compose-counter--quiet': !isNearLimit && !isOverLimit,
              }"
              :title="`${characterCount} / ${effectiveMaxLength} characters`"
              aria-hidden="true"
            >
              <svg class="compose-char-ring" width="20" height="20" viewBox="0 0 20 20">
                <circle class="compose-char-ring__track" cx="10" cy="10" r="8" />
                <circle
                  class="compose-char-ring__fill"
                  cx="10"
                  cy="10"
                  r="8"
                  :stroke-dasharray="CHAR_RING_CIRCUMFERENCE"
                  :stroke-dashoffset="charRingOffset"
                />
              </svg>
              <span v-if="charsRemaining <= 20" class="compose-char-ring__num">{{ charsRemaining }}</span>
            </span>
          </div>

          <ComposePollEditor
            v-if="showPoll"
            ref="pollEditorRef"
            v-model:options="pollOptions"
            v-model:duration="pollDuration"
            v-model:multiple="pollMultiple"
            v-model:hide-totals="pollHideTotals"
            :disabled="isPosting"
            :min-options="POLL_MIN_OPTIONS"
            :max-options="POLL_MAX_OPTIONS_LIVE"
            :max-characters-per-option="pollLimits.maxCharactersPerOption"
            :durations="POLL_DURATIONS"
            :can-hide-totals="canHidePollTotals"
            :error="pollError"
            :hint="pollHint"
          />

          <TransitionGroup name="compose-segment" tag="div" class="compose-thread__segments">
            <div
              v-for="(seg, segIdx) in extraSegments"
              :key="seg.id"
              class="compose-thread__segment"
            >
              <div class="compose-thread__segment-head">
                <img
                  v-if="instancesStore.userAvatar"
                  :src="instancesStore.userAvatar"
                  alt=""
                  class="compose-avatar compose-avatar--sm neo-avatar"
                />
                <span class="compose-thread__segment-label">
                  Part {{ segIdx + 2 }} · {{ maxLength - seg.text.length }}
                </span>
                <button
                  type="button"
                  class="compose-thread__remove"
                  :disabled="isPosting"
                  :aria-label="`Remove thread part ${segIdx + 2}`"
                  @click="removeThreadSegment(seg.id)"
                >
                  Remove
                </button>
              </div>
              <div class="compose-input-wrap compose-input-wrap--segment">
                <textarea
                  v-model="seg.text"
                  class="compose-input neo-input"
                  placeholder="Say more…"
                  :rows="2"
                  :readonly="inputLocked"
                  :aria-label="`Thread part ${segIdx + 2}`"
                  @keydown="onKeydown"
                />
              </div>
            </div>
          </TransitionGroup>

          <button
            v-if="canAddSegment"
            type="button"
            class="compose-thread__add"
            :disabled="isPosting"
            @click="addThreadSegment"
          >
            <img
              v-if="instancesStore.userAvatar"
              :src="instancesStore.userAvatar"
              alt=""
              class="compose-avatar compose-avatar--sm neo-avatar"
            />
            <span>Add to thread</span>
          </button>
        </div>
      </div>
    </template>

    <template v-else>
      <div v-if="!inReplyToId && !quoteUrl" class="compose-header" @click.stop>
        <img
          v-if="instancesStore.userAvatar"
          :src="instancesStore.userAvatar"
          alt=""
          class="compose-avatar neo-avatar"
        />
        <div class="compose-heading">
          <div class="compose-title-row">
            <button
              v-if="instancesStore.authenticatedInstances.length > 1"
              type="button"
              class="compose-title compose-title--btn"
              :class="{ 'compose-title--locked': !!accountSwitchLockReason }"
              :title="accountSwitchLockReason || 'Switch account'"
              :aria-label="accountSwitchLockReason || 'Switch posting account'"
              @click="cyclePostingAccount"
            >
              {{ instancesStore.userDisplayName || postingAs || 'You' }}
            </button>
            <span v-else class="compose-title">
              {{ instancesStore.userDisplayName || postingAs || title }}
            </span>
            <ComposeGroupPicker
              v-if="showGroupPicker"
              v-model="selectedGroupTag"
              inline
            />
          </div>
        </div>
      </div>

      <ComposeAutocompleteHost
        ref="fieldRef"
        v-model="content"
        :placeholder="placeholder"
        :rows="3"
        enterkeyhint="enter"
        :locked="inputLocked"
        :busy="isPosting || isUploading || props.disabled"
        :invalid="isOverLimit"
        :label="composeAriaLabel"
        :keyshortcuts="submitKeyshortcuts"
        v-bind="hostBindings"
        v-on="hostHandlers"
        @click.stop
      />
    </template>

    <div v-if="showCW" class="compose-cw" @click.stop>
      <input
        ref="cwInputRef"
        v-model="spoilerText"
        type="text"
        class="compose-cw-input neo-input"
        placeholder="Content warning"
        aria-label="Content warning"
        :readonly="isPosting"
      />
    </div>

    <ComposePollEditor
      v-if="showPoll && !threadsLayout"
      ref="pollEditorRef"
      v-model:options="pollOptions"
      v-model:duration="pollDuration"
      v-model:multiple="pollMultiple"
      v-model:hide-totals="pollHideTotals"
      :disabled="isPosting"
      :min-options="POLL_MIN_OPTIONS"
      :max-options="POLL_MAX_OPTIONS_LIVE"
      :max-characters-per-option="pollLimits.maxCharactersPerOption"
      :durations="POLL_DURATIONS"
      :can-hide-totals="canHidePollTotals"
      :error="pollError"
      :hint="pollHint"
    />

    <aside v-if="peerTubeHint" class="compose-peertube" @click.stop>
      <p class="compose-peertube__text">{{ peerTubeHint }}</p>
      <div class="compose-peertube__actions">
        <a
          class="compose-peertube__link"
          href="https://joinpeertube.org/"
          target="_blank"
          rel="noopener noreferrer"
        >Find a PeerTube host</a>
        <button
          type="button"
          class="compose-peertube__dismiss"
          aria-label="Dismiss PeerTube tip"
          @click="dismissPeerTubeHint"
        >
          Dismiss
        </button>
      </div>
    </aside>

    <!-- Media previews -->
    <ComposeVoiceBanner
      v-if="voiceBusy"
      :elapsed-label="voiceElapsedLabel"
      @stop="toggleVoiceNote"
      @cancel="voiceNote.cancel()"
    />

    <div v-if="editAttachments.length" class="compose-edit-media">
      <p class="compose-edit-media__label">Descriptions on this post</p>
      <label v-for="media in editAttachments" :key="media.id" class="compose-edit-media__row">
        <img v-if="media.previewUrl" :src="media.previewUrl" alt="" class="compose-edit-media__thumb" />
        <input
          v-model="media.description"
          type="text"
          class="compose-edit-media__input"
          maxlength="1500"
          :aria-label="media.description ? 'Image description' : 'Add an image description'"
          placeholder="Describe this image"
        />
      </label>
    </div>

    <ComposeMediaStrip
      v-if="attachments.length"
      ref="composeMediaRef"
      :attachments="attachments"
      :media-storage-host="mediaStorageHost"
      :media-optimize-summary="mediaOptimizeSummary"
      :alt-max="altMax"
      :is-posting="isPosting"
      @cancel="cancelUpload"
      @retry="retryUpload"
      @remove="removeAttachment"
      @describe="setDescription"
    />

    <article v-if="quoteUrl && quoteContext" class="compose-quote" @click.stop>
      <img
        v-if="quoteContext.avatar"
        :src="quoteContext.avatar"
        alt=""
        class="compose-quote__avatar"
      />
      <div class="compose-quote__body">
        <p class="compose-quote__meta">
          <strong>{{ quoteContext.name }}</strong>
          <span>@{{ quoteContext.handle }}</span>
        </p>
        <p class="compose-quote__text">{{ quoteContext.text }}</p>
      </div>
    </article>

    <article
      v-else-if="threadsLayout && replyContext"
      class="compose-quote compose-quote--reply"
      @click.stop
    >
      <img
        v-if="replyContext.avatar"
        :src="replyContext.avatar"
        alt=""
        class="compose-quote__avatar"
      />
      <div class="compose-quote__body">
        <p class="compose-quote__meta">
          <strong>{{ replyContext.name }}</strong>
          <span>@{{ replyContext.handle }}</span>
        </p>
        <p
          class="compose-quote__text"
          :class="{ 'compose-quote__text--collapsed': !contextExpanded && replyContext.text.length > 160 }"
        >
          {{ replyContext.text }}
        </p>
        <button
          v-if="replyContext.text.length > 160"
          type="button"
          class="compose-quote__toggle"
          :aria-expanded="contextExpanded"
          @click="contextExpanded = !contextExpanded"
        >
          {{ contextExpanded ? 'Show less' : 'Show more' }}
        </button>
      </div>
    </article>

    <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ postAnnounce || uploadAnnounce }}</p>

    <div v-if="accountSwitchNotice" class="compose-handoff" role="status" @click.stop>
      <span>{{ accountSwitchNotice }}</span>
      <button type="button" class="compose-handoff__dismiss" @click="dismissAccountSwitchNotice">Dismiss</button>
    </div>

    <div v-if="draftWarning" class="compose-error" role="status" @click.stop>{{ draftWarning }}</div>

    <div v-if="draftConflict" class="compose-handoff" role="alert" @click.stop>
      <span>This draft was changed in another tab.</span>
      <button type="button" class="compose-handoff__dismiss" @click="resolveConflictChoice('theirs')">
        Use other version
      </button>
      <button type="button" class="compose-handoff__dismiss" @click="resolveConflictChoice('mine')">
        Keep mine
      </button>
    </div>

    <div v-if="handoffNotice" class="compose-handoff" role="status">
      <span>{{ handoffNotice }}</span>
      <button type="button" class="compose-handoff__dismiss" @click="dismissHandoffNotice">Dismiss</button>
    </div>

    <div
      v-if="error"
      class="compose-error"
      role="alert"
      @click.stop
    >{{ error }}</div>

    <ComposeToolsBar
      v-if="(!compact || compactExpanded) && !threadsLayout"
      ref="toolsBarRef"
      v-model:visibility="visibility"
      v-model:scheduled-local="scheduledLocal"
      v-model:post-language="postLanguage"
      :compact="compact"
      :submit-in-header="submitInHeader"
      :is-posting="isPosting"
      :can-add-more="canAddMore"
      :show-poll="showPoll"
      :show-cw="showCW"
      :has-media="hasMedia"
      :voice-supported="!!voiceNote.supported"
      :voice-busy="voiceBusy"
      :voice-elapsed-label="voiceElapsedLabel"
      :is-locked-direct="isLockedDirect"
      :is-direct-compose="isDirectCompose"
      :schedule-min-local="scheduleMinLocal"
      :has-schedule="hasSchedule"
      :schedule-zone="scheduleZone"
      :schedule-problem="scheduleProblem"
      :language-options="languageOptions"
      :attachment-count="attachments.length"
      :max-attachments="maxAttachments"
      :missing-alt-count="missingAltCount"
      :counter-announce="counterAnnounce"
      :character-count="characterCount"
      :effective-max-length="effectiveMaxLength"
      :is-near-limit="isNearLimit"
      :is-over-limit="isOverLimit"
      :can-post="canPost"
      :submit-label="submitLabel"
      :submit-aria-label="submitAriaLabel"
      :submit-shortcut-title="submitShortcutTitle"
      :submit-keyshortcuts="submitKeyshortcuts"
      @pick-files="onFilePicked"
      @open-file-picker="openFilePicker"
      @toggle-voice="toggleVoiceNote"
      @toggle-cw="toggleCW"
      @toggle-poll="togglePoll"
      @clear-schedule="clearSchedule"
      @submit="handlePost"
    />

    <ComposePostOptionsSheet
      v-model:visibility="visibility"
      v-model:spoiler-text="spoilerText"
      v-model:mark-sensitive="markSensitive"
      v-model:scheduled-local="scheduledLocal"
      v-model:post-language="postLanguage"
      :open="postOptionsOpen"
      :is-posting="isPosting"
      :is-locked-direct="isLockedDirect"
      :is-direct-compose="isDirectCompose"
      :show-cw="showCW"
      :has-media="hasMedia"
      :has-schedule="hasSchedule"
      :schedule-min-local="scheduleMinLocal"
      :schedule-zone="scheduleZone"
      :schedule-problem="scheduleProblem"
      :extra-segment-count="extraSegments.length"
      :language-options="languageOptions"
      @close="closePostOptions"
      @toggle-cw="toggleCW"
      @clear-schedule="clearSchedule"
    />
  </div>
</template>

<style lang="scss" scoped>
@use '~/assets/css/compose' as compose;

.compose-guest-chip {
  display: flex;
  justify-content: center;
  padding: 0.35rem 0.5rem;

  &__link {
    display: inline-flex;
    align-items: center;
    padding: 0.45rem 0.85rem;
    border-radius: 999px;
    border: 1px solid var(--neo-border-color);
    background: var(--neo-bg-card, var(--neo-bg-secondary));
    color: var(--neo-accent);
    font-size: 0.8125rem;
    font-weight: 650;
    text-decoration: none;
  }
}

.compose-guest-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--neo-radius-md, 8px);
  background: color-mix(in srgb, var(--neo-accent) 10%, var(--neo-bg-secondary));
  border: 1px solid color-mix(in srgb, var(--neo-accent) 28%, var(--neo-border-color));

  &__text {
    margin: 0;
    flex: 1 1 12rem;
    font-size: 0.875rem;
    color: var(--neo-text-secondary);
  }

  &__cta {
    font-size: 0.8125rem;
    font-weight: 700;
    color: var(--neo-accent);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
}

.compose {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  max-width: 100%;
  /* Don't clip textarea glyphs against rounded card corners */
  overflow: visible;
  box-sizing: border-box;
  cursor: text;

  &:focus-within {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--neo-accent) 55%, transparent);
  }

  &--dragging {
    overflow: hidden;
    border-color: var(--neo-accent);
    background: color-mix(in srgb, var(--neo-accent) 6%, var(--neo-bg-card));
  }

  // Peek FAB opened photo/video — nudge attention to the media tool
  &--modality-media {
    .compose-thread__tools .compose-tool--emphasis {
      color: var(--neo-accent);
      background: var(--neo-accent-soft);
    }
  }

  &--compact {
    gap: 0;
    padding: 0;
    background: transparent;
    border: none;
    box-shadow: none;
    border-radius: 0;
    /* Avoid clipping multiline text against rounded corners */
    overflow: visible;

    .compose-pill {
      display: flex;
      align-items: flex-start;
      gap: 0.55rem;
      padding: 0.4rem 0.45rem 0.4rem 0.5rem;
      border: 1px solid var(--neo-border-color);
      border-radius: 12px;
      background: var(--neo-bg-card, var(--neo-bg-secondary));
      transition:
        border-radius 0.18s ease,
        border-color 0.18s ease,
        background-color 0.18s ease,
        padding 0.18s ease;
    }

    .compose-avatar {
      width: 32px;
      height: 32px;
      margin-top: 0.1rem;
    }


    .compose-send {
      position: absolute;
      right: 0.1rem;
      bottom: 0.15rem;
      width: 2.15rem;
      height: 2.15rem;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 50%;
      background: color-mix(in srgb, var(--neo-accent) 32%, var(--neo-bg-tertiary));
      color: var(--neo-text-on-accent, #fff);
      cursor: pointer;
      transition:
        background 0.14s ease,
        transform 0.12s ease,
        opacity 0.12s ease;

      &__badge {
        position: absolute;
        top: -0.2rem;
        right: -0.2rem;
        min-width: 1rem;
        height: 1rem;
        padding: 0 0.2rem;
        border-radius: 999px;
        background: var(--neo-danger);
        font-size: 0.5625rem;
        font-weight: 700;
        line-height: 1rem;
      }

      &--alt-warn:not(:disabled) {
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--neo-danger) 50%, transparent);
      }

      &--ready {
        background: var(--neo-accent);

        @media (hover: hover) {
          &:hover:not(:disabled) {
            filter: brightness(1.06);
          }
        }

        &:active:not(:disabled) {
          transform: scale(0.94);
        }
      }

      &:disabled {
        cursor: not-allowed;
        opacity: 0.5;
      }
    }

  }

  /* Expanded: one shell so the rule is a seam, not a floating stroke */
  &--compact.compose--expanded {
    gap: 0;
    padding: 0.5rem 0.6rem 0.4rem;
    border: 1px solid var(--neo-border-color);
    border-radius: 12px;
    background: var(--neo-bg-card, var(--neo-bg-secondary));
    box-shadow: none;
    overflow: visible;

    .compose-pill {
      border: none;
      border-radius: 0;
      background: transparent;
      padding: 0.05rem 0 0.5rem;
    }

    .compose-cw {
      margin: 0 0 0.45rem;
    }

    .compose-cw-input {
      border-radius: 10px;
    }

    .compose-media {
      margin: 0 0 0.45rem;
    }

    .compose-error,
    .compose-handoff {
      margin: 0 0 0.45rem;
    }

    .compose-footer {
      margin-top: 0;
      padding: 0.4rem 0 0.05rem;
      border-top: 1px solid color-mix(in srgb, var(--neo-border-color) 85%, transparent);
    }
  }

  &--compact:not(.compose--expanded) {
    .compose-footer {
      display: none;
    }
  }
}

.compose-drop {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  background: color-mix(in srgb, var(--neo-bg-card) 88%, var(--neo-accent));
  border: 2px dashed var(--neo-accent);
  border-radius: inherit;
  pointer-events: none;

  &__icon {
    font-size: 1.75rem;
  }

  &__label {
    font-family: var(--neo-font-family-ui);
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--neo-accent);
  }
}

.compose-header {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  cursor: default;
  flex-shrink: 0;
}

.compose-heading {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  flex: 1;
}

.compose-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem 0.55rem;
  min-width: 0;
}

.compose-avatar {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
}

.compose-title {
  font-family: var(--neo-font-family-ui);
  font-size: 0.9375rem;
  font-weight: 650;
  color: var(--neo-text-primary);
  letter-spacing: -0.01em;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &--btn {
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    font: inherit;
    font-size: inherit;
    font-weight: inherit;
    color: inherit;
    letter-spacing: inherit;
    text-align: left;

    @media (hover: hover) {
      &:hover {
        color: var(--neo-accent);
      }
    }
  }
}

.compose-cw-input {
  background-color: var(--neo-bg-tertiary);
  border-color: var(--neo-warning);
}

@include compose.compose-input-wrap;
@include compose.compose-input;

.compose-peertube {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0 0.15rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid color-mix(in srgb, var(--neo-border-color) 70%, var(--neo-accent));
  border-radius: var(--neo-radius-md, 10px);
  background: color-mix(in srgb, var(--neo-bg-secondary) 88%, var(--neo-accent) 12%);
}

.compose-peertube__text {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.4;
  color: var(--neo-text-primary);
}

.compose-peertube__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.compose-peertube__link {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--neo-accent);
  text-decoration: none;

  @media (hover: hover) {
    &:hover {
      text-decoration: underline;
    }
  }
}

.compose-peertube__dismiss {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-size: 0.75rem;
  color: var(--neo-text-muted);
  cursor: pointer;

  @media (hover: hover) {
    &:hover {
      color: var(--neo-text-primary);
    }
  }
}

.compose-error {
  padding: 0.65rem 0.75rem;
  background-color: var(--neo-danger-soft);
  border: 1px solid color-mix(in srgb, var(--neo-danger) 35%, transparent);
  border-radius: var(--neo-radius-md);
  color: var(--neo-danger);
  font-size: 0.8125rem;
  cursor: default;
}

.compose-quote {
  display: flex;
  gap: 0.65rem;
  margin: 0 0 0.25rem;
  padding: 0.65rem 0.75rem;
  border-radius: var(--neo-radius-md, 12px);
  background: var(--neo-bg-tertiary);
  border: 1px solid var(--neo-border-color);
}

.compose-quote__avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.compose-quote__body {
  min-width: 0;
  flex: 1;
}

.compose-quote__meta {
  margin: 0 0 0.2rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  font-size: 0.8125rem;
  color: var(--neo-text-muted);

  strong {
    color: var(--neo-text-primary);
    font-weight: 600;
  }

  // Long remote handles wrap at 320px instead of widening the composer
  strong,
  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
}

.compose-quote__text {
  overflow-wrap: anywhere;
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.35;
  color: var(--neo-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;

  &--collapsed {
    -webkit-line-clamp: 4;
  }
}

.compose-quote__toggle {
  margin-top: 0.25rem;
  padding: 0;
  border: none;
  background: none;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--neo-link);
  cursor: pointer;
}

.compose-handoff {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 0.75rem;
  background: var(--neo-accent-soft);
  border: 1px solid color-mix(in srgb, var(--neo-accent) 35%, transparent);
  border-radius: var(--neo-radius-md);
  color: var(--neo-accent);
  font-size: 0.8125rem;
}

.compose-handoff__dismiss {
  flex-shrink: 0;
  min-height: 24px;
  padding: 0.125rem 0.5rem;
  border: 1px solid color-mix(in srgb, var(--neo-accent) 40%, transparent);
  border-radius: var(--neo-radius-sm);
  background: transparent;
  color: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

@include compose.compose-file;
@include compose.compose-tool;
@include compose.compose-counter;

.compose--threads {
  gap: 0.65rem;

  &:focus-within {
    box-shadow: none;
  }
}

.compose-thread {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 0.65rem;
  align-items: start;
}

.compose-thread__rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 100%;
}

.compose-thread__line {
  flex: 1;
  width: 2px;
  min-height: 1.5rem;
  margin-top: 0.35rem;
  border-radius: 1px;
  background: var(--neo-border-color);
  transform-origin: top center;
  animation: compose-thread-line-grow var(--neo-dur-sheet-enter, 300ms) var(--neo-ease-out) both;
}

@keyframes compose-thread-line-grow {
  from {
    transform: scaleY(0);
    opacity: 0.35;
  }
  to {
    transform: scaleY(1);
    opacity: 1;
  }
}

.compose-thread__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.compose-thread__author {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.compose-avatar--placeholder {
  background: var(--neo-bg-tertiary);
}

.compose-avatar--sm {
  width: 24px;
  height: 24px;
}

.compose-title--btn {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
}

.compose-title--locked {
  opacity: 0.72;
}

.compose-thread__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.15rem;
  margin-top: 0.1rem;
}

.compose-counter--inline {
  margin-left: auto;
  font-size: 0.75rem;
}

.compose-counter--ring {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.compose-char-ring {
  transform: rotate(-90deg);
  display: block;

  &__track {
    fill: none;
    stroke: var(--neo-border-color);
    stroke-width: 2;
  }

  &__fill {
    fill: none;
    stroke: var(--neo-accent);
    stroke-width: 2;
    stroke-linecap: round;
    transition: stroke-dashoffset 0.12s ease, stroke 0.15s ease;
  }
}

.compose-counter--warning .compose-char-ring__fill {
  stroke: var(--neo-warning);
}

.compose-counter--error .compose-char-ring__fill {
  stroke: var(--neo-danger);
}

.compose-char-ring__num {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
}

.compose-emoji {
  position: relative;
}

.compose-emoji__panel {
  position: absolute;
  left: 0;
  bottom: calc(100% + 6px);
  z-index: 5;
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 0.15rem;
  padding: 0.4rem;
  border-radius: 12px;
  border: 1px solid var(--neo-border-color);
  background: var(--neo-bg-card);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--neo-text-primary) 14%, transparent);
}

.compose-emoji__item {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-size: 1.1rem;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: var(--neo-bg-hover);
  }
}

.compose-thread__segments {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.compose-thread__segment {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.45rem 0.55rem;
  border-radius: 12px;
  border: 1px solid var(--neo-border-color);
  background: var(--neo-bg-secondary);
}

.compose-segment-enter-active {
  transition:
    opacity var(--neo-dur-normal, 240ms) var(--neo-ease-out),
    transform var(--neo-dur-normal, 240ms) var(--neo-ease-spring);
  overflow: hidden;
}

.compose-segment-leave-active {
  transition:
    opacity var(--neo-dur-quick, 160ms) var(--neo-ease-in),
    transform var(--neo-dur-quick, 160ms) var(--neo-ease-in);
  overflow: hidden;
}

.compose-segment-enter-from,
.compose-segment-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.compose-segment-move {
  transition: transform var(--neo-dur-normal, 240ms) var(--neo-ease-out);
}

@media (prefers-reduced-motion: reduce) {
  .compose-thread__line {
    animation: none;
  }

  .compose-segment-enter-active,
  .compose-segment-leave-active,
  .compose-segment-move {
    transition: none;
  }
}

.compose-thread__segment-head {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.compose-thread__segment-label {
  flex: 1;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--neo-text-muted);
}

.compose-input-wrap--segment .compose-input {
  min-height: 3rem;
}

.compose-thread__remove {
  margin-left: auto;
  padding: 0.15rem 0;
  border: none;
  background: none;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--neo-text-muted);
  cursor: pointer;

  @media (hover: hover) {
    &:hover {
      color: var(--neo-danger, #e5484d);
    }
  }
}

.compose-thread__add {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.15rem;
  padding: 0.25rem 0;
  border: none;
  background: transparent;
  color: var(--neo-text-muted);
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  text-align: left;

  &:hover,
  &:focus-visible {
    color: var(--neo-text-primary);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.compose-edit-media {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 0.35rem 0 0.6rem;

  &__label {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 650;
    color: var(--neo-text-muted);
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  &__thumb {
    width: 2.5rem;
    height: 2.5rem;
    object-fit: cover;
    border-radius: 4px;
    flex-shrink: 0;
  }

  &__input {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--neo-border-color);
    background: var(--neo-bg-primary);
    color: var(--neo-text-primary);
    border-radius: 6px;
    padding: 0.4rem 0.55rem;
    font: inherit;
    font-size: 0.875rem;
  }
}

</style>
