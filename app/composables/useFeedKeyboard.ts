/**
 * Lightweight feed keyboard: j/k between cards, Enter/o opens thread, Escape blurs.
 */

import type { Ref } from 'vue'

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Index of the first card that intersects the [top, bottom] band, or the last
 * card when everything is above it (-1 for an empty list).
 */
export function firstVisibleCardIndex(
  rects: ReadonlyArray<{ top: number; bottom: number }>,
  top: number,
  bottom: number,
): number {
  if (!rects.length) return -1
  const i = rects.findIndex((r) => r.bottom > top && r.top < bottom)
  return i >= 0 ? i : rects.length - 1
}

/** Nearest scrolling ancestor's visible band, clipped to the window */
function visibleBand(el: HTMLElement): { top: number; bottom: number } {
  let band = { top: 0, bottom: window.innerHeight }
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const oy = getComputedStyle(node).overflowY
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) {
      const r = node.getBoundingClientRect()
      band = { top: Math.max(band.top, r.top), bottom: Math.min(band.bottom, r.bottom) }
      break
    }
  }
  return band
}

export type FeedKeyboardOptions = {
  /** Logical row count (includes off-window virtualized rows) */
  totalCount?: Ref<number>
  getFocusIndex?: () => number
  /** Move focus to a feed row by absolute index */
  focusAt?: (index: number) => void
}

export function useFeedKeyboard(
  root: Ref<HTMLElement | null | undefined>,
  options?: FeedKeyboardOptions,
) {
  const onKeydown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.isComposing || e.keyCode === 229) return
    if (isTypingTarget(e.target)) return

    const el = root.value
    if (!el) return

    const active = document.activeElement
    if (active !== el && !(active instanceof Node && el.contains(active))) return

    const total = options?.totalCount?.value ?? 0
    const useLogicalNav = Boolean(options?.focusAt && total > 0)
    const cards = useLogicalNav
      ? []
      : Array.from(el.querySelectorAll<HTMLElement>('.status-card'))
    if (!useLogicalNav && !cards.length) return

    // Caps Lock reports uppercase letters; shortcuts shouldn't silently stop working
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (e.shiftKey && key.length === 1) return

    const idx = cards.findIndex((c) => c === active || c.contains(active as Node))
    const logicalIdx = options?.getFocusIndex?.() ?? -1

    if (key === 'j' || key === 'k' || key === 'PageDown' || key === 'PageUp') {
      e.preventDefault()
      const jump = key === 'PageDown' || key === 'PageUp' ? 5 : 1
      if (useLogicalNav && options?.focusAt) {
        let next: number
        if (logicalIdx < 0) {
          const band = visibleBand(el)
          const mounted = Array.from(el.querySelectorAll<HTMLElement>('.status-card'))
          const visible = firstVisibleCardIndex(
            mounted.map((c) => c.getBoundingClientRect()),
            band.top,
            band.bottom,
          )
          const base =
            visible >= 0 ? parseInt(mounted[visible]?.getAttribute('aria-posinset') || '1', 10) - 1 : 0
          next =
            key === 'j' || key === 'PageDown'
              ? Math.min(base + jump, total - 1)
              : Math.max(base - jump, 0)
        } else {
          next =
            key === 'j' || key === 'PageDown'
              ? Math.min(logicalIdx + jump, total - 1)
              : Math.max(logicalIdx <= 0 ? 0 : logicalIdx - jump, 0)
        }
        options.focusAt(next)
        return
      }
      let next: number
      if (idx < 0) {
        const band = visibleBand(el)
        next = firstVisibleCardIndex(
          cards.map((c) => c.getBoundingClientRect()),
          band.top,
          band.bottom,
        )
      } else {
        next =
          key === 'j' || key === 'PageDown'
            ? Math.min(idx + jump, cards.length - 1)
            : Math.max(idx <= 0 ? 0 : idx - jump, 0)
      }
      const card = cards[next]
      if (!card) return
      card.focus({ preventScroll: true })
      card.scrollIntoView({ block: 'nearest' })
      return
    }

    const actionIdx = useLogicalNav ? logicalIdx : idx
    if (actionIdx >= 0 && (key === 'l' || key === 'b' || key === 'r')) {
      const card = useLogicalNav
        ? el.querySelector<HTMLElement>(`.status-card[aria-posinset="${actionIdx + 1}"]`) ||
          el.querySelector<HTMLElement>('.status-card:focus-within') ||
          el.querySelector<HTMLElement>('.status-card')
        : cards[actionIdx]
      const selector =
        key === 'l'
          ? 'button[aria-label*="Like" i], button[aria-label*="Unlike" i], button[aria-label*="Favourite" i]'
          : key === 'b'
            ? 'button[aria-label*="Boost" i], button[aria-label*="Repost" i]'
            : 'button[aria-label*="Reply" i]'
      const btn = card?.querySelector<HTMLButtonElement>(selector)
      if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
        e.preventDefault()
        btn.click()
        return
      }
    }

    if (e.key === 'Enter' || key === 'o') {
      const threadIdx = useLogicalNav ? logicalIdx : idx
      if (threadIdx < 0) return
      const card = useLogicalNav
        ? el.querySelector<HTMLElement>(`.status-card[aria-posinset="${threadIdx + 1}"]`) ||
          cards[0]
        : cards[threadIdx]
      if (e.key === 'Enter' && active !== card) return
      const link =
        card?.querySelector<HTMLAnchorElement>('a[href*="/status/"]') ||
        card?.querySelector<HTMLAnchorElement>('a.status-time, a[href^="/status/"]')
      if (!link) return
      e.preventDefault()
      link.click()
      return
    }

    if (e.key === 'Escape') {
      if (active instanceof HTMLElement && el.contains(active) && active !== el) {
        e.preventDefault()
        active.blur()
        el.focus({ preventScroll: true })
      }
    }
  }

  return { onKeydown }
}