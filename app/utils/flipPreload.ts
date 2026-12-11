/**
 * Smart N+1 / N+2 media preloader for Flip mode (TikTok pattern).
 * Pre-fetches and decodes upcoming slide preview images so vertical flicks never flash blank frames.
 * Automatically skips when Save-Data is enabled or the device is offline.
 */
import type { mastodon } from 'masto'
import { isOnline, isSaveDataEnabled } from '~/utils/networkAware'

const preloadedUrls = new Set<string>()
const MAX_PRELOAD_CACHE = 120

export function collectUpcomingMediaUrls(
  statuses: readonly mastodon.v1.Status[],
  activeIndex: number,
  lookahead = 2,
): string[] {
  const urls: string[] = []
  const start = Math.max(0, activeIndex + 1)
  const end = Math.min(statuses.length, start + lookahead)
  for (let i = start; i < end; i++) {
    const target = statuses[i]?.reblog || statuses[i]
    const first = target?.mediaAttachments?.[0]
    const url = first?.previewUrl || first?.url
    if (url && typeof url === 'string' && !preloadedUrls.has(url)) {
      urls.push(url)
    }
  }
  return urls
}

export function preloadFlipMedia(
  statuses: readonly mastodon.v1.Status[],
  activeIndex: number,
  lookahead = 2,
): number {
  if (typeof Image === 'undefined' || !isOnline() || isSaveDataEnabled()) return 0
  const urls = collectUpcomingMediaUrls(statuses, activeIndex, lookahead)
  for (const url of urls) {
    if (preloadedUrls.size >= MAX_PRELOAD_CACHE) {
      const oldest = preloadedUrls.values().next().value
      if (oldest) preloadedUrls.delete(oldest)
    }
    preloadedUrls.add(url)
    try {
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      void img.decode?.().catch(() => {})
    } catch {
      /* ignore */
    }
  }
  return urls.length
}

export function _resetFlipPreloadForTest() {
  preloadedUrls.clear()
}
