import { describe, expect, it } from 'vitest'
import { computeWindowRange } from '~/composables/useFeedWindow'
import { filterCollapsedReplies } from '~/utils/threadCollapse'

describe('Subject 10: Feed windowing & thread branch collapse', () => {
  it('returns full range below threshold and bounded overscan window above threshold', () => {
    expect(computeWindowRange(25, 0, 800, 200, 5, 60)).toEqual({
      start: 0,
      end: 25,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
    })

    const w = computeWindowRange(200, 4000, 800, 200, 4, 60)
    // firstVisible = 20, visibleCount = 4 -> start 16, end 28
    expect(w.start).toBe(16)
    expect(w.end).toBe(28)
    expect(w.topSpacerPx).toBe(16 * 200)
    expect(w.bottomSpacerPx).toBe((200 - 28) * 200)
  })

  it('hides descendants of collapsed branches and counts hidden replies', () => {
    const nodes = [
      { id: 'r1', depth: 0 },
      { id: 'r1a', depth: 1 },
      { id: 'r1a1', depth: 2 },
      { id: 'r1b', depth: 1 },
      { id: 'r2', depth: 0 },
    ]
    const { visible, hiddenCounts } = filterCollapsedReplies(nodes, new Set(['r1']))
    expect(visible.map((n) => n.id)).toEqual(['r1', 'r2'])
    expect(hiddenCounts.get('r1')).toBe(3)
  })
})
