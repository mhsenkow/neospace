/**
 * Single shared, visibility-aware 30-second reactive clock for all mounted PostPoll cards.
 * Eliminates N per-poll setInterval timers on multi-column boards.
 */
import { onMounted, onUnmounted, readonly, ref } from 'vue'

const pollNow = ref(Date.now())
let consumers = 0
let timer: ReturnType<typeof setInterval> | null = null
let visibilityBound = false

function tick() {
  if (typeof document !== 'undefined' && document.hidden) return
  pollNow.value = Date.now()
}

function onVisibility() {
  if (typeof document !== 'undefined' && !document.hidden) {
    pollNow.value = Date.now()
  }
}

export function useSharedPollClock() {
  onMounted(() => {
    consumers += 1
    if (!timer) {
      pollNow.value = Date.now()
      timer = setInterval(tick, 30_000)
    }
    if (!visibilityBound && typeof document !== 'undefined') {
      visibilityBound = true
      document.addEventListener('visibilitychange', onVisibility)
    }
  })

  onUnmounted(() => {
    consumers = Math.max(0, consumers - 1)
    if (consumers === 0 && timer) {
      clearInterval(timer)
      timer = null
      if (visibilityBound && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
        visibilityBound = false
      }
    }
  })

  return readonly(pollNow)
}
