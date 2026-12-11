/**
 * Shared session-wide mute preference for feed & Flip videos (TikTok pattern).
 * Unmuting one video keeps audio enabled across the session until muted again.
 */
import { readonly, ref } from 'vue'

const muted = ref(true)

export function useSessionMediaMute() {
  const setMuted = (next: boolean) => {
    muted.value = next
  }
  const toggleMuted = () => {
    muted.value = !muted.value
  }
  return {
    muted: readonly(muted),
    setMuted,
    toggleMuted,
  }
}
