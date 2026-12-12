/**
 * Client-side Bookmark Folders layered over Mastodon's flat bookmarks API (X pattern).
 * Persisted locally per account on this device and exportable via Workspace Backup.
 */
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useInstancesStore } from '~/stores/instances'

export interface BookmarkFolder {
  id: string
  name: string
  statusIds: string[]
  createdAt: number
}

export const BOOKMARK_FOLDERS_STORAGE_BASE = 'loomspace-bookmark-folders-v1'
/** Cap total saved post ids across all folders on this device (quota safety). */
const MAX_TOTAL_FOLDER_STATUS_IDS = 2500
const MAX_IDS_PER_FOLDER = 500

function storageKeyFor(accountId: string | null | undefined): string {
  return accountId ? `${BOOKMARK_FOLDERS_STORAGE_BASE}:${accountId}` : BOOKMARK_FOLDERS_STORAGE_BASE
}

function loadFolders(key: string): BookmarkFolder[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (f): f is BookmarkFolder =>
        Boolean(f && typeof f.id === 'string' && typeof f.name === 'string' && Array.isArray(f.statusIds)),
    )
  } catch {
    return []
  }
}

function totalFolderStatusIds(list: BookmarkFolder[]): number {
  return list.reduce((n, f) => n + f.statusIds.length, 0)
}

function saveFolders(key: string, list: BookmarkFolder[]) {
  if (typeof localStorage === 'undefined') return true
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, 40)))
    return true
  } catch (e) {
    void import('~/utils/storageQuota').then(({ notifyStorageWriteFailure }) =>
      notifyStorageWriteFailure('bookmark folders', e),
    )
    return false
  }
}

function migrateLegacyFoldersToAccount(accountId: string) {
  if (typeof localStorage === 'undefined') return
  const scoped = storageKeyFor(accountId)
  if (localStorage.getItem(scoped)) return
  const legacy = localStorage.getItem(BOOKMARK_FOLDERS_STORAGE_BASE)
  if (!legacy) return
  try {
    localStorage.setItem(scoped, legacy)
    localStorage.removeItem(BOOKMARK_FOLDERS_STORAGE_BASE)
  } catch {
    /* ignore */
  }
}

/** Drop one account's folders when they sign out of this device */
export function purgeBookmarkFolders(accountId: string) {
  if (typeof localStorage === 'undefined' || !accountId) return
  try {
    localStorage.removeItem(storageKeyFor(accountId))
  } catch {
    /* ignore */
  }
}

export const useBookmarkFoldersStore = defineStore('bookmarkFolders', () => {
  const instancesStore = useInstancesStore()
  const folders = ref<BookmarkFolder[]>([])
  let persistKey = storageKeyFor(null)

  const loadForActiveAccount = () => {
    const accountId = instancesStore.activeAccountId
    if (accountId) migrateLegacyFoldersToAccount(accountId)
    persistKey = storageKeyFor(accountId)
    folders.value = loadFolders(persistKey)
  }

  const persist = () => saveFolders(persistKey, folders.value)

  if (import.meta.client) {
    watch(() => instancesStore.activeAccountId, loadForActiveAccount, { immediate: true })
  }

  function createFolder(name: string): BookmarkFolder | null {
    const clean = name.trim().slice(0, 48)
    if (!clean) return null
    if (folders.value.length >= 40) return null
    const row: BookmarkFolder = {
      id: `bf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      statusIds: [],
      createdAt: Date.now(),
    }
    folders.value = [...folders.value, row]
    persist()
    return row
  }

  function renameFolder(id: string, name: string) {
    const clean = name.trim().slice(0, 48)
    if (!clean) return
    folders.value = folders.value.map((f) => (f.id === id ? { ...f, name: clean } : f))
    persist()
  }

  function deleteFolder(id: string) {
    folders.value = folders.value.filter((f) => f.id !== id)
    persist()
  }

  function restoreFolder(folder: BookmarkFolder) {
    if (folders.value.some((f) => f.id === folder.id)) return
    if (folders.value.length >= 40) return
    folders.value = [...folders.value, { ...folder, statusIds: [...folder.statusIds] }].sort(
      (a, b) => a.createdAt - b.createdAt,
    )
    persist()
  }

  /** Drop folder entries for posts that are no longer bookmarked on this device. */
  function pruneStatusIds(validIds: ReadonlySet<string>) {
    if (!validIds.size) return
    let changed = false
    folders.value = folders.value.map((f) => {
      const statusIds = f.statusIds.filter((id) => validIds.has(id))
      if (statusIds.length === f.statusIds.length) return f
      changed = true
      return { ...f, statusIds }
    })
    if (changed) persist()
  }

  /** `added` | `removed`, or `null` when the global cap blocked an add */
  function toggleStatusInFolder(
    folderId: string,
    statusId: string,
  ): boolean | null {
    let result: boolean | null = false
    folders.value = folders.value.map((f) => {
      if (f.id !== folderId) return f
      const exists = f.statusIds.includes(statusId)
      if (exists) {
        result = false
        return { ...f, statusIds: f.statusIds.filter((s) => s !== statusId) }
      }
      if (totalFolderStatusIds(folders.value) >= MAX_TOTAL_FOLDER_STATUS_IDS) {
        result = null
        return f
      }
      result = true
      return { ...f, statusIds: [statusId, ...f.statusIds].slice(0, MAX_IDS_PER_FOLDER) }
    })
    if (result !== null) persist()
    return result
  }

  function foldersForStatus(statusId: string): BookmarkFolder[] {
    return folders.value.filter((f) => f.statusIds.includes(statusId))
  }

  const totalFolders = computed(() => folders.value.length)

  function reloadFromStorage() {
    loadForActiveAccount()
  }

  return {
    folders,
    totalFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    restoreFolder,
    pruneStatusIds,
    toggleStatusInFolder,
    foldersForStatus,
    reloadFromStorage,
  }
})