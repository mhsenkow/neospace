/**
 * Gradually increase how many list items render (discovery rails, server catalogs).
 * Resets when the source list identity/size changes materially.
 */
import { computed, onScopeDispose, ref, watch, type MaybeRefOrGetter, toValue } from 'vue'

export function useIncrementalReveal<T>(
  items: MaybeRefOrGetter<readonly T[]>,
  opts?: { initial?: number; batch?: number; stepMs?: number },
) {
  const initial = opts?.initial ?? 8
  const batch = opts?.batch ?? 8
  const stepMs = opts?.stepMs ?? 0

  const limit = ref(initial)
  let timer: ReturnType<typeof setTimeout> | null = null
  let raf: number | null = null

  const clearScheduled = () => {
    if (timer) clearTimeout(timer)
    timer = null
    if (raf != null) cancelAnimationFrame(raf)
    raf = null
  }

  const scheduleGrow = () => {
    clearScheduled()
    const grow = () => {
      const total = toValue(items).length
      if (limit.value >= total) return
      limit.value = Math.min(total, limit.value + batch)
      if (limit.value < total) {
        if (stepMs > 0) timer = setTimeout(grow, stepMs)
        else raf = requestAnimationFrame(grow)
      }
    }
    if (stepMs > 0) timer = setTimeout(grow, stepMs)
    else raf = requestAnimationFrame(grow)
  }

  watch(
    () => toValue(items).length,
    (len, prev) => {
      if (len < limit.value) limit.value = Math.min(initial, len)
      else if (len > (prev ?? 0)) scheduleGrow()
      else limit.value = Math.min(limit.value, len)
    },
    { immediate: true },
  )

  watch(
    () => toValue(items),
    () => {
      limit.value = Math.min(initial, toValue(items).length)
      scheduleGrow()
    },
  )

  onScopeDispose(clearScheduled)

  const visibleItems = computed(() => toValue(items).slice(0, limit.value))
  const hasHidden = computed(() => visibleItems.value.length < toValue(items).length)

  const revealAll = () => {
    limit.value = toValue(items).length
    clearScheduled()
  }

  return { visibleItems, hasHidden, revealAll, limit }
}