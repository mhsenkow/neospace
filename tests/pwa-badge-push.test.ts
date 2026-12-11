import { describe, expect, it, vi } from 'vitest'
import { syncAppBadge } from '~/utils/appBadge'

describe('Subject 17: PWA App Badging API', () => {
  it('calls setAppBadge for positive unread counts and clearAppBadge for zero', async () => {
    const setAppBadge = vi.fn(async () => {})
    const clearAppBadge = vi.fn(async () => {})
    vi.stubGlobal('navigator', { setAppBadge, clearAppBadge })

    expect(await syncAppBadge(5)).toBe(true)
    expect(setAppBadge).toHaveBeenCalledWith(5)

    expect(await syncAppBadge(0)).toBe(true)
    expect(clearAppBadge).toHaveBeenCalledTimes(1)

    expect(await syncAppBadge(-3)).toBe(true)
    expect(clearAppBadge).toHaveBeenCalledTimes(2)

    vi.unstubAllGlobals()
  })
})
