/**
 * Shared DM helpers — open existing chat or start compose.
 */

import type { mastodon } from 'masto'
import { useConversationsStore } from '~/stores/conversations'
import { useComposeSheetStore } from '~/stores/composeSheet'
import { accountHandle } from '~/composables/useAccountSearch'
import { clipGraphemes, stripHtml } from '~/utils/stripHtml'
import { richDisplayName } from '~/utils/displayName'

/** Exact 1:1 DM with this account — never fall back to a group thread */
export function findExactOneToOne<T extends { accounts?: { id: string }[] | null }>(
  conversations: T[],
  accountId: string,
): T | null {
  if (!accountId) return null
  return (
    conversations.find((c) => {
      const ids = (c.accounts || []).map((a) => a.id)
      return ids.length === 1 && ids[0] === accountId
    }) || null
  )
}

export async function openOrComposeDirect(
  account: mastodon.v1.Account,
  router: { push: (to: string) => Promise<unknown> | unknown },
  opts?: {
    onPosted?: (status: mastodon.v1.Status) => void | Promise<void>
  },
) {
  const conversations = useConversationsStore()
  if (!conversations.conversations.length) {
    await conversations.fetchConversations({ quiet: true })
  }
  const existing = conversations.findDirectWith(account.id)
  const statusId = existing?.lastStatus?.id
  if (statusId) {
    // Optimistic locally; the round-trip must not delay opening the chat
    if (existing?.unread) void conversations.markRead(existing.id)
    await router.push(`/status/${statusId}`)
    return 'opened' as const
  }

  const composeSheet = useComposeSheetStore()
  composeSheet.show({
    initialText: `${accountHandle(account)} `,
    visibility: 'direct',
    title: 'New message',
    placeholder: 'Write a private message…',
    onPosted: opts?.onPosted,
  })
  return 'compose' as const
}

/** Locale-aware "A & B"; 3+ stays compact ("A +2") so chat headers don't wrap. */
export function formatNameList(names: readonly string[]): string {
  const cleaned = names.map((n) => n.trim()).filter(Boolean)
  if (!cleaned.length) return ''
  if (cleaned.length === 1) return cleaned[0]!
  if (cleaned.length >= 3) return `${cleaned[0]} +${cleaned.length - 1}`
  try {
    return new Intl.ListFormat(undefined, { style: 'short', type: 'conjunction' }).format(cleaned)
  } catch {
    return `${cleaned[0]} & ${cleaned[1]}`
  }
}

/** Empty `accounts` is Mastodon's note-to-self conversation. */
export function isNoteToSelf(c: { accounts?: unknown[] | null }): boolean {
  return !(c.accounts || []).length
}

export function participantLabel(c: mastodon.v1.Conversation): string {
  if (isNoteToSelf(c)) return 'Note to self'
  const names = (c.accounts || [])
    .map((a) => a.displayName || a.username)
    .filter(Boolean)
  return formatNameList(names) || 'Direct message'
}

/** Panel / portal rows — custom emoji display names as HTML */
export function participantNamesHtml(c: mastodon.v1.Conversation): string {
  if (isNoteToSelf(c)) return 'Note to self'
  const accounts = c.accounts || []
  if (!accounts.length) return 'Direct message'
  if (accounts.length === 1) return richDisplayName(accounts[0]!)
  return `${richDisplayName(accounts[0]!)} +${accounts.length - 1}`
}

export function participantAccts(c: mastodon.v1.Conversation): string {
  return (c.accounts || []).map((a) => `@${a.acct}`).join(' ')
}

/** Recipient accts without "@", trimmed, de-duplicated case-insensitively */
export function normalizeRecipientAccts(accts: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of accts) {
    const acct = (raw || '').trim().replace(/^@/, '')
    if (!acct || /\s/.test(acct)) continue
    const key = acct.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(acct)
  }
  return out
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Does `text` already mention exactly `@acct`? `@bobby`, `@bob@other.host` and
 * `@bob@host.evil` don't count for `bob` / `bob@host` — Mastodon would deliver
 * those to someone else, and a direct post only reaches mentioned accounts.
 */
export function textMentionsAcct(text: string, acct: string): boolean {
  const handle = acct.trim().replace(/^@/, '')
  if (!handle) return false
  // No lookbehind (older Safari) — pad so the leading guard can match at the start
  return new RegExp(`(?:^|[^\\w=/@])@${escapeRe(handle)}(?![\\w@]|[.-]\\w)`, 'i').test(` ${text}`)
}

/**
 * Body for a direct-visibility post: prepend any recipient the text doesn't
 * already mention. Recipients are accts as the posting account's server
 * reports them ("alice" local, "bob@remote.social" remote).
 */
export function buildDirectBody(text: string, recipientAccts: readonly string[]): string {
  const body = text.trim()
  const missing = normalizeRecipientAccts(recipientAccts).filter((a) => !textMentionsAcct(body, a))
  if (!missing.length) return body
  const prefix = missing.map((a) => `@${a}`).join(' ')
  return body ? `${prefix} ${body}` : prefix
}

/**
 * Plain-text DM preview: drop the leading "@alice @bob" addressing for known
 * participants. Rendered mentions carry only the username ("@bob" for
 * bob@remote.social), so match both forms.
 */
export function stripLeadingMentionText(text: string, accts: readonly string[]): string {
  const handles = new Set<string>()
  for (const acct of normalizeRecipientAccts(accts)) {
    const lower = acct.toLowerCase()
    handles.add(lower)
    handles.add(lower.split('@')[0]!)
  }
  let out = text.trim()
  for (;;) {
    const m = /^@([\w.-]+(?:@[\w.-]+)?)(?=\s|$)/.exec(out)
    if (!m || !handles.has(m[1]!.toLowerCase())) break
    out = out.slice(m[0].length).trimStart()
  }
  return out
}

/**
 * Inbox preview for a DM's last status: content-warned messages show only the warning,
 * media-only messages (whose text is just "@them") say what was sent. '' = nothing to show.
 */
export function dmPreviewText(
  status: Pick<mastodon.v1.Status, 'content' | 'spoilerText' | 'mediaAttachments'>,
  accts: readonly string[],
): string {
  const cw = (status.spoilerText || '').trim()
  if (cw) return `CW: ${clipGraphemes(cw, 100)}`
  const text = stripLeadingMentionText(stripHtml(status.content || ''), accts)
  if (text) return clipGraphemes(text, 120)
  const media = status.mediaAttachments || []
  if (!media.length) return ''
  const kinds = new Set(media.map((m) => m.type))
  if (kinds.size === 1) {
    const only = [...kinds][0]
    if (only === 'image') return media.length > 1 ? `${media.length} photos` : 'Photo'
    if (only === 'video' || only === 'gifv') return 'Video'
    if (only === 'audio') return 'Audio'
  }
  return 'Attachment'
}

/** Only http(s) URLs are safe to put in an href/src from server or query data */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const { protocol } = new URL(url)
    return protocol === 'https:' || protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

/** Day key for chat separators (local calendar day) */
/** Re-show sender name/avatar after a day break or a 1h+ gap (same speaker). */
export const BUBBLE_META_GAP_MS = 60 * 60_000

export function shouldShowBubbleMeta(opts: {
  mine: boolean
  isFirst: boolean
  dayChanged: boolean
  prevSameSpeaker: boolean
  gapMs: number
}): boolean {
  if (opts.mine) return false
  if (opts.isFirst || opts.dayChanged || !opts.prevSameSpeaker) return true
  return opts.gapMs > BUBBLE_META_GAP_MS
}

export function dayKey(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

export function daySeparatorLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso)
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startThat = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffDays = Math.round((startToday.getTime() - startThat.getTime()) / 86_400_000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  })
}
