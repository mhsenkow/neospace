/**
 * Lightweight versioned IndexedDB cache (`loomspace-cache`) with transparent
 * in-memory fallback for SSR, private browsing, or restricted WebViews.
 *
 * Stores:
 *  - `timelines`: cached feed snapshots for instant cold-boot & offline reading
 *  - `draftMedia`: binary media blobs attached to local drafts / thread segments
 *  - `kv`: durable JSON snapshots (insights, RSS read state, etc.)
 */

export type LoomStoreName = 'timelines' | 'draftMedia' | 'kv'

export interface TimelineSnapshot<T = unknown> {
  key: string
  items: T[]
  updatedAt: number
}

export interface DraftMediaRecord {
  key: string
  draftId: string
  blob: Blob
  name: string
  type: string
  description?: string
  focus?: { x: number; y: number }
  updatedAt: number
}

export interface KvRecord<T = unknown> {
  key: string
  value: T
  updatedAt: number
  expiresAt?: number
}

const DB_NAME = 'loomspace-cache'
const DB_VERSION = 1
const MAX_TIMELINE_SNAPSHOTS = 32
const MAX_DRAFT_MEDIA_RECORDS = 40
const TIMELINE_TTL_MS = 1000 * 60 * 60 * 24 * 3 // 3 days

let dbPromise: Promise<IDBDatabase | null> | null = null
const memoryFallback: Record<LoomStoreName, Map<string, unknown>> = {
  timelines: new Map(),
  draftMedia: new Map(),
  kv: new Map(),
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function'
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('timelines')) {
          db.createObjectStore('timelines', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('draftMedia')) {
          const store = db.createObjectStore('draftMedia', { keyPath: 'key' })
          store.createIndex('draftId', 'draftId', { unique: false })
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

async function idbGet<T>(storeName: LoomStoreName, key: string): Promise<T | null> {
  const db = await openDb()
  if (!db) return (memoryFallback[storeName].get(key) as T | undefined) ?? null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly')
      const req = tx.objectStore(storeName).get(key)
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbPut<T extends { key: string }>(storeName: LoomStoreName, value: T): Promise<void> {
  const db = await openDb()
  if (!db) {
    memoryFallback[storeName].set(value.key, value)
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).put(value)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function idbDelete(storeName: LoomStoreName, key: string): Promise<void> {
  const db = await openDb()
  if (!db) {
    memoryFallback[storeName].delete(key)
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite')
      tx.objectStore(storeName).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function idbGetAll<T>(storeName: LoomStoreName): Promise<T[]> {
  const db = await openDb()
  if (!db) return [...memoryFallback[storeName].values()] as T[]
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly')
      const req = tx.objectStore(storeName).getAll()
      req.onsuccess = () => resolve((req.result as T[]) || [])
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

/** Persist a bounded timeline snapshot (max 60 items per feed, max 32 feeds). */
export async function saveTimelineSnapshot<T>(key: string, items: T[]): Promise<void> {
  if (!key) return
  const snapshot: TimelineSnapshot<T> = {
    key,
    items: items.slice(0, 60),
    updatedAt: Date.now(),
  }
  await idbPut('timelines', snapshot)
  const all = await idbGetAll<TimelineSnapshot>('timelines')
  if (all.length > MAX_TIMELINE_SNAPSHOTS) {
    all.sort((a, b) => a.updatedAt - b.updatedAt)
    const toDrop = all.slice(0, all.length - MAX_TIMELINE_SNAPSHOTS)
    await Promise.all(toDrop.map((entry) => idbDelete('timelines', entry.key)))
  }
}

export async function readTimelineSnapshot<T>(key: string): Promise<T[] | null> {
  if (!key) return null
  const snap = await idbGet<TimelineSnapshot<T>>('timelines', key)
  if (!snap || !Array.isArray(snap.items)) return null
  if (Date.now() - snap.updatedAt > TIMELINE_TTL_MS) {
    void idbDelete('timelines', key)
    return null
  }
  return snap.items
}

async function pruneDraftMediaStore(): Promise<void> {
  const all = await idbGetAll<DraftMediaRecord>('draftMedia')
  if (all.length <= MAX_DRAFT_MEDIA_RECORDS) return
  all.sort((a, b) => a.updatedAt - b.updatedAt)
  const toDrop = all.slice(0, all.length - MAX_DRAFT_MEDIA_RECORDS)
  await Promise.all(toDrop.map((entry) => idbDelete('draftMedia', entry.key)))
}

export async function saveDraftMedia(record: Omit<DraftMediaRecord, 'updatedAt'>): Promise<void> {
  await idbPut('draftMedia', { ...record, updatedAt: Date.now() })
  await pruneDraftMediaStore()
}

export async function listDraftMedia(draftId: string): Promise<DraftMediaRecord[]> {
  const all = await idbGetAll<DraftMediaRecord>('draftMedia')
  return all.filter((r) => r.draftId === draftId).sort((a, b) => a.updatedAt - b.updatedAt)
}

export async function clearDraftMedia(draftId: string): Promise<void> {
  const all = await listDraftMedia(draftId)
  await Promise.all(all.map((r) => idbDelete('draftMedia', r.key)))
}

export async function setKv<T>(key: string, value: T, ttlMs?: number): Promise<void> {
  const now = Date.now()
  await idbPut('kv', {
    key,
    value,
    updatedAt: now,
    ...(ttlMs ? { expiresAt: now + ttlMs } : {}),
  })
}

export async function getKv<T>(key: string): Promise<T | null> {
  const rec = await idbGet<KvRecord<T>>('kv', key)
  if (!rec) return null
  if (rec.expiresAt && Date.now() > rec.expiresAt) {
    void idbDelete('kv', key)
    return null
  }
  return rec.value
}

export async function deleteKv(key: string): Promise<void> {
  await idbDelete('kv', key)
}

export function _resetLoomDbMemoryForTest() {
  memoryFallback.timelines.clear()
  memoryFallback.draftMedia.clear()
  memoryFallback.kv.clear()
  dbPromise = null
}
