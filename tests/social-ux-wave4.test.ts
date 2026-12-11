import { describe, expect, it, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBookmarkFoldersStore } from '~/stores/bookmarkFolders'
import { estimateReadingTime } from '~/composables/useReaderMode'
import { computeRubberBandPull } from '~/composables/usePullToRefresh'

describe('Social UX Wave 4: Bookmark Folders, Reader Mode & Pull-to-Refresh', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('creates, renames, toggles statuses in, and deletes bookmark folders', () => {
    const store = useBookmarkFoldersStore()
    const folder = store.createFolder('Design Inspiration')
    expect(folder).not.toBeNull()
    expect(store.toggleStatusInFolder(folder!.id, 'status-1')).toBe(true)
    expect(store.foldersForStatus('status-1')).toHaveLength(1)
    expect(store.toggleStatusInFolder(folder!.id, 'status-1')).toBe(false)
    expect(store.foldersForStatus('status-1')).toHaveLength(0)

    store.renameFolder(folder!.id, 'Typography')
    expect(store.folders[0]?.name).toBe('Typography')

    store.deleteFolder(folder!.id)
    expect(store.totalFolders).toBe(0)
  })

  it('estimates word count and reading time accurately', () => {
    const words = Array.from({ length: 440 }, () => 'word').join(' ')
    expect(estimateReadingTime(words)).toEqual({ wordCount: 440, readMinutes: 2 })
    expect(estimateReadingTime('short note')).toEqual({ wordCount: 2, readMinutes: 1 })
  })

  it('computes asymptotic rubber-band pull distance bounded below maxPullPx', () => {
    expect(computeRubberBandPull(-10, 100)).toBe(0)
    const small = computeRubberBandPull(40, 100)
    const huge = computeRubberBandPull(1000, 100)
    expect(small).toBeGreaterThan(0)
    expect(huge).toBeGreaterThan(small)
    expect(huge).toBeLessThanOrEqual(100)
  })
})
