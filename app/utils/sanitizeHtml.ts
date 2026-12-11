/**
 * Sanitize untrusted HTML from Mastodon (status content, display names, profile fields).
 * Federated HTML is only as safe as the remote instance — always purify client-side.
 *
 * When Trusted Types are available, DOMPurify returns TrustedHTML; we coerce to string
 * for Vue/`filterEmojiImgs` consumers while still going through the Trusted Types sink
 * path inside DOMPurify.
 */

import DOMPurify from 'dompurify'

const STATUS_TAGS = [
  'p', 'br', 'span', 'a', 'strong', 'em', 'b', 'i', 'u', 's', 'del',
  'code', 'pre', 'blockquote', 'ul', 'ol', 'li',
  'sub', 'sup', 'ruby', 'rt', 'rp',
]

// No arbitrary `class` — remote HTML could spoof app overlay/chrome classes.
// Custom emoji uses class="invisible|ellipsis|…" from Mastodon; allowlist those.
const STATUS_ATTR = ['href', 'rel', 'target', 'translate']
const NAME_TAGS = ['span', 'img']
const NAME_ATTR = ['class', 'alt', 'src', 'title', 'width', 'height']

const SAFE_EMOJI_CLASSES = new Set([
  'invisible',
  'ellipsis',
  'mention',
  'hashtag',
  'u-url',
  'h-card',
  'quote-inline',
  'bbcode-spoiler',
  'spoiler-text',
  'emoji',
  'custom-emoji',
])

let hooksInstalled = false

function trustedTypesAvailable(): boolean {
  return typeof window !== 'undefined' && !!(window as Window & { trustedTypes?: unknown }).trustedTypes
}

function ensureHooks() {
  if (hooksInstalled || typeof window === 'undefined') return
  hooksInstalled = true
  // Filter class tokens on the attribute itself — a regex over serialized HTML
  // also rewrote ` class="…"` inside text (e.g. HTML snippets in <code>).
  DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
    if (data.attrName !== 'class') return
    const isCode = node.nodeName === 'CODE' || node.nodeName === 'PRE'
    // Exact names only (plus safe `language-*` tokens on code/pre blocks)
    const kept = data.attrValue.split(/\s+/).filter((c) => {
      if (SAFE_EMOJI_CLASSES.has(c)) return true
      if (isCode && /^language-[a-z0-9_-]{1,24}$/i.test(c)) return true
      return false
    })
    if (kept.length) data.attrValue = kept.join(' ')
    else data.keepAttr = false
  })
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!(node instanceof HTMLAnchorElement) && node.nodeName !== 'A') return
    const el = node as HTMLAnchorElement
    el.setAttribute('target', '_blank')
    el.setAttribute('rel', 'noopener noreferrer nofollow')
  })
}

function asString(cleaned: string | { toString(): string }): string {
  return typeof cleaned === 'string' ? cleaned : String(cleaned)
}

function purifyWithSafeClasses(dirty: string, tags: string[], attr: string[]): string {
  if (!dirty || typeof dirty !== 'string') return ''
  if (typeof window === 'undefined') {
    return dirty.replace(/<[^>]*>/g, '')
  }
  ensureHooks()
  const opts: Record<string, unknown> = {
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: [...attr, 'class'],
    ALLOW_DATA_ATTR: false,
    ADD_ATTR: ['target', 'rel', 'start', 'reversed', 'value'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  }
  // Prefer TrustedHTML from DOMPurify when the browser enforces Trusted Types
  if (trustedTypesAvailable()) opts.RETURN_TRUSTED_TYPE = true
  return asString(DOMPurify.sanitize(dirty, opts as never))
}

/**
 * Keep only <img class="emoji"> whose src is in the account/status emoji allowlist.
 * Done via DOMParser (not regex surgery on the purified string) so class filtering
 * inside <code> text cannot be re-broken.
 */
function filterEmojiImgs(html: string, allowedUrls?: Iterable<string> | null): string {
  if (!html) return ''
  // Most display names have no images — skip the DOM parse
  if (!/<img\b/i.test(html)) return html
  const allow = allowedUrls ? new Set(allowedUrls) : null
  if (typeof window === 'undefined') {
    if (!allow?.size) return html.replace(/<img\b[^>]*>/gi, '')
    return html.replace(/<img\b[^>]*>/gi, (tag) => {
      const src = tag.match(/\bsrc="([^"]*)"/i)?.[1]
      const cls = tag.match(/\bclass="([^"]*)"/i)?.[1] || ''
      if (src && allow.has(src) && /\bemoji\b/.test(cls)) return tag
      return ''
    })
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    for (const img of Array.from(doc.body.querySelectorAll('img'))) {
      const src = img.getAttribute('src') || ''
      const cls = img.getAttribute('class') || ''
      if (!/\bemoji\b/.test(cls) || !allow?.has(src)) {
        img.remove()
      }
    }
    return doc.body.innerHTML
  } catch {
    return html.replace(/<img\b[^>]*>/gi, '')
  }
}

/**
 * Transform `||inline spoiler||` tokens outside HTML tags into interactive blur-to-reveal spans.
 * Safe because DOMPurify has already stripped any unsafe markup.
 */
function transformInlineSpoilers(safeHtml: string): string {
  if (!safeHtml.includes('||')) return safeHtml
  // Split on HTML tags so we only rewrite text nodes
  return safeHtml
    .split(/(<[^>]+>)/g)
    .map((chunk) => {
      if (chunk.startsWith('<')) return chunk
      return chunk.replace(
        /\|\|([^|\n]{1,200})\|\|/g,
        '<span class="neo-spoiler" role="button" tabindex="0" aria-label="Reveal spoiler">$1</span>',
      )
    })
    .join('')
}

/** Status / profile bio HTML (links, formatting, custom-emoji spans, inline spoilers) */
export function sanitizeStatusHtml(html: string): string {
  return transformInlineSpoilers(purifyWithSafeClasses(html, STATUS_TAGS, STATUS_ATTR))
}

/**
 * Display name may include custom emoji <img>/<span>.
 * Pass account emoji URLs so only those imgs survive.
 */
export function sanitizeDisplayName(
  html: string,
  allowedEmojiUrls?: Iterable<string> | null,
): string {
  const cleaned = purifyWithSafeClasses(html, NAME_TAGS, NAME_ATTR)
  return filterEmojiImgs(cleaned, allowedEmojiUrls)
}

/** Profile metadata field values */
export function sanitizeFieldHtml(html: string): string {
  return purifyWithSafeClasses(html, STATUS_TAGS, STATUS_ATTR)
}
