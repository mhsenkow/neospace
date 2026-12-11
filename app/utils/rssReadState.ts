/**
 * Persisted RSS read/unread tracking (bounded LRU of 600 item IDs).
 */

const STORAGE_KEY = 'loomspace_rss_read_v1'
const MAX_READ_IDS = 600

let cached: Set<string> | null = null

function load(): Set<string> {
  if (cached) return cached
  cached = new Set<string>()
  if (typeof localStorage === 'undefined') return cached
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const list = raw ? (JSON.parse(raw) as unknown) : []
    if (Array.isArray(list)) {
      for (const id of list.slice(-MAX_READ_IDS)) {
        if (typeof id === 'string') cached.add(id)
      }
    }
  } catch {
    /* ignore */
  }
  return cached
}

function persist(set: Set<string>) {
  if (typeof localStorage === 'undefined') return
  try {
    const arr = [...set]
    const trimmed = arr.length > MAX_READ_IDS ? arr.slice(arr.length - MAX_READ_IDS) : arr
    if (trimmed.length !== arr.length) {
      cached = new Set(trimmed)
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
  } catch {
    /* ignore */
  }
}

export function isRssItemRead(id: string): boolean {
  return load().has(id)
}

export function markRssItemRead(id: string): void {
  if (!id) return
  const set = load()
  if (set.has(id)) return
  set.add(id)
  persist(set)
}

export function markRssItemsRead(ids: readonly string[]): void {
  const set = load()
  let changed = false
  for (const id of ids) {
    if (id && !set.has(id)) {
      set.add(id)
      changed = true
    }
  }
  if (changed) persist(set)
}

export function _resetRssReadCacheForTest() {
  cached = null
}
