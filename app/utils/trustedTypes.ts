/**
 * Trusted Types URL allowlist helper.
 * Restricts dynamic script URL sinks to same-origin assets and Cloudflare Turnstile.
 */

const ALLOWED_EXTERNAL_SCRIPT_ORIGINS = new Set(['https://challenges.cloudflare.com'])

export function isAllowedTrustedScriptUrl(rawUrl: string, currentOrigin: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  // Reject javascript:, data:, vbscript:, etc.
  if (/^(?:javascript|data|vbscript):/i.test(trimmed)) return false
  try {
    const resolved = new URL(trimmed, currentOrigin)
    if (resolved.origin === currentOrigin) return true
    if (ALLOWED_EXTERNAL_SCRIPT_ORIGINS.has(resolved.origin)) return true
    return false
  } catch {
    return false
  }
}
