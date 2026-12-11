/**
 * GET /api/rss?url=<encoded> — fetch + parse an RSS/Atom feed for LoomSpace columns.
 * SSRF-guarded, origin-checked, rate-limited, edge-cached.
 */

import type { PagesFunction } from '@cloudflare/workers-types'
import { discoverFeedLinks, parseRssXml, sanitizeRssFetchUrl } from '../../shared/rssParser'
import { allowRequest, clientIp } from '../utils/rateLimit'
import { hostAllowed, jsonResponse as json, originAllowed, readBodyCapped } from '../utils/http'

const UA = 'LoomSpace-RSS/1.0 (+https://neospace.ibm.io)'
const UPSTREAM_TIMEOUT_MS = 8_000
const MAX_BODY_BYTES = 1_500_000
const MAX_REDIRECTS = 4
const CACHE_TTL_SEC = 600
const STALE_SEC = 1_800

const RATE_LIMIT = 60
const RATE_WINDOW_MS = 5 * 60 * 1000

async function fetchFeedXml(startUrl: string, allowAutodiscovery = true): Promise<
  | { ok: true; xml: string; finalUrl: string; discoveredFrom?: string }
  | { ok: false; status: number; error: string }
> {
  let current = startUrl
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safe = sanitizeRssFetchUrl(current)
    if (!safe) {
      return { ok: false, status: 400, error: 'Blocked or invalid feed URL' }
    }
    let res: Response
    try {
      res = await fetch(safe, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.5, */*;q=0.2',
          'User-Agent': UA,
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      })
    } catch {
      return { ok: false, status: 502, error: 'Couldn’t reach that feed' }
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('Location')
      if (!loc || hop === MAX_REDIRECTS) {
        return { ok: false, status: 502, error: 'Too many redirects' }
      }
      try {
        current = new URL(loc, safe).toString()
      } catch {
        return { ok: false, status: 502, error: 'Bad redirect' }
      }
      continue
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status === 404 ? 404 : 502,
        error: res.status === 404 ? 'Feed not found' : `Upstream returned ${res.status}`,
      }
    }

    const body = await readBodyCapped(res, MAX_BODY_BYTES)
    if (!body.ok) {
      return { ok: false, status: 502, error: 'Feed is too large' }
    }
    const ct = (res.headers.get('Content-Type') || '').toLowerCase()
    if (allowAutodiscovery && (ct.includes('text/html') || /^\s*<!doctype\s+html/i.test(body.text))) {
      const discovered = discoverFeedLinks(body.text, safe)
      if (discovered[0]) {
        const sub = await fetchFeedXml(discovered[0], false)
        if (sub.ok) return { ...sub, discoveredFrom: safe }
      }
    }
    return { ok: true, xml: body.text, finalUrl: safe }
  }
  return { ok: false, status: 502, error: 'Too many redirects' }
}

export const onRequestGet: PagesFunction = async (context) => {
  const request = context.request
  const origin = request.headers.get('Origin')
  const referer = request.headers.get('Referer')
  const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase()

  // Strict origin enforcement: if Origin or Referer is present, it MUST be allowed —
  // never fall through to Host when an explicit cross-origin header was sent.
  let allowed = false
  if (origin) {
    allowed = originAllowed(origin, request.url)
  } else if (referer) {
    try {
      const ref = new URL(referer)
      allowed = hostAllowed(ref.hostname) || ref.origin === new URL(request.url).origin
    } catch {
      allowed = false
    }
  } else if (secFetchSite !== 'cross-site') {
    // Same-origin relative fetch with no Origin/Referer — verify Host is a LoomSpace host
    try {
      allowed = hostAllowed(new URL(request.url).hostname)
    } catch {
      allowed = false
    }
  }
  if (!allowed) {
    return json({ error: 'Forbidden' }, 403, { 'Cache-Control': 'no-store' })
  }

  const ip = clientIp(request)
  const rl = allowRequest(`rss:${ip}`, RATE_LIMIT, RATE_WINDOW_MS)
  if (!rl.allowed) {
    return json(
      { error: 'Too many requests' },
      429,
      {
        'Cache-Control': 'no-store',
        ...(rl.retryAfterSec ? { 'Retry-After': String(rl.retryAfterSec) } : {}),
      },
    )
  }

  const feedParam = new URL(request.url).searchParams.get('url') || ''
  const target = sanitizeRssFetchUrl(feedParam)
  if (!target) {
    return json({ error: 'Invalid feed URL' }, 400, { 'Cache-Control': 'no-store' })
  }

  const cache = caches.default
  const cacheKey = new Request(
    `https://rss-cache.neospace.internal/?u=${encodeURIComponent(target)}`,
    { method: 'GET' },
  )
  const cached = await cache.match(cacheKey)
  if (cached) {
    const hit = new Response(cached.body, cached)
    hit.headers.set('X-LoomSpace-Cache', 'HIT')
    return hit
  }

  const fetched = await fetchFeedXml(target)
  if (!fetched.ok) {
    return json(
      { error: fetched.error },
      fetched.status,
      { 'Cache-Control': 'no-store', 'X-LoomSpace-Cache': 'MISS' },
    )
  }

  const parsed = parseRssXml(fetched.xml, fetched.finalUrl)
  const payload = {
    title: parsed.title,
    siteUrl: parsed.siteUrl,
    feedUrl: fetched.finalUrl,
    items: parsed.items,
  }

  const response = json(payload, 200, {
    'Cache-Control': `public, s-maxage=${CACHE_TTL_SEC}, stale-while-revalidate=${STALE_SEC}`,
    'X-LoomSpace-Cache': 'MISS',
  })

  // Store a clone for the next visitor (edge cache)
  context.waitUntil(cache.put(cacheKey, response.clone()))

  return response
}
