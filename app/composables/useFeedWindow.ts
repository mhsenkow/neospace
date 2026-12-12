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

function average(samples: number[]): number {
  if (samples.length < 2) return 0
  return Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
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
  /** Plain buffer — never mutate reactive state from ref callbacks during patch. */
  const heightSamples: number[] = []
  const measuredAverageHeight = ref(0)
  let pendingSamples: number[] = []
  let flushScheduled = false

  const onContainerScroll = (el: HTMLElement | null) => {
    if (!el) return
    scrollTop.value = el.scrollTop
    viewportHeight.value = el.clientHeight || 900
  }

  const flushHeightSamples = () => {
    flushScheduled = false
    if (!pendingSamples.length) return
    for (const sample of pendingSamples) {
      heightSamples.push(sample)
      if (heightSamples.length > 32) heightSamples.shift()
    }
    pendingSamples = []
    const next = average(heightSamples)
    // Ignore tiny jitter so measuring during render cannot loop forever.
    if (next > 0 && Math.abs(next - measuredAverageHeight.value) >= 8) {
      measuredAverageHeight.value = next
    } else if (next > 0 && measuredAverageHeight.value === 0) {
      measuredAverageHeight.value = next
    }
  }

  const reportItemHeight = (px: number) => {
    if (!Number.isFinite(px) || px < 72 || px > 2400) return
    pendingSamples.push(Math.round(px))
    if (flushScheduled) return
    flushScheduled = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(flushHeightSamples)
    } else {
      queueMicrotask(flushHeightSamples)
    }
  }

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
