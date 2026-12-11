/**
 * Touch Pull-to-Refresh rubber-band gesture helper with haptic detent (Threads pattern).
 * Only activates when the scroll container is at `scrollTop === 0` and pulling downward.
 */
import { ref, type Ref } from 'vue'
import { triggerHaptic } from '~/utils/nativeCapabilities'

export interface PullToRefreshOptions {
  thresholdPx?: number
  maxPullPx?: number
  onRefresh: () => Promise<void> | void
}

export function computeRubberBandPull(rawDelta: number, maxPullPx: number): number {
  if (rawDelta <= 0) return 0
  // Asymptotic rubber-band curve
  return Math.round(maxPullPx * (1 - Math.exp(-rawDelta / (maxPullPx * 1.4))))
}

export function usePullToRefresh(
  scrollEl: Ref<HTMLElement | null | undefined>,
  options: PullToRefreshOptions,
) {
  const thresholdPx = options.thresholdPx ?? 64
  const maxPullPx = options.maxPullPx ?? 108

  const pullPx = ref(0)
  const ready = ref(false)
  const refreshing = ref(false)

  let startY: number | null = null
  let detentFired = false

  const onTouchStart = (e: TouchEvent) => {
    if (refreshing.value || e.touches.length !== 1) return
    const el = scrollEl.value
    if (!el || el.scrollTop > 0) return
    startY = e.touches[0]!.clientY
    detentFired = false
  }

  const onTouchMove = (e: TouchEvent) => {
    if (startY === null || refreshing.value || e.touches.length !== 1) return
    const el = scrollEl.value
    if (!el || el.scrollTop > 0) {
      startY = null
      pullPx.value = 0
      ready.value = false
      return
    }
    const delta = e.touches[0]!.clientY - startY
    if (delta <= 0) {
      pullPx.value = 0
      ready.value = false
      return
    }
    pullPx.value = computeRubberBandPull(delta, maxPullPx)
    const isReady = pullPx.value >= thresholdPx
    ready.value = isReady
    if (isReady && !detentFired) {
      detentFired = true
      void triggerHaptic('selection')
    }
  }

  const onTouchEnd = async () => {
    if (startY === null) return
    startY = null
    if (ready.value && !refreshing.value) {
      refreshing.value = true
      pullPx.value = Math.round(thresholdPx * 0.65)
      try {
        await options.onRefresh()
      } finally {
        refreshing.value = false
        pullPx.value = 0
        ready.value = false
      }
    } else {
      pullPx.value = 0
      ready.value = false
    }
  }

  return {
    pullPx,
    ready,
    refreshing,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
  }
}
