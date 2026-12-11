import { describe, expect, it } from 'vitest'
import { annotateSelfThreadBundles } from '~/utils/threadBundle'
import { extractPrimaryTopicTag } from '~/utils/topicTag'
import { sanitizeStatusHtml } from '~/utils/sanitizeHtml'
import type { mastodon } from 'masto'

function mockStatus(id: string, accountId: string, inReplyToId?: string | null): mastodon.v1.Status {
  return {
    id,
    inReplyToId: inReplyToId ?? null,
    account: { id: accountId, acct: `user${accountId}`, username: `user${accountId}` },
  } as unknown as mastodon.v1.Status
}

describe('Social UX Waves 1–3: Thread bundling, Topic pill, Inline spoilers', () => {
  it('annotates consecutive same-author self-reply chains with continuous thread connectors', () => {
    const s1 = mockStatus('1', 'alice', null)
    const s2 = mockStatus('2', 'alice', '1')
    const s3 = mockStatus('3', 'alice', '2')
    const s4 = mockStatus('4', 'bob', '3')

    const map = annotateSelfThreadBundles([s1, s2, s3, s4])
    expect(map.get('1')?.connector).toBe('bottom')
    expect(map.get('2')?.connector).toBe('both')
    expect(map.get('3')?.connector).toBe('top')
    expect(map.has('4')).toBe(false)
  })

  it('extracts at most one clean topic tag pill and skips hashtag-spam posts', () => {
    expect(extractPrimaryTopicTag({ tags: [{ name: 'Design', url: '' }] })).toBe('Design')
    expect(extractPrimaryTopicTag({ tags: [] })).toBeNull()
    expect(
      extractPrimaryTopicTag({
        tags: [
          { name: 'a', url: '' },
          { name: 'b', url: '' },
          { name: 'c', url: '' },
          { name: 'd', url: '' },
        ],
      }),
    ).toBeNull()
  })

  it('transforms inline ||spoiler|| spans safely without touching HTML attributes', () => {
    const safe = sanitizeStatusHtml('<p>Darth Vader is ||Luke\'s father||!</p>')
    expect(safe).toContain('class="neo-spoiler"')
    expect(safe).toContain('Luke\'s father')
    expect(safe).not.toContain('||')
  })
})
