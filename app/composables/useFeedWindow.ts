/**
 * Lightweight feed windowing for long timelines.
 * Keeps mounted card count bounded via top/bottom spacers. Height defaults to a fixed
 * estimate until callers report measured row heights (rolling average).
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
  /** When set, overrides the static estimate (rolling average of measured rows). */
  measuredAverageHeight?: number,
): FeedWindowRange {
  const rowHeight =
    measuredAverageHeight && measuredAverageHeight > 0 ? measuredAverageHeight : estimatedHeight
  if (totalCount <= threshold || viewportHeight <= 0 || rowHeight <= 0) {
    return { start: 0, end: totalCount, topSpacerPx: 0, bottomSpacerPx: 0 }
  }
  const firstVisible = Math.max(0, Math.floor(scrollTop / rowHeight))
  const visibleCount = Math.max(1, Math.ceil(viewportHeight / rowHeight))
  const start = Math.max(0, firstVisible - overscan)
  const end = Math.min(totalCount, firstVisible + visibleCount + overscan)
  return {
    start,
    end,
    topSpacerPx: start * rowHeight,
    bottomSpacerPx: Math.max(0, (totalCount - end) * rowHeight),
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
  const heightSamples = ref<number[]>([])

  const onContainerScroll = (el: HTMLElement | null) => {
    if (!el) return
    scrollTop.value = el.scrollTop
    viewportHeight.value = el.clientHeight || 900
  }

  const reportItemHeight = (px: number) => {
    if (!Number.isFinite(px) || px < 72 || px > 2400) return
    heightSamples.value = [...heightSamples.value, Math.round(px)].slice(-32)
  }

  const measuredAverageHeight = computed(() => {
    const s = heightSamples.value
    if (s.length < 2) return 0
    return Math.round(s.reduce((a, b) => a + b, 0) / s.length)
  })

  const range = computed(() =>
    computeWindowRange(
      items.value.length,
      scrollTop.value,
      viewportHeight.value,
      estimatedHeight,
      overscan,
      threshold,
      measuredAverageHeight.value,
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
    reportItemHeight,
    measuredAverageHeight,
  }
}
