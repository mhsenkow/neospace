import { describe, it, expect } from 'vitest'
import { buildPostShareActions } from '../app/utils/postShareActions'
import { rssItemToStatus } from '../app/utils/rssToStatus'

describe('Holistic Polish & Wiring Pass', () => {
  it('buildPostShareActions includes Reader view for RSS and long posts, plus Bookmark Folder actions when bookmarked', () => {
    const rssItems = buildPostShareActions({
      hasSystemShare: true,
      canInteract: false,
      canQuote: false,
      isRssItem: true,
      plainTextLength: 120,
      hasStatusUrl: true,
      isBookmarked: false,
    })
    expect(rssItems.map((i) => i.id)).toEqual(['copy', 'system', 'reader', 'original'])

    const bookmarked = buildPostShareActions({
      hasSystemShare: false,
      canInteract: true,
      canQuote: true,
      isRssItem: false,
      plainTextLength: 600,
      hasStatusUrl: true,
      isBookmarked: true,
      folders: [
        { id: 'bf_1', name: 'Design', containsStatus: true },
        { id: 'bf_2', name: 'Read Later', containsStatus: false },
      ],
    })
    expect(bookmarked.map((i) => i.id)).toEqual([
      'copy',
      'quote',
      'reader',
      'folder:bf_1',
      'folder:bf_2',
      'original',
    ])
    expect(bookmarked.find((i) => i.id === 'folder:bf_1')?.label).toContain('✓')
    expect(bookmarked.find((i) => i.id === 'folder:bf_2')?.label).toContain('Save to')
  })

  it('rssItemToStatus generates a deterministic non-empty SVG monogram avatar data URI', () => {
    const status = rssItemToStatus(
      {
        id: 'hn-1',
        title: 'Test Story',
        url: 'https://news.ycombinator.com/item?id=1',
        summaryHtml: '<p>Hello world</p>',
        publishedAt: '2026-12-11T12:00:00.000Z',
        authorName: 'Stevie Bonifield',
        imageUrl: null,
      },
      {
        title: 'The Verge',
        siteUrl: 'https://www.theverge.com',
        feedUrl: 'https://www.theverge.com/rss/index.xml',
      },
    )
    expect(status._isRss).toBe(true)
    expect(status.account.avatar.startsWith('data:image/svg+xml')).toBe(true)
    expect(status.account.avatar).toContain('SB')
  })
})
