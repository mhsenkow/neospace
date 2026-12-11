import { describe, expect, it } from 'vitest'
import { detectServerCapabilities } from '~/utils/serverCapabilities'
import { mapInstanceConfig } from '~/utils/instanceInfo'

describe('Subject 7: Fork-aware formatting & thread composer capabilities', () => {
  it('detects markdown formatting support on GoToSocial, Akkoma, and Pleroma', () => {
    expect(detectServerCapabilities({ version: '0.17.0 (compatible; GoToSocial)' }).markdownFormatting).toBe('yes')
    expect(detectServerCapabilities({ version: '2.7.2 (compatible; Akkoma 3.13)' }).markdownFormatting).toBe('yes')
    expect(detectServerCapabilities({ version: '2.7.2 (compatible; Pleroma 2.6)' }).markdownFormatting).toBe('yes')
    expect(detectServerCapabilities({ version: '4.3.0', sourceUrl: 'https://github.com/mastodon/mastodon' }).markdownFormatting).toBe('no')
  })

  it('falls back to legacy v1 max_toot_chars when v2 configuration omits maxCharacters', () => {
    const info = mapInstanceConfig({
      title: 'Akkoma Server',
      version: '2.7.2 (compatible; Akkoma 3.13)',
      max_toot_chars: 5000,
    })
    expect(info.maxCharacters).toBe(5000)
  })
})
