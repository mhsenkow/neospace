/**
 * Desktop & power-user keyboard shortcuts (macOS Cmd / Windows+Linux Ctrl):
 *   Cmd/Ctrl+K -> Command Palette
 *   Cmd/Ctrl+, -> Settings
 *   Cmd/Ctrl+N -> New Post (when not typing in a field)
 *   Cmd/Ctrl+1..5 -> Switch primary views (Home, Notifications, Messages, Explore, Groups)
 */

export interface DesktopShortcutHandlers {
  openCommandPalette: () => void
  openSettings: () => void
  openCompose: () => void
  navigate: (path: string) => void
}

const ROUTE_BY_DIGIT: Record<string, string> = {
  '1': '/',
  '2': '/notifications',
  '3': '/messages',
  '4': '/explore',
  '5': '/groups',
}

function isEditableElement(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

export function matchDesktopShortcut(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'defaultPrevented' | 'target'>,
): { action: 'cmdk' | 'settings' | 'compose' | 'navigate'; path?: string } | null {
  if (e.defaultPrevented || e.altKey) return null
  const mod = e.metaKey || e.ctrlKey
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key

  if (mod && !e.shiftKey && key === 'k') {
    return { action: 'cmdk' }
  }
  if (mod && !e.shiftKey && key === ',') {
    return { action: 'settings' }
  }
  if (mod && !e.shiftKey && key === 'n' && !isEditableElement(e.target)) {
    return { action: 'compose' }
  }
  if (mod && !e.shiftKey && ROUTE_BY_DIGIT[key] && !isEditableElement(e.target)) {
    return { action: 'navigate', path: ROUTE_BY_DIGIT[key] }
  }
  return null
}

export function useDesktopShortcuts(handlers: DesktopShortcutHandlers) {
  const onKeydown = (e: KeyboardEvent) => {
    const match = matchDesktopShortcut(e)
    if (!match) return
    e.preventDefault()
    switch (match.action) {
      case 'cmdk':
        handlers.openCommandPalette()
        break
      case 'settings':
        handlers.openSettings()
        break
      case 'compose':
        handlers.openCompose()
        break
      case 'navigate':
        if (match.path) handlers.navigate(match.path)
        break
    }
  }

  const onMenuAction = (e: Event) => {
    const detail = (e as CustomEvent<string>).detail
    if (detail === 'cmdk') handlers.openCommandPalette()
    else if (detail === 'settings') handlers.openSettings()
    else if (detail === 'compose') handlers.openCompose()
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('loomspace:menu-action', onMenuAction)
  })
  onUnmounted(() => {
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('loomspace:menu-action', onMenuAction)
  })
}
