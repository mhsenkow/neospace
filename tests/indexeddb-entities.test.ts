import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { mastodon } from 'masto'
import {
  _resetLoomDbMemoryForTest,
  clearDraftMedia,
  deleteKv,
  getKv,
  listDraftMedia,
  readTimelineSnapshot,
  saveDraftMedia,
  saveTimelineSnapshot,
  setKv,
} from '~/utils/loomDb'
import { useEntitiesStore } from '~/stores/entities'

describe('Subject 3: IndexedDB durable cache & normalized entity store', () => {
  beforeEach(() => {
    _resetLoomDbMemoryForTest()
    setActivePinia(createPinia())
  })

  it('saves, reads, and caps timeline snapshots in loomDb', async () => {
    await saveTimelineSnapshot('home:acc1', [{ id: '1' }, { id: '2' }])
    const loaded = await readTimelineSnapshot<{ id: string }>('home:acc1')
    expect(loaded).toEqual([{ id: '1' }, { id: '2' }])

    // Cap at 60 items per snapshot
    const big = Array.from({ length: 80 }, (_, i) => ({ id: String(i) }))
    await saveTimelineSnapshot('home:big', big)
    const trimmed = await readTimelineSnapshot<{ id: string }>('home:big')
    expect(trimmed).toHaveLength(60)
  })

  it('stores and clears draft media blobs and expiring KV entries', async () => {
    const blob = new Blob(['hello'], { type: 'text/plain' })
    await saveDraftMedia({
      key: 'draft-1:0',
      draftId: 'draft-1',
      blob,
      name: 'note.txt',
      type: 'text/plain',
      description: 'alt',
      focus: { x: 0.2, y: -0.4 },
    })
    const items = await listDraftMedia('draft-1')
    expect(items).toHaveLength(1)
    expect(items[0]?.focus).toEqual({ x: 0.2, y: -0.4 })

    await clearDraftMedia('draft-1')
    expect(await listDraftMedia('draft-1')).toHaveLength(0)

    await setKv('pref:test', { ok: true }, 60_000)
    expect(await getKv<{ ok: boolean }>('pref:test')).toEqual({ ok: true })
    await deleteKv('pref:test')
    expect(await getKv('pref:test')).toBeNull()
  })

  it('maintains account-scoped normalized statuses and optimistic patches', () => {
    const store = useEntitiesStore()
    const status = {
      id: '100',
      favourited: false,
      favouritesCount: 2,
      reblogged: false,
      reblogsCount: 0,
    } as unknown as mastodon.v1.Status

    store.upsertStatus('acc1', status)
    store.patchStatus('acc1', '100', { favourited: true, favouritesCount: 3 })

    expect(store.getStatus('acc1', '100')?.favourited).toBe(true)
    expect(store.getStatus('acc1', '100')?.favouritesCount).toBe(3)
    expect(store.getStatus('acc2', '100')).toBeNull()

    store.clearForAccount('acc1')
    expect(store.getStatus('acc1', '100')).toBeNull()
    expect(store.getPatch('acc1', '100')).toBeNull()
  })
})
