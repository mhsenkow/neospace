import { describe, expect, it } from 'vitest'
import type { mastodon } from 'masto'
import { canQuoteStatus, extractQuoteInfo, type StatusWithQuote } from '~/utils/quotePost'
import { normalizeStatusHistory } from '~/utils/statusHistory'

const makeAccount = (username = 'alice') =>
  ({
    id: '1',
    username,
    acct: `${username}@example.social`,
    displayName: 'Alice',
    avatar: 'https://example.social/a.png',
  }) as unknown as mastodon.v1.Account

describe('Subject 5: FEP-044f Quote Posts & Edit History', () => {
  it('unwraps Mastodon 4.5 accepted quote wrapper objects', () => {
    const status = {
      id: '10',
      visibility: 'public',
      quote: {
        state: 'accepted',
        quotedStatus: {
          id: '5',
          content: '<p>Quoted body text</p>',
          createdAt: '2026-10-01T12:00:00Z',
          url: 'https://example.social/@alice/5',
          account: makeAccount('alice'),
          mediaAttachments: [{ previewUrl: 'https://example.social/thumb.jpg' }],
        },
      },
    } as unknown as StatusWithQuote

    const preview = extractQuoteInfo(status)
    expect(preview?.kind).toBe('status')
    if (preview?.kind === 'status') {
      expect(preview.id).toBe('5')
      expect(preview.handle).toBe('alice@example.social')
      expect(preview.text).toBe('Quoted body text')
      expect(preview.mediaThumb).toBe('https://example.social/thumb.jpg')
    }
  })

  it('renders tombstones for pending, revoked, deleted, and unauthorized quotes', () => {
    for (const state of ['pending', 'revoked', 'deleted', 'unauthorized', 'blocked_account']) {
      const status = {
        id: '11',
        quote: { state, quotedStatus: null },
      } as unknown as StatusWithQuote
      const preview = extractQuoteInfo(status)
      expect(preview?.kind).toBe('tombstone')
      if (preview?.kind === 'tombstone') {
        expect(preview.state).toBe(state)
        expect(preview.label.length).toBeGreaterThan(5)
      }
    }
  })

  it('enforces quoteApproval and blocks private/direct quoting', () => {
    expect(canQuoteStatus({ visibility: 'public' } as StatusWithQuote)).toBe(true)
    expect(canQuoteStatus({ visibility: 'private' } as StatusWithQuote)).toBe(false)
    expect(canQuoteStatus({ visibility: 'direct' } as StatusWithQuote)).toBe(false)
    expect(
      canQuoteStatus({
        visibility: 'public',
        quoteApproval: { currentUser: 'denied' },
      } as StatusWithQuote),
    ).toBe(false)
    expect(
      canQuoteStatus({
        visibility: 'public',
        quote_approval: { current_user: 'automatic' },
      } as StatusWithQuote),
    ).toBe(true)
  })

  it('normalizes status edit history revisions', () => {
    const revs = normalizeStatusHistory([
      { created_at: '2026-10-01T10:00:00Z', content: '<p>First draft</p>', spoiler_text: '' },
      { created_at: '2026-10-01T10:05:00Z', content: '<p>Edited post</p>', spoiler_text: 'CW' },
    ])
    expect(revs).toHaveLength(2)
    expect(revs[0]?.plainText).toBe('First draft')
    expect(revs[1]?.spoilerText).toBe('CW')
  })
})
