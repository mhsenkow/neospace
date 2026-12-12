/**
 * Detect localStorage / IDB quota failures and surface a consistent toast.
 */
import { useToastStore } from '~/stores/toast'

export function isStorageQuotaError(err: unknown): boolean {
  if (err == null) return true
  if (err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22)) {
    return true
  }
  const msg = err instanceof Error ? err.message : String(err)
  return /quota|exceeded|storage full|disk full/i.test(msg)
}

export function storageQuotaMessage(scope: string): string {
  return `Couldn’t save ${scope} — browser storage is full. Free space or clear old data.`
}

/** Show a user-visible toast when a persist/write failed (quota vs generic). */
export function notifyStorageWriteFailure(scope: string, err?: unknown) {
  if (!import.meta.client) return
  const message = isStorageQuotaError(err)
    ? storageQuotaMessage(scope)
    : `Couldn’t save ${scope} on this device.`
  useToastStore().show({ message, kind: 'error', duration: 5200 })
}