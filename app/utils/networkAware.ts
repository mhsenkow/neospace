/**
 * Network & visibility helpers shared across polling loops and WebSocket streaming
 * so background tabs, offline clients, and Save-Data / 2G connections stay polite.
 */

type NetworkInfo = {
  saveData?: boolean
  effectiveType?: string
}

function getConnection(): NetworkInfo | undefined {
  if (typeof navigator === 'undefined') return undefined
  return (navigator as Navigator & { connection?: NetworkInfo }).connection
}

export function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine !== false
}

export function isSaveDataEnabled(): boolean {
  const conn = getConnection()
  if (!conn) return false
  return Boolean(
    conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g',
  )
}

export function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden
}

/** True when active network traffic (polling/streaming) is appropriate right now. */
export function shouldPollNow(): boolean {
  return isOnline() && !isDocumentHidden()
}

/** Backoff multiplier for constrained connections (2.5x slower on Save-Data / 2G). */
export function pollingMultiplier(): number {
  return isSaveDataEnabled() ? 2.5 : 1
}
