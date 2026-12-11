/**
 * PWA App Badging API helper (`navigator.setAppBadge` / `clearAppBadge`).
 * Gracefully no-ops on unsupported platforms and clamps negative/non-finite counts.
 */

type BadgingNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}

export async function syncAppBadge(unreadCount: number): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as BadgingNavigator
  const safe = Number.isFinite(unreadCount) ? Math.max(0, Math.floor(unreadCount)) : 0
  try {
    if (safe > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(safe)
      return true
    }
    if (safe === 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge()
      return true
    }
    return false
  } catch {
    return false
  }
}
