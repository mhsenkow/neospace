/**
 * Smart N+1 / N+2 media preloader for Flip mode (TikTok pattern).
 * Pre-fetches and decodes upcoming slide preview images so vertical flicks never flash blank frames.
 * Automatically skips when Save-Data is enabled or the device is offline.
 */
import type { mastodon } from 'masto'
import { isOnline, isSaveDataEnabled } from '~/utils/networkAware'

const preloadedUrls = new Set<string>()
const activePreloads = new Map<string, HTMLImageElement>()
const MAX_PRELOAD_CACHE = 120

/** URLs we still want decoded — drop in-flight preloads for slides that scrolled away */
export function retainFlipPreloadUrls(urlsToKeep: ReadonlySet<string>) {
  for (const [url, img] of [...activePreloads.entries()]) {
    if (urlsToKeep.has(url)) continue
    try {
      img.src = ''
    } catch {
      /* ignore */
    }
    activePreloads.delete(url)
    preloadedUrls.delete(url)
  }
}

export function flipPreloadRetainUrls(
  statuses: readonly mastodon.v1.Status[],
  activeIndex: number,
  mountRadius = 2,
  lookahead = 2,
): Set<string> {
  const keep = new Set<string>()
  const total = statuses.length
  if (total <= 0) return keep
  const mountStart = Math.max(0, activeIndex - mountRadius)
  const mountEnd = Math.min(total, activeIndex + mountRadius + 1)
  for (let i = mountStart; i < mountEnd; i++) {
    const target = statuses[i]?.reblog || statuses[i]
    const first = target?.mediaAttachments?.[0]
    const url = first?.previewUrl || first?.url
    if (url && typeof url === 'string') keep.add(url)
  }
  const start = Math.max(0, activeIndex + 1)
  const end = Math.min(total, start + lookahead)
  for (let i = start; i < end; i++) {
    const target = statuses[i]?.reblog || statuses[i]
    const first = target?.mediaAttachments?.[0]
    const url = first?.previewUrl || first?.url
    if (url && typeof url === 'string') keep.add(url)
  }
  return keep
}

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
      activePreloads.set(url, img)
      img.src = url
      void img.decode?.().catch(() => {}).finally(() => {
        if (activePreloads.get(url) === img) activePreloads.delete(url)
      })
    } catch {
      /* ignore */
    }
  }
  return urls.length
}

export function _resetFlipPreloadForTest() {
  preloadedUrls.clear()
  activePreloads.clear()
}
