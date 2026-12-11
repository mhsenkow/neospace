import { describe, expect, it } from 'vitest'
import {
  blurhashGradient,
  cssPercentToFocus,
  focusToObjectPosition,
} from '~/utils/mediaLoupe'

describe('Subject 6: Media pipeline helpers (blurhash, focal points)', () => {
  it('converts Mastodon focal points to CSS object-position and back', () => {
    expect(focusToObjectPosition({ x: 0, y: 0 })).toBe('50.00% 50.00%')
    expect(focusToObjectPosition({ x: -1, y: 1 })).toBe('0.00% 0.00%')
    expect(focusToObjectPosition({ x: 1, y: -1 })).toBe('100.00% 100.00%')
    expect(focusToObjectPosition(null)).toBeUndefined()

    expect(cssPercentToFocus(50, 50)).toEqual({ x: 0, y: 0 })
    expect(cssPercentToFocus(0, 0)).toEqual({ x: -1, y: 1 })
    expect(cssPercentToFocus(100, 100)).toEqual({ x: 1, y: -1 })
  })

  it('decodes valid Mastodon blurhashes into CSS gradients and ignores invalid strings', () => {
    const grad = blurhashGradient('LEHV6nWB2yk8pyo0adR*.7kCMdnj')
    expect(grad).toMatch(/^linear-gradient\(135deg, rgb\(/)
    expect(blurhashGradient('')).toBeUndefined()
    expect(blurhashGradient('bad')).toBeUndefined()
  })
})
