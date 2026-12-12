/**
 * Open the global lightbox when `?media=` is present (attachment id or 0-based index).
 */
import type { mastodon } from 'masto'
import type { Ref } from 'vue'
import { useOverlayStore } from '~/stores/overlay'
import { mediaAttachmentLoupeMeta } from '~/utils/mediaLoupe'

function galleryForStatus(status: mastodon.v1.Status) {
  return (status.mediaAttachments || []).filter(
    (m) =>
      (m.type === 'image' || m.type === 'video' || m.type === 'gifv') &&
      !!(m.url || m.previewUrl),
  )
}

function mediaIndexFromQuery(gallery: mastodon.v1.MediaAttachment[], raw: string): number {
  const q = raw.trim()
  if (!q || !gallery.length) return -1
  if (/^\d+$/.test(q)) {
    return Math.min(parseInt(q, 10), gallery.length - 1)
  }
  const byId = gallery.findIndex((m) => m.id === q)
  return byId >= 0 ? byId : 0
}

export function openStatusMediaLightbox(
  status: mastodon.v1.Status,
  mediaQuery: string,
  shareStatusUrl?: string | null,
): boolean {
  const gallery = galleryForStatus(status)
  const index = mediaIndexFromQuery(gallery, mediaQuery)
  if (index < 0 || !gallery.length) return false
  const items = gallery.map((m, i) => ({
    src: (m.url || m.previewUrl)!,
    alt:
      m.description ||
      (gallery.length > 1
        ? `${m.type === 'image' ? 'Image' : 'Video'} ${i + 1} of ${gallery.length}`
        : m.type === 'image'
          ? 'Image without description'
          : 'Video without description'),
    caption: m.description?.trim() || undefined,
    preview: m.previewUrl && m.previewUrl !== m.url ? m.previewUrl : undefined,
    meta: mediaAttachmentLoupeMeta(m),
    mediaType: m.type as 'image' | 'video' | 'gifv',
  }))
  const overlay = useOverlayStore()
  overlay.openLightbox({
    ...items[index]!,
    items,
    index,
    shareStatusUrl: shareStatusUrl || undefined,
  })
  return true
}

export function useMediaQueryLightbox(
  status: Ref<mastodon.v1.Status | null | undefined>,
  shareUrl?: Ref<string | null | undefined>,
) {
  const route = useRoute()
  const router = useRouter()
  let hydrated = false

  const tryHydrate = () => {
    const media = route.query.media
    if (hydrated || !status.value || typeof media !== 'string' || !media.trim()) return
    if (
      openStatusMediaLightbox(status.value, media, shareUrl?.value || status.value.url || null)
    ) {
      hydrated = true
      const { media: _drop, ...rest } = route.query
      router.replace({ query: rest })
    }
  }

  watch([() => route.query.media, status], tryHydrate, { immediate: true })
}