import { describe, expect, it, vi } from 'vitest'
import { runViewTransition, supportsViewTransitions } from '~/utils/viewTransition'
import { supportsAnchorPositioning, supportsNativeDialog, supportsPopoverApi } from '~/utils/topLayer'

describe('Subject 12: View Transitions & Top-Layer helpers', () => {
  it('runs updateDom directly in Node/non-VT environments', async () => {
    expect(supportsViewTransitions()).toBe(false)
    const fn = vi.fn()
    await runViewTransition(fn)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('safely detects top-layer capabilities without throwing in Node', () => {
    expect(typeof supportsNativeDialog()).toBe('boolean')
    expect(typeof supportsPopoverApi()).toBe('boolean')
    expect(typeof supportsAnchorPositioning()).toBe('boolean')
  })
})
