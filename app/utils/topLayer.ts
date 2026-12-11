/**
 * Progressive Web Platform top-layer capability detection and native <dialog> helpers
 * (Popover API, CSS Anchor Positioning, native <dialog>.showModal()).
 */

export function supportsNativeDialog(): boolean {
  return typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal === 'function'
}

export function supportsPopoverApi(): boolean {
  return typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype
}

export function supportsAnchorPositioning(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('anchor-name', '--a')
}

export function openNativeDialog(el: HTMLDialogElement | null | undefined): boolean {
  if (!el || !supportsNativeDialog()) return false
  try {
    if (!el.open) el.showModal()
    return true
  } catch {
    return false
  }
}

export function closeNativeDialog(el: HTMLDialogElement | null | undefined): void {
  if (!el) return
  try {
    if (el.open) el.close()
  } catch {
    /* ignore */
  }
}
