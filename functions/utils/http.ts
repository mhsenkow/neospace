/**
 * Shared HTTP, origin validation, security headers, and capped body reading helpers
 * for Cloudflare Pages Functions (`functions/api/*`).
 */

export const ALLOWED_ORIGINS = new Set([
  'https://neospace.ibm.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'capacitor://localhost',
  'https://localhost',
])

export const ALLOWED_HOSTS = new Set([
  'neospace.ibm.io',
  'localhost',
  '127.0.0.1',
  'neospace-dc4.pages.dev',
])

/**
 * Same-origin requests are always allowed; also allows production, Pages previews,
 * local dev, and Capacitor native WebView origins.
 */
export function originAllowed(origin: string | null, requestUrl?: string): boolean {
  if (!origin) return false
  try {
    if (requestUrl && origin === new URL(requestUrl).origin) return true
  } catch {
    /* fall through */
  }
  if (ALLOWED_ORIGINS.has(origin)) return true
  try {
    const host = new URL(origin).hostname
    return host === 'neospace-dc4.pages.dev' || host.endsWith('.neospace-dc4.pages.dev')
  } catch {
    return false
  }
}

export function hostAllowed(hostname: string): boolean {
  if (ALLOWED_HOSTS.has(hostname)) return true
  return hostname.endsWith('.neospace-dc4.pages.dev')
}

export const JSON_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...JSON_SECURITY_HEADERS,
      ...extraHeaders,
    },
  })
}

export async function readBodyCapped(
  source: Request | Response,
  max: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: 'too_large' }> {
  if (!source.body) return { ok: true, text: '' }
  const reader = source.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) {
      await reader.cancel().catch(() => {})
      return { ok: false, reason: 'too_large' }
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    bytes.set(c, offset)
    offset += c.byteLength
  }
  return { ok: true, text: new TextDecoder().decode(bytes) }
}
