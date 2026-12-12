/**
 * Tiny offline outbox for likes (and later posts). Flushes when back online.
 */
import { useInstancesStore } from '~/stores/instances'
import { logWarn } from '~/utils/log'

export type OfflineQueueItem = {
  id: string
  kind:
    | 'favourite'
    | 'unfavourite'
    | 'reblog'
    | 'unreblog'
    | 'bookmark'
    | 'unbookmark'
    | 'status'
  statusId: string
  instanceId: string
  createdAt: number
  /** Retry counter for transient errors */
  attempts?: number
  /** Stable idempotency key for status creation */
  idempotencyKey?: string
  /** Text post or reply queued while offline */
  text?: string
  inReplyToId?: string
  visibility?: 'public' | 'unlisted' | 'private' | 'direct'
  spoilerText?: string
  language?: string
}

const STORAGE_KEY = 'neo-offline-queue-v1'
const MAX_RETRY_ATTEMPTS = 3

let onlineListenerBound = false
let hydratedOnce = false

function toggleFamily(kind: OfflineQueueItem['kind']): 'favourite' | 'reblog' | 'bookmark' | null {
  if (kind === 'favourite' || kind === 'unfavourite') return 'favourite'
  if (kind === 'reblog' || kind === 'unreblog') return 'reblog'
  if (kind === 'bookmark' || kind === 'unbookmark') return 'bookmark'
  return null
}

/** Permanent client/auth/not-found errors shouldn't retry forever on reconnect. */
export function isPermanentQueueError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null
      ? Number(
          (err as { statusCode?: number; status?: number; response?: { status?: number } })
            .statusCode ??
            (err as { status?: number }).status ??
            (err as { response?: { status?: number } }).response?.status ??
            0,
        )
      : 0
  return status === 400 || status === 401 || status === 403 || status === 404 || status === 410 || status === 422
}

function readQueue(): OfflineQueueItem[] {
  if (!import.meta.client) return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as OfflineQueueItem[]
    return Array.isArray(parsed) ? parsed.slice(0, 40) : []
  } catch {
    return []
  }
}

function writeQueue(items: OfflineQueueItem[]) {
  if (!import.meta.client) return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 40)))
  } catch {
    /* ignore */
  }
}

/** Drop queued actions for one account when they sign out. */
export function pruneOfflineQueueForInstance(instanceId: string) {
  if (!instanceId || !import.meta.client) return
  const next = readQueue().filter((i) => i.instanceId !== instanceId)
  writeQueue(next)
}

export function _resetOfflineQueueForTest() {
  onlineListenerBound = false
  hydratedOnce = false
}

export function useOfflineQueue() {
  const items = useState<OfflineQueueItem[]>('neo-offline-queue', () => [])
  const flushing = useState('neo-offline-queue-flushing', () => false)

  const hydrate = () => {
    items.value = readQueue()
  }

  const enqueue = (item: Omit<OfflineQueueItem, 'id' | 'createdAt'>) => {
    const row: OfflineQueueItem = {
      ...item,
      id: `${item.kind}:${item.statusId}:${Date.now()}`,
      createdAt: Date.now(),
      attempts: 0,
      ...(item.kind === 'status' && !item.idempotencyKey
        ? {
            idempotencyKey:
              typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `neo-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          }
        : {}),
    }
    // One pending toggle per family (like vs boost vs bookmark) per post.
    const family = toggleFamily(item.kind)
    const next = items.value.filter((i) => {
      if (!family || toggleFamily(i.kind) !== family) return true
      return !(i.statusId === item.statusId && i.instanceId === item.instanceId)
    })
    next.push(row)
    items.value = next
    writeQueue(next)
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          const syncReg = reg as ServiceWorkerRegistration & {
            sync?: { register: (tag: string) => Promise<void> }
            periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> }
          }
          const jobs = [syncReg.sync?.register('loomspace-offline-queue')]
          // Best-effort: periodic sync can nudge a flush when the PWA is installed
          // and the browser grants permission — still requires eventual client wake.
          if (syncReg.periodicSync) {
            jobs.push(
              syncReg.periodicSync
                .register('loomspace-offline-queue', { minInterval: 12 * 60 * 60 * 1000 })
                .catch(() => undefined),
            )
          }
          return Promise.all(jobs)
        })
        .catch(() => {})
    }
    return row
  }

  const remove = (id: string) => {
    const next = items.value.filter((i) => i.id !== id)
    items.value = next
    writeQueue(next)
  }

  const clear = () => {
    items.value = []
    writeQueue([])
  }

  const flush = async () => {
    if (!import.meta.client || flushing.value || !navigator.onLine) return
    if (!items.value.length) return
    flushing.value = true
    const instances = useInstancesStore()
    const remaining: OfflineQueueItem[] = []
    try {
      for (const item of items.value) {
        try {
          const client = instances.getClient(item.instanceId)
          if (item.kind === 'favourite') {
            await client.v1.statuses.$select(item.statusId).favourite()
          } else if (item.kind === 'unfavourite') {
            await client.v1.statuses.$select(item.statusId).unfavourite()
          } else if (item.kind === 'reblog') {
            await client.v1.statuses.$select(item.statusId).reblog()
          } else if (item.kind === 'unreblog') {
            await client.v1.statuses.$select(item.statusId).unreblog()
          } else if (item.kind === 'bookmark') {
            await client.v1.statuses.$select(item.statusId).bookmark()
          } else if (item.kind === 'unbookmark') {
            await client.v1.statuses.$select(item.statusId).unbookmark()
          } else if (item.kind === 'status') {
            await client.v1.statuses.create(
              {
                status: item.text || '',
                inReplyToId: item.inReplyToId,
                visibility: item.visibility,
                spoilerText: item.spoilerText || undefined,
                language: item.language || undefined,
              },
              item.idempotencyKey
                ? { requestInit: { headers: { 'Idempotency-Key': item.idempotencyKey } } }
                : undefined,
            )
          }
        } catch (e) {
          logWarn('offline queue item failed', e)
          const attempts = (item.attempts ?? 0) + 1
          if (!isPermanentQueueError(e) && attempts < MAX_RETRY_ATTEMPTS) {
            remaining.push({ ...item, attempts })
          }
        }
      }
      items.value = remaining
      writeQueue(remaining)
    } finally {
      flushing.value = false
    }
  }

  if (import.meta.client) {
    if (!hydratedOnce) {
      hydratedOnce = true
      hydrate()
    }
    if (!onlineListenerBound) {
      onlineListenerBound = true
      window.addEventListener('online', () => {
        void flush()
      })
    }
    if (navigator.onLine && items.value.length) void flush()
  }

  return { items, enqueue, remove, clear, flush, hydrate, flushing }
}
