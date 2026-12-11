/**
 * Client-side Bookmark Folders layered over Mastodon's flat bookmarks API (X pattern).
 * Persisted locally per device and exportable via Workspace Backup.
 */
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export interface BookmarkFolder {
  id: string
  name: string
  statusIds: string[]
  createdAt: number
}

const STORAGE_KEY = 'loomspace-bookmark-folders-v1'

function loadFolders(): BookmarkFolder[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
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

function saveFolders(list: BookmarkFolder[]) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 40)))
  } catch {
    /* ignore quota */
  }
}

export const useBookmarkFoldersStore = defineStore('bookmarkFolders', () => {
  const folders = ref<BookmarkFolder[]>(loadFolders())

  const persist = () => saveFolders(folders.value)

  function createFolder(name: string): BookmarkFolder | null {
    const clean = name.trim().slice(0, 48)
    if (!clean) return null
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

  function toggleStatusInFolder(folderId: string, statusId: string): boolean {
    let added = false
    folders.value = folders.value.map((f) => {
      if (f.id !== folderId) return f
      const exists = f.statusIds.includes(statusId)
      if (exists) {
        return { ...f, statusIds: f.statusIds.filter((s) => s !== statusId) }
      }
      added = true
      return { ...f, statusIds: [statusId, ...f.statusIds].slice(0, 500) }
    })
    persist()
    return added
  }

  function foldersForStatus(statusId: string): BookmarkFolder[] {
    return folders.value.filter((f) => f.statusIds.includes(statusId))
  }

  const totalFolders = computed(() => folders.value.length)

  return {
    folders,
    totalFolders,
    createFolder,
    renameFolder,
    deleteFolder,
    toggleStatusInFolder,
    foldersForStatus,
  }
})
