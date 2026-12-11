/**
 * Shared compose media attachments — drag/drop, paste, upload, previews, alt text.
 */

import { computed, markRaw, nextTick, onUnmounted, ref, watch } from 'vue'
import { useStatusStore } from '~/stores/status'
import { useInstancesStore } from '~/stores/instances'
import { useSettingsStore } from '~/stores/settings'
import {
  COMPOSE_IMAGE_ACCEPT,
  uploadTimeoutForBytes,
} from '~/utils/composeConstants'
import {
  formatByteSize,
  normalizeMediaUploadQuality,
  prepareComposeImage,
} from '~/utils/prepareComposeImage'
import { PEERTUBE_JOIN_URL } from '~/utils/peertube'
import {
  isUploadCancelled,
  isUploadTimeout,
  type UploadPhase,
} from '~/utils/mediaUpload'

export type ComposeAttachmentSource = 'user' | 'handoff'

export interface ComposeAttachment {
  localId: string
  file: File
  previewUrl: string
  remoteId: string | null
  /** Account that uploaded it — media ids only exist on that account's server */
  ownerId: string | null
  /** uploading → processing (server-side) → ready | error */
  phase: UploadPhase
  /** Real bytes-sent fraction 0..1; null when the browser can't tell (never faked) */
  progress: number | null
  /** True while uploading or processing (kept for existing callers) */
  uploading: boolean
  error: string | null
  /** Accessibility description sent to Mastodon as media description */
  description: string
  /** Optional focal point (−1..1) sent to Mastodon as `focus=x,y` */
  focus?: { x: number; y: number } | null
  source: ComposeAttachmentSource
  /** Client-side shrink before upload (null for video / skipped) */
  optimizeHint: string | null
}

type RejectedFile = { name: string; reason: string }

function uid() {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function useComposeMedia() {
  const statusStore = useStatusStore()
  const instancesStore = useInstancesStore()
  const settingsStore = useSettingsStore()
  const attachments = ref<ComposeAttachment[]>([])
  const isDragging = ref(false)
  const uploadAnnounce = ref('')
  /** Shown when a video exceeds the instance upload cap — paste a PeerTube link instead */
  const peerTubeHint = ref<string | null>(null)
  /** Shown when attachments were dropped because the active account changed */
  const accountSwitchNotice = ref<string | null>(null)
  /** Account attachments are uploaded as (and later described / posted with) */
  const currentOwnerId = () => instancesStore.activeAccount?.id ?? null
  let dragDepth = 0
  const altTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const uploadControllers = new Map<string, AbortController>()
  /** Uploads the user cancelled (vs removed / unmounted / timed out) */
  const userCancelled = new Set<string>()
  /** Set on unmount — addFiles awaits downscaling and must not start uploads after */
  let disposed = false

  const dismissPeerTubeHint = () => {
    peerTubeHint.value = null
  }

  const dismissAccountSwitchNotice = () => {
    accountSwitchNotice.value = null
  }

  const maxAttachments = computed(
    () => instancesStore.composeMediaLimits.maxAttachments,
  )
  const maxFileBytes = computed(() => instancesStore.composeMediaLimits.maxFileBytes)
  const altMax = computed(() => instancesStore.composeMediaLimits.altMax)

  /** Host that will store attachments (active account’s instance) */
  const mediaStorageHost = computed(() => {
    const raw = instancesStore.activeAccount?.url || ''
    if (!raw) return ''
    try {
      return new URL(raw).hostname
    } catch {
      return raw.replace(/^https?:\/\//, '').replace(/\/$/, '')
    }
  })

  const mediaOptimizeSummary = computed(() => {
    const optimized = attachments.value.filter((a) => a.optimizeHint)
    if (!optimized.length) return null
    if (optimized.length === 1) return optimized[0]!.optimizeHint
    return `${optimized.length} photos resized on this device`
  })

  const isUploading = computed(() => attachments.value.some((a) => a.uploading))
  const hasMedia = computed(() => attachments.value.length > 0)
  /** Only finished media owned by the posting account — never another account's ids */
  const isPostable = (a: ComposeAttachment) =>
    !!a.remoteId && a.phase === 'ready' && !a.uploading && !a.error && a.ownerId === currentOwnerId()
  const mediaIds = computed(() =>
    attachments.value.filter(isPostable).map((a) => a.remoteId as string),
  )
  const allReady = computed(
    () => attachments.value.length === 0 || attachments.value.every(isPostable),
  )
  const canAddMore = computed(() => attachments.value.length < maxAttachments.value)

  const announce = (message: string) => {
    uploadAnnounce.value = ''
    nextTick(() => {
      uploadAnnounce.value = message
    })
  }

  const abortUpload = (localId: string) => {
    uploadControllers.get(localId)?.abort()
    uploadControllers.delete(localId)
  }

  /** User pressed Cancel on a running upload — keeps the tile so it can be retried. */
  const cancelUpload = (localId: string) => {
    const draft = attachments.value.find((a) => a.localId === localId)
    if (!draft || !draft.uploading) return
    userCancelled.add(localId)
    // Keep the controller registered so uploadOne's catch still owns the tile
    uploadControllers.get(localId)?.abort()
  }

  const revokeAll = () => {
    for (const a of attachments.value) {
      if (a.previewUrl.startsWith('blob:')) URL.revokeObjectURL(a.previewUrl)
    }
  }

  const removeAttachment = (localId: string) => {
    userCancelled.delete(localId)
    abortUpload(localId)
    const timer = altTimers.get(localId)
    if (timer) {
      clearTimeout(timer)
      altTimers.delete(localId)
    }
    const idx = attachments.value.findIndex((a) => a.localId === localId)
    if (idx === -1) return
    const [gone] = attachments.value.splice(idx, 1)
    if (gone?.previewUrl.startsWith('blob:')) URL.revokeObjectURL(gone.previewUrl)
  }

  const clearAttachments = () => {
    for (const a of attachments.value) abortUpload(a.localId)
    uploadControllers.clear()
    userCancelled.clear()
    for (const t of altTimers.values()) clearTimeout(t)
    altTimers.clear()
    revokeAll()
    attachments.value = []
    peerTubeHint.value = null
  }

  const clearHandoffAttachments = () => {
    for (const a of attachments.value.filter((x) => x.source === 'handoff')) {
      removeAttachment(a.localId)
    }
  }

  /** Always mutate via attachments.value so Vue tracks uploading/error/remoteId. */
  const patchAttachment = (localId: string, patch: Partial<ComposeAttachment>) => {
    const draft = attachments.value.find((a) => a.localId === localId)
    if (!draft) return null
    Object.assign(draft, patch)
    return draft
  }

  const STILL_PROCESSING = 'Still processing'

  const markStillProcessing = (localId: string, label: string) => {
    patchAttachment(localId, {
      phase: 'processing',
      error: STILL_PROCESSING,
      uploading: false,
      progress: null,
    })
    announce(`${label} is still processing on the server`)
  }

  const uploadOne = async (localId: string) => {
    const draft = patchAttachment(localId, {
      phase: 'uploading',
      progress: null,
      uploading: true,
      error: null,
      remoteId: null,
    })
    if (!draft) return
    abortUpload(localId)
    userCancelled.delete(localId)
    const controller = new AbortController()
    uploadControllers.set(localId, controller)
    const label = draft.file.name || 'Attachment'
    const ownerId = draft.ownerId
    const sentDescription = draft.description.trim()
    announce(`Uploading ${label}`)
    // A newer attempt (retry) owns the tile — ignore late callbacks from this one
    const isCurrent = () => uploadControllers.get(localId) === controller
    try {
      const remote = await statusStore.uploadMedia(
        draft.file,
        sentDescription || undefined,
        {
          accountId: ownerId ?? undefined,
          signal: controller.signal,
          timeoutMs: uploadTimeoutForBytes(draft.file.size),
          onProgress: (fraction) => {
            if (isCurrent()) patchAttachment(localId, { progress: fraction })
          },
          onPhase: (phase) => {
            if (!isCurrent()) return
            patchAttachment(localId, { phase, ...(phase === 'processing' ? { progress: null } : {}) })
            if (phase === 'processing') announce(`${label} uploaded, processing`)
          },
        },
      )
      if (controller.signal.aborted || !isCurrent()) return
      const current = attachments.value.find((a) => a.localId === localId)
      if (!current) return
      current.remoteId = remote.id
      if (remote.processing) {
        // Server still working: keep the id (alt text works, retry re-checks) but never "ready"
        markStillProcessing(localId, label)
        if (current.description.trim() !== sentDescription) setDescription(localId, current.description)
        return
      }
      patchAttachment(localId, { phase: 'ready', progress: 1, uploading: false })
      announce(`${label} ready`)
      // Alt typed while the upload ran had no media id to PUT to — send it now
      // (queued, so flushAltDescriptions() still catches it before posting).
      if (current.description.trim() !== sentDescription) {
        setDescription(localId, current.description)
      }
    } catch (e: unknown) {
      if (!isCurrent()) return
      if (isUploadCancelled(e) || controller.signal.aborted) {
        // Removed / unmounted → stay silent. Only the user's Cancel leaves a retryable tile.
        if (userCancelled.delete(localId)) {
          patchAttachment(localId, {
            phase: 'error',
            error: 'Upload cancelled',
            remoteId: null,
            uploading: false,
            progress: null,
          })
          announce(`${label} upload cancelled`)
        }
        return
      }
      const msg = isUploadTimeout(e)
        ? 'Upload timed out before it finished sending — retry'
        : e instanceof Error && e.message
          ? e.message
          : 'Upload failed'
      patchAttachment(localId, {
        phase: 'error',
        error: msg,
        remoteId: null,
        uploading: false,
        progress: null,
      })
      announce(`${label} upload failed`)
    } finally {
      if (isCurrent()) {
        uploadControllers.delete(localId)
        patchAttachment(localId, { uploading: false })
      }
    }
  }

  /**
   * @param descriptions Optional parallel alt-text hints (e.g. Loom chart title).
   * @returns Accepted count and rejected files with reasons (for toasts).
   */
  const addFiles = async (
    files: FileList | File[] | null | undefined,
    descriptions?: (string | null | undefined)[],
    opts?: { source?: ComposeAttachmentSource },
  ): Promise<{ accepted: number; rejected: RejectedFile[] }> => {
    const rejected: RejectedFile[] = []
    const source = opts?.source ?? 'user'
    if (!files || files.length === 0) return { accepted: 0, rejected }
    // The account these files will be uploaded as — captured before any await
    const ownerId = currentOwnerId()
    accountSwitchNotice.value = null

    const list = Array.from(files)
    const hasVideo = (f: File) => /^video\//i.test(f.type)
    const incomingVideo = list.some(hasVideo)
    const existingVideo = attachments.value.some((a) => hasVideo(a.file))
    if (incomingVideo && (attachments.value.length > 0 || list.length > 1)) {
      for (const file of list) {
        rejected.push({
          name: file.name,
          reason: 'Video must be the only attachment',
        })
      }
      return { accepted: 0, rejected }
    }
    if (existingVideo) {
      for (const file of list) {
        rejected.push({
          name: file.name,
          reason: 'Remove the video before adding other files',
        })
      }
      return { accepted: 0, rejected }
    }

    const limit = maxAttachments.value
    const maxBytes = maxFileBytes.value
    const room = limit - attachments.value.length
    if (room <= 0) {
      for (const file of list) {
        rejected.push({ name: file.name, reason: `Attachment limit reached (${limit})` })
      }
      return { accepted: 0, rejected }
    }

    const candidates: { file: File; hint?: string | null }[] = []
    let descIdx = 0
    let oversizedVideoMb: number | null = null
    for (const file of list) {
      if (!COMPOSE_IMAGE_ACCEPT.test(file.type)) {
        rejected.push({ name: file.name, reason: 'Unsupported file type' })
        descIdx += 1
        continue
      }
      if (file.size > maxBytes) {
        const mb = Math.round(maxBytes / (1024 * 1024))
        if (hasVideo(file)) {
          oversizedVideoMb = mb
          rejected.push({
            name: file.name,
            reason: `Too large for this instance (max ${mb}MB) — host on PeerTube and paste the link`,
          })
        } else {
          rejected.push({ name: file.name, reason: `File too large (max ${mb}MB)` })
        }
        descIdx += 1
        continue
      }
      candidates.push({ file, hint: descriptions?.[descIdx] })
      descIdx += 1
    }

    if (oversizedVideoMb != null) {
      peerTubeHint.value = `Videos over ${oversizedVideoMb}MB aren’t accepted here. Upload to PeerTube, then paste the link into your post.`
    }

    const take = candidates.slice(0, room)
    for (const extra of candidates.slice(room)) {
      rejected.push({ name: extra.file.name, reason: `Attachment limit reached (${limit})` })
    }

    const quality = normalizeMediaUploadQuality(
      settingsStore.localPreferences.mediaUploadQuality,
    )
    const accepted: ComposeAttachment[] = []
    for (const { file, hint } of take) {
      let prepared = file
      let optimizeHint: string | null = null
      if (file.type.startsWith('image/')) {
        const result = await prepareComposeImage(file, quality)
        prepared = result.file
        if (result.didOptimize) {
          optimizeHint = `${formatByteSize(result.originalBytes)} → ${formatByteSize(result.outputBytes)}`
        }
      }
      // Downscaling awaits — the composer may have closed, or a parallel paste /
      // drop may have filled the remaining slots meanwhile.
      if (disposed) break
      if (currentOwnerId() !== ownerId) {
        rejected.push({ name: file.name, reason: 'Account changed while preparing — add it again' })
        continue
      }
      if (attachments.value.length + accepted.length >= limit) {
        rejected.push({ name: file.name, reason: `Attachment limit reached (${limit})` })
        continue
      }
      accepted.push({
        localId: uid(),
        file: markRaw(prepared),
        previewUrl: URL.createObjectURL(prepared),
        remoteId: null,
        ownerId,
        phase: 'uploading',
        progress: null,
        uploading: true,
        error: null,
        description: (hint || '').trim().slice(0, altMax.value),
        source,
        optimizeHint,
      })
    }

    if (accepted.length === 0) return { accepted: 0, rejected }
    attachments.value.push(...accepted)
    await Promise.all(accepted.map((a) => uploadOne(a.localId)))

    if (rejected.length && typeof window !== 'undefined') {
      try {
        const { useToastStore } = await import('~/stores/toast')
        const first = rejected[0]!
        const more = rejected.length > 1 ? ` (+${rejected.length - 1} more)` : ''
        const message = `${first.name}: ${first.reason}${more}`
        if (oversizedVideoMb != null) {
          useToastStore().show({
            message,
            actionLabel: 'Find a host',
            onAction: () => {
              window.open(PEERTUBE_JOIN_URL, '_blank', 'noopener,noreferrer')
            },
            duration: 14000,
          })
        } else {
          useToastStore().show({ message })
        }
      } catch {
        /* toast optional */
      }
    }

    return { accepted: accepted.length, rejected }
  }

  /** Re-check media the server was still processing — the file is not uploaded twice */
  const resumeProcessing = async (localId: string) => {
    const draft = attachments.value.find((a) => a.localId === localId)
    if (!draft?.remoteId) return
    const remoteId = draft.remoteId
    const label = draft.file.name || 'Attachment'
    abortUpload(localId)
    userCancelled.delete(localId)
    const controller = new AbortController()
    uploadControllers.set(localId, controller)
    const isCurrent = () => uploadControllers.get(localId) === controller
    patchAttachment(localId, { phase: 'processing', progress: null, uploading: true, error: null })
    announce(`Checking ${label}`)
    try {
      const remote = await statusStore.resumeMediaProcessing(remoteId, {
        signal: controller.signal,
        accountId: draft.ownerId ?? undefined,
      })
      if (controller.signal.aborted || !isCurrent()) return
      if (remote.processing) {
        markStillProcessing(localId, label)
        return
      }
      patchAttachment(localId, { phase: 'ready', progress: 1, uploading: false, error: null })
      announce(`${label} ready`)
    } catch (e: unknown) {
      if (!isCurrent()) return
      if (isUploadCancelled(e) || controller.signal.aborted) {
        if (userCancelled.delete(localId)) markStillProcessing(localId, label)
        return
      }
      markStillProcessing(localId, label)
    } finally {
      if (isCurrent()) {
        uploadControllers.delete(localId)
        patchAttachment(localId, { uploading: false })
      }
    }
  }

  const retryUpload = async (localId: string) => {
    const draft = attachments.value.find((a) => a.localId === localId)
    if (!draft || draft.uploading) return
    // Uploaded but unfinished on the server: ask again instead of sending the file twice
    if (draft.remoteId && draft.phase === 'processing') return resumeProcessing(localId)
    await uploadOne(localId)
  }

  const setDescription = (localId: string, value: string) => {
    const draft = patchAttachment(localId, {
      description: value.slice(0, altMax.value),
    })
    if (!draft?.remoteId) return

    const prev = altTimers.get(localId)
    if (prev) clearTimeout(prev)
    altTimers.set(
      localId,
      setTimeout(() => {
        altTimers.delete(localId)
        const current = attachments.value.find((a) => a.localId === localId)
        if (!current?.remoteId) return
        void statusStore
          .updateMediaDescription(current.remoteId, current.description.trim(), current.ownerId ?? undefined)
          .catch(async () => {
            try {
              const { useToastStore } = await import('~/stores/toast')
              useToastStore().show({ message: 'Alt text not saved · tap to retry', duration: 4000 })
            } catch {
              /* toast optional */
            }
          })
      }, 450),
    )
  }

  /** Flush pending alt-text PUTs before post (⌘↵ races the 450ms debounce) */
  const flushAltDescriptions = async () => {
    const pending: Promise<unknown>[] = []
    for (const [localId, timer] of altTimers) {
      clearTimeout(timer)
      altTimers.delete(localId)
      const current = attachments.value.find((a) => a.localId === localId)
      if (!current?.remoteId) continue
      pending.push(
        statusStore.updateMediaDescription(
          current.remoteId,
          current.description.trim(),
          current.ownerId ?? undefined,
        ),
      )
    }
    if (pending.length) await Promise.allSettled(pending)
  }

  const onDragEnter = (e: DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    dragDepth += 1
    isDragging.value = true
  }

  const onDragLeave = (e: DragEvent) => {
    e.preventDefault()
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) isDragging.value = false
  }

  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const onDrop = async (e: DragEvent) => {
    const dt = e.dataTransfer
    if (!dt?.types?.includes('Files') || !dt.files?.length) return
    e.preventDefault()
    dragDepth = 0
    isDragging.value = false
    await addFiles(dt.files)
  }

  const onPaste = async (e: ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    const hasText = Array.from(items).some(
      (item) => item.kind === 'string' && item.type === 'text/plain',
    )
    const files: File[] = []
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && COMPOSE_IMAGE_ACCEPT.test(item.type)) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (files.length === 0) return
    if (hasText) return
    e.preventDefault()
    await addFiles(files)
  }

  // Media ids belong to the uploading account's server. Switching accounts mid-compose
  // detaches everything (and says so) instead of mixing A's media with B's status.
  watch(currentOwnerId, (next, prev) => {
    if (next === prev || !attachments.value.some((a) => a.ownerId !== next)) return
    clearAttachments()
    accountSwitchNotice.value =
      'Attachments were removed because you switched accounts — uploads belong to the previous account’s server. Add them again to post with this account.'
  })

  onUnmounted(() => {
    disposed = true
    for (const a of attachments.value) abortUpload(a.localId)
    uploadControllers.clear()
    for (const t of altTimers.values()) clearTimeout(t)
    altTimers.clear()
    revokeAll()
  })

  return {
    attachments,
    isDragging,
    isUploading,
    hasMedia,
    mediaIds,
    allReady,
    canAddMore,
    maxAttachments,
    altMax,
    uploadAnnounce,
    mediaStorageHost,
    mediaOptimizeSummary,
    peerTubeHint,
    dismissPeerTubeHint,
    accountSwitchNotice,
    dismissAccountSwitchNotice,
    addFiles,
    retryUpload,
    cancelUpload,
    removeAttachment,
    clearAttachments,
    clearHandoffAttachments,
    setDescription,
    flushAltDescriptions,
    onDragEnter,
    onDragLeave,
    onDragOver,
    onDrop,
    onPaste,
  }
}

