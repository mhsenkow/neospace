/**
 * Mastodon 4.4+/4.5 FEP-044f Quote Post helpers.
 * Handles both native wrapper objects (`{ state, quotedStatus }` / `{ state, quoted_status }`),
 * tombstone states (`pending`, `revoked`, `deleted`, `unauthorized`, `blocked_*`, `muted_account`),
 * legacy direct `Status` quotes, and `quoteApproval` enforcement.
 */
import type { mastodon } from 'masto'
import { stripHtml } from '~/utils/stripHtml'

export type QuoteApprovalPolicy = 'public' | 'followers' | 'nobody'

export type QuoteState =
  | 'accepted'
  | 'pending'
  | 'revoked'
  | 'deleted'
  | 'unauthorized'
  | 'blocked_account'
  | 'blocked_domain'
  | 'muted_account'

export interface QuoteStatusPreview {
  kind: 'status'
  id?: string
  name: string
  handle: string
  avatar?: string | null
  text: string
  spoilerText?: string
  sensitive?: boolean
  createdAt?: string
  mediaThumb?: string | null
  url?: string | null
}

export interface QuoteTombstonePreview {
  kind: 'tombstone'
  state: QuoteState | string
  label: string
}

export type QuotePreview = QuoteStatusPreview | QuoteTombstonePreview

interface RawQuoteWrapper {
  state?: string
  quotedStatus?: mastodon.v1.Status | null
  quoted_status?: mastodon.v1.Status | null
  quotedStatusId?: string | null
  quoted_status_id?: string | null
}

interface RawQuoteApproval {
  automatic?: string[]
  manual?: string[]
  currentUser?: string
  current_user?: string
}

export type StatusWithQuote = mastodon.v1.Status & {
  quote?: mastodon.v1.Status | RawQuoteWrapper | null
  quotedStatus?: mastodon.v1.Status | null
  quoted_status?: mastodon.v1.Status | null
  quoteApproval?: RawQuoteApproval | null
  quote_approval?: RawQuoteApproval | null
}

const TOMBSTONE_LABELS: Record<string, string> = {
  pending: 'Quoted post is awaiting author approval',
  revoked: 'Author removed permission to quote this post',
  deleted: 'Quoted post was deleted',
  unauthorized: 'Quoted post isn’t visible to you',
  blocked_account: 'Quoted post is from a blocked account',
  blocked_domain: 'Quoted post is from a blocked server',
  muted_account: 'Quoted post is from a muted account',
}

function isStatusLike(obj: unknown): obj is mastodon.v1.Status {
  return !!obj && typeof obj === 'object' && 'account' in obj && !!(obj as { account?: unknown }).account
}

export function extractQuoteInfo(
  status: StatusWithQuote,
  translatedHtml?: string | null,
): QuotePreview | null {
  const raw = status.quote ?? status.quotedStatus ?? status.quoted_status
  if (!raw || typeof raw !== 'object') return null

  // Case 1: Mastodon 4.5+ wrapper `{ state, quotedStatus | quoted_status }`
  if ('state' in raw && !isStatusLike(raw)) {
    const wrapper = raw as RawQuoteWrapper
    const inner = wrapper.quotedStatus ?? wrapper.quoted_status
    if (isStatusLike(inner) && (!wrapper.state || wrapper.state === 'accepted')) {
      return statusToQuotePreview(inner, translatedHtml)
    }
    const state = wrapper.state || 'unauthorized'
    return {
      kind: 'tombstone',
      state,
      label: TOMBSTONE_LABELS[state] || 'Quoted post unavailable',
    }
  }

  // Case 2: Legacy direct Status object
  if (isStatusLike(raw)) {
    return statusToQuotePreview(raw, translatedHtml)
  }

  return null
}

function statusToQuotePreview(
  q: mastodon.v1.Status,
  translatedHtml?: string | null,
): QuoteStatusPreview {
  const plain = translatedHtml ? stripHtml(translatedHtml) : stripHtml(q.content || '')
  const firstMedia = q.mediaAttachments?.[0]
  return {
    kind: 'status',
    id: q.id,
    name: q.account.displayName || q.account.username,
    handle: q.account.acct,
    avatar: q.account.avatar,
    text: plain.slice(0, 280),
    spoilerText: q.spoilerText || undefined,
    sensitive: !!q.sensitive && !q.spoilerText,
    createdAt: q.createdAt || undefined,
    mediaThumb: firstMedia?.previewUrl || firstMedia?.url || null,
    url: q.url || q.uri,
  }
}

/**
 * Determine whether the active user is allowed to quote this status.
 * Private/direct posts and posts with `quoteApproval.currentUser === 'denied'` are not quotable.
 */
export function canQuoteStatus(status: StatusWithQuote): boolean {
  if (status.visibility === 'private' || status.visibility === 'direct') return false
  const approval = status.quoteApproval ?? status.quote_approval
  const decision = approval?.currentUser ?? approval?.current_user
  if (decision === 'denied' || (decision as string | undefined) === 'unsupported') return false
  return true
}
