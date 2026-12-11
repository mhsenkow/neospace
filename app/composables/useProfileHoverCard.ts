/**
 * Singleton state for Desktop Hover Profile Card (X pattern, 350ms intent delay).
 * Zero per-card DOM overhead: one floating card teleports near the hovered author.
 */
import type { mastodon } from 'masto'
import { ref } from 'vue'

export interface HoverProfileTarget {
  account: mastodon.v1.Account
  anchorRect: { left: number; top: number; bottom: number; width: number }
}

const activeTarget = ref<HoverProfileTarget | null>(null)
let openTimer: ReturnType<typeof setTimeout> | null = null
let closeTimer: ReturnType<typeof setTimeout> | null = null

export function useProfileHoverCard() {
  function scheduleOpen(account: mastodon.v1.Account, el: HTMLElement | null, delayMs = 350) {
    if (typeof window === 'undefined' || !el) return
    if (!window.matchMedia?.('(hover: hover)').matches) return
    if (closeTimer) {
      clearTimeout(closeTimer)
      closeTimer = null
    }
    if (openTimer) clearTimeout(openTimer)
    openTimer = setTimeout(() => {
      openTimer = null
      const r = el.getBoundingClientRect()
      activeTarget.value = {
        account,
        anchorRect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
      }
    }, delayMs)
  }

  function cancelClose() {
    if (closeTimer) {
      clearTimeout(closeTimer)
      closeTimer = null
    }
  }

  function scheduleClose(delayMs = 180) {
    if (openTimer) {
      clearTimeout(openTimer)
      openTimer = null
    }
    if (closeTimer) clearTimeout(closeTimer)
    closeTimer = setTimeout(() => {
      closeTimer = null
      activeTarget.value = null
    }, delayMs)
  }

  function closeNow() {
    if (openTimer) clearTimeout(openTimer)
    if (closeTimer) clearTimeout(closeTimer)
    openTimer = null
    closeTimer = null
    activeTarget.value = null
  }

  return {
    activeTarget,
    scheduleOpen,
    scheduleClose,
    cancelClose,
    closeNow,
  }
}
