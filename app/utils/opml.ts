/**
 * OPML 2.0 import and export for LoomSpace RSS columns & Feed Packs.
 */
import { sanitizeRssFetchUrl } from '../../shared/rssParser'

export interface OpmlFeedEntry {
  title: string
  xmlUrl: string
  htmlUrl?: string
  category?: string
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function unescapeXmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function readAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  const m = tag.match(re)
  return unescapeXmlAttr((m?.[1] ?? m?.[2] ?? '').trim())
}

/** Parse an OPML 1.0 / 2.0 XML document into sanitized HTTP(S) RSS feed entries. */
export function parseOpml(xml: string): OpmlFeedEntry[] {
  if (!xml || typeof xml !== 'string') return []
  const seen = new Set<string>()
  const out: OpmlFeedEntry[] = []

  for (const m of xml.matchAll(/<outline\b([^>]*?)\/?>/gi)) {
    const attrs = m[1] || ''
    const rawUrl = readAttr(attrs, 'xmlUrl')
    if (!rawUrl) continue
    const safeUrl = sanitizeRssFetchUrl(rawUrl)
    if (!safeUrl) continue
    const key = safeUrl.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const title = readAttr(attrs, 'title') || readAttr(attrs, 'text') || new URL(safeUrl).hostname
    const rawHtml = readAttr(attrs, 'htmlUrl')
    const htmlUrl = rawHtml ? sanitizeRssFetchUrl(rawHtml) || undefined : undefined
    const category = readAttr(attrs, 'category') || undefined
    out.push({ title: title.slice(0, 120), xmlUrl: safeUrl, htmlUrl, category })
    if (out.length >= 200) break
  }
  return out
}

/** Generate an OPML 2.0 XML file from LoomSpace RSS subscriptions. */
export function buildOpml(
  feeds: readonly OpmlFeedEntry[],
  documentTitle = 'LoomSpace Subscriptions',
): string {
  const now = new Date().toUTCString()
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXmlAttr(documentTitle)}</title>`,
    `    <dateCreated>${escapeXmlAttr(now)}</dateCreated>`,
    '  </head>',
    '  <body>',
  ]
  for (const feed of feeds) {
    const safeUrl = sanitizeRssFetchUrl(feed.xmlUrl)
    if (!safeUrl) continue
    const label = escapeXmlAttr(feed.title || safeUrl)
    const htmlAttr = feed.htmlUrl ? ` htmlUrl="${escapeXmlAttr(feed.htmlUrl)}"` : ''
    const catAttr = feed.category ? ` category="${escapeXmlAttr(feed.category)}"` : ''
    lines.push(
      `    <outline type="rss" text="${label}" title="${label}" xmlUrl="${escapeXmlAttr(safeUrl)}"${htmlAttr}${catAttr} />`,
    )
  }
  lines.push('  </body>', '</opml>', '')
  return lines.join('\n')
}
