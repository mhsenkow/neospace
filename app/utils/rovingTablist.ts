/**
 * WAI-ARIA Authoring Practices Guide (APG) roving-tabindex keyboard handler for tablists & toolbars.
 * Supports ArrowLeft / ArrowRight / Home / End with wraparound and focus movement.
 */

export function nextRovingIndex(currentIndex: number, count: number, key: string): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (currentIndex + 1 + count) % count
    case 'ArrowLeft':
    case 'ArrowUp':
      return (currentIndex - 1 + count) % count
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

export function handleTablistKeydown<T>(
  event: KeyboardEvent,
  items: readonly T[],
  current: T,
  select: (item: T) => void,
): void {
  const idx = items.indexOf(current)
  if (idx < 0) return
  const nextIdx = nextRovingIndex(idx, items.length, event.key)
  if (nextIdx === null || nextIdx === idx) return
  const nextItem = items[nextIdx]
  if (nextItem === undefined) return
  event.preventDefault()
  select(nextItem)
  const tablist = (event.currentTarget as HTMLElement | null)?.closest('[role="tablist"], [role="toolbar"]')
  const tabs = tablist?.querySelectorAll<HTMLElement>('[role="tab"], button')
  tabs?.[nextIdx]?.focus()
}
