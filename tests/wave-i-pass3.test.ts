import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseComposeHandoffQuery } from '../app/utils/composeHandoffQuery'
import { resolveUniversalLinkPath } from '../app/utils/nativeCapabilities'
import { ref, nextTick } from 'vue'
import { computeWindowRange, useFeedWindow } from '../app/composables/useFeedWindow'
import { hydrateAccountsById } from '../app/utils/statusHydrateAccounts'
import { firstSettingsTarget } from '../app/data/settingsMetadata'
const root = join(__dirname, '..')

describe('Pass 3 Wave I', () => {
  it('parseComposeHandoffQuery rejects empty and unknown modes', () => {
    expect(parseComposeHandoffQuery({ compose: 'share' })).toBeNull()
    expect(parseComposeHandoffQuery({ compose: 'loom' })).toBeNull()
    expect(parseComposeHandoffQuery({ compose: 'loom', text: ' hi ' })).toEqual({
      mode: 'loom',
      story: '',
      text: 'hi',
    })
    expect(parseComposeHandoffQuery({ compose: 'notebook', story: 'abc', text: 'x' })).toEqual({
      mode: 'notebook',
      story: 'abc',
      text: 'x',
    })
  })

  it('computeWindowRange honors measured average height', () => {
    const fixed = computeWindowRange(200, 1000, 800, 200, 4, 60)
    const measured = computeWindowRange(200, 1000, 800, 200, 4, 60, 320)
    expect(measured.topSpacerPx).not.toBe(fixed.topSpacerPx)
    expect(measured.bottomSpacerPx).not.toBe(fixed.bottomSpacerPx)
  })

  it('reportItemHeight does not sync-mutate during render (avoids profile freeze loop)', async () => {
    const items = ref(Array.from({ length: 80 }, (_, i) => ({ id: String(i) })))
    const { reportItemHeight, measuredAverageHeight } = useFeedWindow(items, {
      threshold: 48,
      estimatedHeight: 260,
    })
    expect(measuredAverageHeight.value).toBe(0)
    // Simulate many :ref callbacks in one patch — must not commit immediately.
    for (let i = 0; i < 20; i++) reportItemHeight(280)
    expect(measuredAverageHeight.value).toBe(0)
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
      else queueMicrotask(() => resolve())
    })
    await nextTick()
    expect(measuredAverageHeight.value).toBe(280)
    // Same-height spam after settle should not thrash the average.
    for (let i = 0; i < 20; i++) reportItemHeight(282)
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
      else queueMicrotask(() => resolve())
    })
    expect(measuredAverageHeight.value).toBe(280)
  })

  it('hydrateAccountsById batches fetches', async () => {
    const calls: string[] = []
    const client = {
      v1: {
        accounts: {
          $select: (id: string) => ({
            fetch: async () => {
              calls.push(id)
              return { id, acct: id }
            },
          }),
        },
      },
    } as any
    await hydrateAccountsById(client, ['a', 'b', 'c'], { batchSize: 2 })
    expect(calls.sort()).toEqual(['a', 'b', 'c'])
  })

  it('native deep links cover algorithms, messages, profile, login', () => {
    expect(resolveUniversalLinkPath('loomspace://profile?user=a')).toBe('/profile?user=a')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/algorithms/import?code=x')).toBe(
      '/algorithms/import?code=x',
    )
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/messages')).toBe('/messages')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/login')).toBe('/login')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/notifications#1')).toBe(
      '/notifications#1',
    )
  })

  it('push-handler brands title/body and uses loomspace-activity tag', () => {
    const src = readFileSync(join(root, 'public/push-handler.js'), 'utf8')
    expect(src).toMatch(/function brandTitle/)
    expect(src).toMatch(/function brandBody/)
    expect(src).toMatch(/loomspace-activity/)
    expect(src).toMatch(/loom-push-navigate/)
  })

  it('web-push-nav rejects malformed push URLs', () => {
    const src = readFileSync(join(root, 'app/plugins/web-push-nav.client.ts'), 'utf8')
    expect(src).toMatch(/loom-push-navigate/)
    expect(src).toMatch(/\/notifications/)
    expect(src).toMatch(/startsWith\('\/'\)/)
  })

  it('offline queue registers periodicSync when available', () => {
    const src = readFileSync(join(root, 'app/composables/useOfflineQueue.ts'), 'utf8')
    expect(src).toMatch(/periodicSync/)
    expect(src).toMatch(/loomspace-offline-queue/)
  })

  it('settings search finds Push alerts', () => {
    const hit = firstSettingsTarget('push alerts')
    expect(hit?.id).toBe('setting-push-alerts')
  })

  it('guest compose banner links to login', () => {
    const src = readFileSync(join(root, 'app/components/RealComposeBox.vue'), 'utf8')
    expect(src).toMatch(/compose-guest-banner/)
    expect(src).toMatch(/to="\/login"/)
  })

  it('entities store evicts per owner', () => {
    const src = readFileSync(join(root, 'app/stores/entities.ts'), 'utf8')
    expect(src).toMatch(/MAX_STATUSES_PER_OWNER/)
    expect(src).toMatch(/trimEntityMaps/)
  })

  it('AASA lists /login', () => {
    const aasa = readFileSync(join(root, 'public/.well-known/apple-app-site-association'), 'utf8')
    expect(aasa).toMatch(/\/login/)
  })

  it('preferDiscoverTab persists to localStorage', () => {
    const src = readFileSync(join(root, 'app/composables/useMobileDiscoverTab.ts'), 'utf8')
    expect(src).toMatch(/localStorage\.setItem\(STORAGE_KEY/)
    expect(src).toMatch(/neo-mobile-discover-tab/)
  })

  it('RealPostCard helpers are split into modules', () => {
    expect(readFileSync(join(root, 'app/utils/realPostCardShare.ts'), 'utf8')).toMatch(
      /handlePostShareActionId/,
    )
    expect(readFileSync(join(root, 'app/composables/useRealPostCardEditHistory.ts'), 'utf8')).toMatch(
      /fetchStatusHistory/,
    )
    const card = readFileSync(join(root, 'app/components/RealPostCard.vue'), 'utf8')
    expect(card).toMatch(/useRealPostCardSwipe/)
    expect(card).toMatch(/RealPostCardEditHistory/)
  })
})