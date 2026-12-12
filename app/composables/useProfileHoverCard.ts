/**
 * Singleton state for Desktop Hover Profile Card (X pattern, 350ms intent delay).
 * Zero per-card DOM overhead: one floating card teleports near the hovered author.
 */
import type { mastodon } from 'masto'
import { ref } from 'vue'

export interface HoverProfileTarget {
  account: mastodon.v1.Account
  anchorRect: { left: number; top: number; bottom: number; width: number }
  /** Column that sourced the hover — multi-column peek lands here */
  columnId?: string | null
}

const activeTarget = ref<HoverProfileTarget | null>(null)
let openTimer: ReturnType<typeof setTimeout> | null = null
let closeTimer: ReturnType<typeof setTimeout> | null = null

export function useProfileHoverCard() {
  function scheduleOpen(
    account: mastodon.v1.Account,
    el: HTMLElement | null,
    delayMs = 350,
    columnId?: string | null,
  ) {
    if (typeof window === 'undefined' || !el) return
    // Pointer hover cards need hover media; keyboard focusin always allowed
    const fromKeyboard = delayMs === 0
    if (!fromKeyboard && !window.matchMedia?.('(hover: hover)').matches) return
    if (closeTimer) {
      clearTimeout(closeTimer)
      closeTimer = null
    }
    if (openTimer) clearTimeout(openTimer)
    const open = () => {
      openTimer = null
      const r = el.getBoundingClientRect()
      activeTarget.value = {
        account,
        anchorRect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
        columnId: columnId ?? null,
      }
    }
    if (fromKeyboard) {
      open()
      return
    }
    openTimer = setTimeout(open, delayMs)
  }

  function onAuthorFocus(
    account: mastodon.v1.Account,
    el: HTMLElement | null,
    columnId?: string | null,
  ) {
    scheduleOpen(account, el, 0, columnId)
  }

  function repositionAnchor(el: HTMLElement | null) {
    if (!activeTarget.value || !el) return
    const r = el.getBoundingClientRect()
    activeTarget.value = {
      ...activeTarget.value,
      anchorRect: { left: r.left, top: r.top, bottom: r.bottom, width: r.width },
    }
  }

  function onAuthorBlur() {
    scheduleClose(120)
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
    onAuthorFocus,
    onAuthorBlur,
    repositionAnchor,
  }
}
