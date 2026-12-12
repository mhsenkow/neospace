/**
 * Shared mute preference for feed & Flip videos (TikTok pattern).
 * Persisted across sessions; unmuting one video keeps audio enabled until muted again.
 */
import { readonly, ref } from 'vue'

const STORAGE_KEY = 'loomspace-media-muted-v1'

function readMuted(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === '0') return false
    if (raw === '1') return true
  } catch {
    /* ignore */
  }
  return true
}

const muted = ref(readMuted())

function persist(next: boolean) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
  } catch {
    /* ignore */
  }
}

export function useSessionMediaMute() {
  const setMuted = (next: boolean) => {
    muted.value = next
    persist(next)
  }
  const toggleMuted = () => {
    muted.value = !muted.value
    persist(muted.value)
  }
  return {
    muted: readonly(muted),
    setMuted,
    toggleMuted,
  }
}
