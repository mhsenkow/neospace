import { describe, it, expect, beforeEach, vi } from 'vitest'
import { buildPostShareActions } from '../app/utils/postShareActions'
import { computeRubberBandPull } from '../app/composables/usePullToRefresh'
import { computeWindowRange } from '../app/composables/useFeedWindow'
import { buildWorkspaceBackup, WORKSPACE_BACKUP_VERSION } from '../app/utils/workspaceBackup'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memory.set(k, v)
  },
  removeItem: (k: string) => {
    memory.delete(k)
  },
  clear: () => memory.clear(),
  key: (i: number) => [...memory.keys()][i] ?? null,
  get length() {
    return memory.size
  },
})

describe('100-item holistic pass regressions', () => {
  beforeEach(() => {
    memory.clear()
  })

  it('buildPostShareActions keeps Reader + folder toggles for bookmarked RSS-length posts', () => {
    const items = buildPostShareActions({
      hasSystemShare: false,
      canInteract: true,
      canQuote: true,
      isRssItem: false,
      plainTextLength: 600,
      hasStatusUrl: true,
      isBookmarked: true,
      folders: [{ id: 'a', name: 'Later', containsStatus: false }],
    })
    expect(items.some((i) => i.id === 'reader')).toBe(true)
    expect(items.some((i) => i.id === 'folder:a')).toBe(true)
  })

  it('pull-to-refresh rubber-band stays within maxPullPx', () => {
    expect(computeRubberBandPull(-10, 108)).toBe(0)
    expect(computeRubberBandPull(40, 108)).toBeGreaterThan(0)
    expect(computeRubberBandPull(400, 108)).toBeLessThanOrEqual(108)
  })

  it('feed windowing collapses when under threshold', () => {
    const small = computeWindowRange(20, 0, 900, 240, 8, 60)
    expect(small.start).toBe(0)
    expect(small.end).toBe(20)
    expect(small.topSpacerPx).toBe(0)

    const large = computeWindowRange(200, 2400, 900, 240, 8, 60)
    expect(large.start).toBeGreaterThan(0)
    expect(large.end).toBeLessThan(200)
    expect(large.topSpacerPx).toBe(large.start * 240)
  })

  it('workspace backup includes bookmarkFolders key and version >= 2', () => {
    localStorage.setItem(
      'loomspace-bookmark-folders-v1',
      JSON.stringify([{ id: 'bf_1', name: 'Design', statusIds: ['1'], createdAt: 1 }]),
    )
    const backup = buildWorkspaceBackup()
    expect(WORKSPACE_BACKUP_VERSION).toBeGreaterThanOrEqual(2)
    expect(backup.bookmarkFolders).toBeTruthy()
  })
})
