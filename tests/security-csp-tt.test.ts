import { describe, expect, it, vi } from 'vitest'
import { isAllowedTrustedScriptUrl } from '~/utils/trustedTypes'
import { onRequestGet } from '../functions/api/rss'

describe('Subject 16: Trusted Types allowlist & strict /api/rss origin checks', () => {
  it('allows same-origin and Cloudflare Turnstile script URLs, blocks external & dangerous schemes', () => {
    const origin = 'https://neospace.ibm.io'
    expect(isAllowedTrustedScriptUrl('/_nuxt/entry.js', origin)).toBe(true)
    expect(isAllowedTrustedScriptUrl('https://neospace.ibm.io/sw.js', origin)).toBe(true)
    expect(isAllowedTrustedScriptUrl('https://challenges.cloudflare.com/turnstile/v0/api.js', origin)).toBe(true)
    expect(isAllowedTrustedScriptUrl('https://evil.example/payload.js', origin)).toBe(false)
    expect(isAllowedTrustedScriptUrl('javascript:alert(1)', origin)).toBe(false)
    expect(isAllowedTrustedScriptUrl('data:text/javascript,alert(1)', origin)).toBe(false)
  })

  it('rejects explicit cross-origin Origin even when targeting the LoomSpace host', async () => {
    vi.stubGlobal('caches', { default: { match: vi.fn(), put: vi.fn() } })
    const res = await onRequestGet({
      request: new Request('https://neospace.ibm.io/api/rss?url=https://blog.example/feed.xml', {
        headers: { Origin: 'https://evil.example' },
      }),
      env: {},
      waitUntil: vi.fn(),
    } as never)
    expect(res.status).toBe(403)
    vi.unstubAllGlobals()
  })

  it('rejects Sec-Fetch-Site: cross-site when Origin and Referer are absent', async () => {
    vi.stubGlobal('caches', { default: { match: vi.fn(), put: vi.fn() } })
    const res = await onRequestGet({
      request: new Request('https://neospace.ibm.io/api/rss?url=https://blog.example/feed.xml', {
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      }),
      env: {},
      waitUntil: vi.fn(),
    } as never)
    expect(res.status).toBe(403)
    vi.unstubAllGlobals()
  })
})
