import { describe, expect, it } from 'vitest'
import { resolveUniversalLinkPath } from '~/utils/nativeCapabilities'

describe('Subject 18: Capacitor iOS Universal Links & Native Capabilities', () => {
  it('resolves HTTPS Universal Links and loomspace:// custom scheme deep links', () => {
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/status/12345?from=push')).toBe(
      '/status/12345?from=push',
    )
    expect(resolveUniversalLinkPath('loomspace://groups/design')).toBe('/groups/design')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/packs/import?code=abc')).toBe(
      '/packs/import?code=abc',
    )
    expect(resolveUniversalLinkPath('javascript:alert(1)')).toBeNull()
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/unknown/path')).toBeNull()
    expect(resolveUniversalLinkPath('loomspace://messages')).toBe('/messages')
    expect(resolveUniversalLinkPath('loomspace://profile?user=alice')).toBe('/profile?user=alice')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/algorithms/foo')).toBe('/algorithms/foo')
    expect(resolveUniversalLinkPath('https://neospace.ibm.io/notifications#abc')).toBe(
      '/notifications#abc',
    )
  })
})
