/** Shared across every card — one ResizeObserver instead of one per post. */
const contentSizeCallbacks = new WeakMap<Element, () => void>()
let contentSizeObserver: ResizeObserver | null = null

/** Returns false when ResizeObserver is unavailable (caller measures itself). */
export function observeContentSize(el: Element, cb: () => void): boolean {
  if (typeof ResizeObserver === 'undefined') return false
  contentSizeObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) contentSizeCallbacks.get(entry.target)?.()
  })
  const known = contentSizeCallbacks.has(el)
  contentSizeCallbacks.set(el, cb)
  if (!known) contentSizeObserver.observe(el)
  return true
}

export function unobserveContentSize(el: Element) {
  contentSizeCallbacks.delete(el)
  contentSizeObserver?.unobserve(el)
}