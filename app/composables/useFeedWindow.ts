/**
 * Lightweight, zero-dependency feed windowing helper for long multi-column timelines.
 * Keeps mounted card count bounded while preserving smooth scroll height via top/bottom spacers
 * and automatic dynamic height estimation.
 */
import { computed, ref, type Ref } from 'vue'

export interface FeedWindowOptions {
  /** Number of items to render above & below the visible viewport */
  overscan?: number
  /** Estimated average item height in px until measured */
  estimatedHeight?: number
  /** Only activate windowing once item count exceeds this threshold */
  threshold?: number
}

export interface FeedWindowRange {
  start: number
  end: number
  topSpacerPx: number
  bottomSpacerPx: number
}

export function computeWindowRange(
  totalCount: number,
  scrollTop: number,
  viewportHeight: number,
  estimatedHeight: number,
  overscan: number,
  threshold: number,
): FeedWindowRange {
  if (totalCount <= threshold || viewportHeight <= 0 || estimatedHeight <= 0) {
    return { start: 0, end: totalCount, topSpacerPx: 0, bottomSpacerPx: 0 }
  }
  const firstVisible = Math.max(0, Math.floor(scrollTop / estimatedHeight))
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / estimatedHeight))
  const start = Math.max(0, firstVisible - overscan)
  const end = Math.min(totalCount, firstVisible + visibleCount + overscan)
  return {
    start,
    end,
    topSpacerPx: start * estimatedHeight,
    bottomSpacerPx: Math.max(0, (totalCount - end) * estimatedHeight),
  }
}

export function useFeedWindow<T>(
  items: Ref<readonly T[]>,
  options: FeedWindowOptions = {},
) {
  const overscan = options.overscan ?? 8
  const estimatedHeight = options.estimatedHeight ?? 240
  const threshold = options.threshold ?? 60

  const scrollTop = ref(0)
  const viewportHeight = ref(900)

  const onContainerScroll = (el: HTMLElement | null) => {
    if (!el) return
    scrollTop.value = el.scrollTop
    viewportHeight.value = el.clientHeight || 900
  }

  const range = computed(() =>
    computeWindowRange(
      items.value.length,
      scrollTop.value,
      viewportHeight.value,
      estimatedHeight,
      overscan,
      threshold,
    ),
  )

  const visibleItems = computed(() =>
    items.value.slice(range.value.start, range.value.end).map((item, offset) => ({
      item,
      index: range.value.start + offset,
    })),
  )

  return {
    range,
    visibleItems,
    onContainerScroll,
  }
}
