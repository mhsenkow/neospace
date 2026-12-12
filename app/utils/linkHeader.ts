/**
 * Mastodon Link-header pagination helpers.
 *
 * Account lists (followers/following, mutes, blocks) and followed tags are
 * paginated by internal ids exposed only through the `Link` header — the
 * last entity's `id` is NOT a valid `max_id` for them.
 */

/** Minimal shape of masto's `$raw` response (HttpResponse isn't re-exported). */
export interface RawPage<T> {
  headers: Headers
  data: T
}

export interface CursorPage<T> {
  items: T[]
  /** `max_id` for the next page, or null when the server reports no next link. */
  nextMaxId: string | null
}

export type ParsedLinkRelations = Partial<Record<string, string>>

/** Parse `Link: <…>; rel="next", …` into absolute URLs (relative paths use `baseUrl`). */
export function parseLinkHeader(
  link: string | null | undefined,
  baseUrl?: string | null,
): ParsedLinkRelations {
  const out: ParsedLinkRelations = {}
  if (!link) return out
  const base = baseUrl?.trim() || 'https://x.invalid'
  for (const part of link.split(',')) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="?([^";]+)"?/)
    if (!match) continue
    const rel = match[2]!.trim()
    try {
      out[rel] = new URL(match[1]!, base).href
    } catch {
      /* ignore malformed segment */
    }
  }
  return out
}

/** Pull the `max_id` cursor from a `Link: <…>; rel="next"` header value. */
export function nextMaxIdFromLink(
  link: string | null | undefined,
  baseUrl?: string | null,
): string | null {
  const next = parseLinkHeader(link, baseUrl).next
  if (!next) return null
  try {
    return new URL(next).searchParams.get('max_id')
  } catch {
    return null
  }
}

/** Await a masto `.list.$raw(...)` page and return items + next cursor. */
export async function cursorPage<T>(
  raw: PromiseLike<RawPage<T[]>>,
  baseUrl?: string | null,
): Promise<CursorPage<T>> {
  const res = await raw
  return {
    items: Array.isArray(res.data) ? res.data : [],
    nextMaxId: nextMaxIdFromLink(res.headers?.get('link'), baseUrl),
  }
}