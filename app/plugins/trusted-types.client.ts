/**
 * Bootstrap Trusted Types policies before any app code assigns to script sinks.
 * Policies:
 *  - default: enforces same-origin + Turnstile allowlist on createScriptURL
 *  - dompurify: used by DOMPurify RETURN_TRUSTED_TYPE
 *  - loomspace: explicit app policy alias
 *  - vue: created by Vue itself (must be allowed in CSP `trusted-types … vue`)
 *
 * CSP `require-trusted-types-for 'script'` forces script sinks through these policies.
 * CSP also needs `allow-duplicates` so Vue/DOMPurify can re-create named policies after HMR/boot.
 */
import { isAllowedTrustedScriptUrl } from '~/utils/trustedTypes'

export default defineNuxtPlugin({
  name: 'trusted-types',
  enforce: 'pre',
  setup() {
    if (typeof window === 'undefined') return
    const tt = (
      window as Window & {
        trustedTypes?: {
          createPolicy: (
            name: string,
            rules: {
              createHTML?: (s: string) => string
              createScript?: (s: string) => string
              createScriptURL?: (s: string) => string
            },
          ) => unknown
          defaultPolicy?: unknown
        }
      }
    ).trustedTypes
    if (!tt?.createPolicy) return

    const origin = window.location.origin
    const strictScriptUrl = (url: string): string => {
      if (!isAllowedTrustedScriptUrl(url, origin)) {
        throw new TypeError(`Blocked untrusted script URL: ${url}`)
      }
      return url
    }

    const guardedDefault = {
      createHTML: (s: string) => s,
      createScript: (s: string) => s,
      createScriptURL: strictScriptUrl,
    }

    try {
      if (!tt.defaultPolicy) tt.createPolicy('default', guardedDefault)
    } catch {
      /* already created (HMR) */
    }
    // Do not pre-create `dompurify` — DOMPurify creates that policy itself.
    // Pre-creating it races and logs Trusted Types errors even with allow-duplicates.
    try {
      tt.createPolicy('loomspace', guardedDefault)
    } catch {
      /* already created */
    }
  },
})
