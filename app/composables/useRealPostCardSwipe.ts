import { computed, shallowRef, watch, type Ref } from 'vue'
import { usePrefersReducedMotion } from '~/composables/usePrefersReducedMotion'
import type { useCardSwipeActions } from '~/composables/useCardSwipeActions'

type SwipeApi = ReturnType<typeof useCardSwipeActions>

/**
 * Flow-mode swipe gestures — dynamically imports the gesture helper so Flip
 * slides never pay for the touch listener bundle.
 */
export function useRealPostCardSwipe(opts: {
  enabled: Ref<boolean>
  onLike: () => void
  onReply: () => void
}) {
  const swipeApi = shallowRef<SwipeApi | null>(null)
  const prefersReducedMotion = usePrefersReducedMotion()

  watch(
    opts.enabled,
    (on) => {
      if (!on) {
        swipeApi.value?.bind(null)
        swipeApi.value = null
        return
      }
      let cancelled = false
      void import('~/composables/useCardSwipeActions').then(({ useCardSwipeActions }) => {
        if (cancelled || !opts.enabled.value) return
        swipeApi.value?.bind(null)
        swipeApi.value = useCardSwipeActions({
          enabled: opts.enabled,
          onLike: opts.onLike,
          onReply: opts.onReply,
        })
      })
      return () => {
        cancelled = true
      }
    },
    { immediate: true },
  )

  const swipeOffset = computed(() => swipeApi.value?.offset.value ?? 0)
  const swipeIntent = computed(() => swipeApi.value?.intent.value ?? 'none')
  const swipeDragging = computed(() => swipeApi.value?.dragging.value ?? false)

  const cardSwipeStyle = computed(() => {
    if (!swipeDragging.value && swipeOffset.value === 0) return undefined
    const reduced = prefersReducedMotion.value
    return {
      transform: `translate3d(${swipeOffset.value}px, 0, 0)`,
      transition: swipeDragging.value || reduced ? 'none' : 'transform 220ms var(--neo-ease-out, ease-out)',
    } as Record<string, string>
  })

  const bindCardSwipe = (el: HTMLElement | null) => {
    swipeApi.value?.bind(el)
  }

  return {
    swipeOffset,
    swipeIntent,
    swipeDragging,
    cardSwipeStyle,
    bindCardSwipe,
  }
}