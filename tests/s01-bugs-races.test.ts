import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isPermanentQueueError } from '~/composables/useOfflineQueue'

describe('Subject 1 regression checks', () => {
  it('prepaint.js does not leak LEGACY_THEME keys into uiFontStacks and sets --neo-font-family-mono', () => {
    const src = readFileSync(resolve('public/boot/prepaint.js'), 'utf8')
    const stackMatch = src.match(/var uiFontStacks = (\{[^\n]+\})/)
    expect(stackMatch).toBeTruthy()
    const uiFontStacks = JSON.parse(stackMatch![1]) as Record<string, string>
    expect(uiFontStacks).not.toHaveProperty('hc')
    expect(uiFontStacks).not.toHaveProperty('electric')
    expect(uiFontStacks).not.toHaveProperty('forest')
    expect(uiFontStacks).not.toHaveProperty('auto')
    expect(uiFontStacks).toHaveProperty('braun')
    expect(src).toContain('--neo-font-family-mono')
  })

  it('classifies permanent HTTP errors in offline queue', () => {
    expect(isPermanentQueueError({ statusCode: 401 })).toBe(true)
    expect(isPermanentQueueError({ status: 404 })).toBe(true)
    expect(isPermanentQueueError({ response: { status: 422 } })).toBe(true)
    expect(isPermanentQueueError({ statusCode: 503 })).toBe(false)
    expect(isPermanentQueueError(new TypeError('Failed to fetch'))).toBe(false)
  })

  it('useTimelineColumn watches listId and rssUrl identity fields', () => {
    const src = readFileSync(resolve('app/composables/useTimelineColumn.ts'), 'utf8')
    expect(src).toContain('column.value.listId')
    expect(src).toContain('column.value.rssUrl')
  })

  it('useOfflineQueue deduplicates per toggle family without wiping like when queuing boost', async () => {
    const { ref } = await import('vue')
    const storeMap = new Map<string, ReturnType<typeof ref>>()
    vi.stubGlobal('useState', <T>(key: string, init: () => T) => {
      if (!storeMap.has(key)) storeMap.set(key, ref(init()))
      return storeMap.get(key)!
    })
    const { useOfflineQueue, _resetOfflineQueueForTest } = await import('~/composables/useOfflineQueue')
    _resetOfflineQueueForTest()
    const q = useOfflineQueue()
    q.clear()
    q.enqueue({ kind: 'favourite', statusId: '42', instanceId: 'acc1' })
    q.enqueue({ kind: 'reblog', statusId: '42', instanceId: 'acc1' })
    q.enqueue({ kind: 'bookmark', statusId: '42', instanceId: 'acc1' })
    expect(q.items.value.map((i) => i.kind).sort()).toEqual(['bookmark', 'favourite', 'reblog'])
    // Replacing favourite with unfavourite replaces only the favourite family
    q.enqueue({ kind: 'unfavourite', statusId: '42', instanceId: 'acc1' })
    expect(q.items.value.map((i) => i.kind).sort()).toEqual(['bookmark', 'reblog', 'unfavourite'])
    vi.unstubAllGlobals()
  })
})
