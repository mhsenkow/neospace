import { describe, expect, it } from 'vitest'
import { createRaceGuard } from '../app/composables/useRace'
import {
  remapAlgorithmSourceForGuest,
  remapColumnForGuest,
  remapPackForGuest,
  remapRecipeForGuest,
} from '../app/utils/importGuest'
import type { FeedPack } from '../app/utils/packs'

describe('Wave F: guest import remaps', () => {
  it('remaps home algorithms and pack columns to federated for guests', () => {
    expect(remapAlgorithmSourceForGuest('home', false)).toBe('federated')
    expect(remapAlgorithmSourceForGuest('home', true)).toBe('home')
    expect(remapRecipeForGuest({ source: 'home' } as never, false).source).toBe('federated')
    const col = remapColumnForGuest({ feedType: 'home', id: '1', viewMode: 'flow' } as never, false)
    expect(col.feedType).toBe('federated')
    const pack: FeedPack = {
      id: 'p',
      name: 'Test',
      columns: [{ id: '1', feedType: 'home', viewMode: 'flow' }],
      updatedAt: 1,
    }
    const guest = remapPackForGuest(pack, false)
    expect(guest.columns[0]!.feedType).toBe('federated')
  })
})

describe('Wave F: login race guard', () => {
  it('stale login attempts do not stay current', () => {
    const race = createRaceGuard()
    const first = race.next()
    const second = race.next()
    expect(first.isCurrent()).toBe(false)
    expect(second.isCurrent()).toBe(true)
  })
})