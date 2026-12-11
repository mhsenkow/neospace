import { describe, expect, it } from 'vitest'
import { discoverFeedLinks, isBlockedRssHost } from '../shared/rssParser'
import { buildOpml, parseOpml } from '~/utils/opml'
import { buildWorkspaceBackup, parseWorkspaceBackup } from '~/utils/workspaceBackup'
import { _resetRssReadCacheForTest, isRssItemRead, markRssItemRead, markRssItemsRead } from '~/utils/rssReadState'

describe('Subject 9: RSS autodiscovery, OPML, Workspace Backup & Read State', () => {
  it('discovers RSS/Atom feed links from HTML pages and rejects unsafe targets', () => {
    const html = `
      <html><head>
        <link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml" />
        <link rel="alternate" type="application/atom+xml" href="https://127.0.0.1/evil.xml" />
        <link rel="stylesheet" href="/style.css" />
      </head></html>
    `
    expect(discoverFeedLinks(html, 'https://example.org/blog/')).toEqual([
      'https://example.org/feed.xml',
    ])
  })

  it('blocks extended IPv4/IPv6 SSRF ranges including hex-mapped ::ffff:', () => {
    expect(isBlockedRssHost('224.0.0.1')).toBe(true)
    expect(isBlockedRssHost('240.0.0.1')).toBe(true)
    expect(isBlockedRssHost('198.18.0.1')).toBe(true)
    expect(isBlockedRssHost('::ffff:7f00:1')).toBe(true)
    expect(isBlockedRssHost('64:ff9b::1')).toBe(true)
    expect(isBlockedRssHost('0:0:0:0:0:0:0:1')).toBe(true)
    expect(isBlockedRssHost('feeds.example.org')).toBe(false)
  })

  it('round-trips OPML 2.0 subscriptions and filters unsafe URLs', () => {
    const xml = buildOpml([
      { title: 'Daring & Fireball', xmlUrl: 'https://daringfireball.net/feeds/main', htmlUrl: 'https://daringfireball.net' },
      { title: 'Blocked', xmlUrl: 'http://127.0.0.1/feed.xml' },
    ])
    const parsed = parseOpml(xml)
    expect(parsed).toHaveLength(1)
    expect(parsed[0]?.title).toBe('Daring & Fireball')
    expect(parsed[0]?.xmlUrl).toBe('https://daringfireball.net/feeds/main')
  })

  it('builds and validates unified workspace backup JSON', () => {
    const backup = buildWorkspaceBackup({
      appearance: { theme: 'dark' },
      columns: [{ id: 'c1', feedType: 'home' }],
      packs: [],
      algorithms: [],
    })
    const parsed = parseWorkspaceBackup(JSON.stringify(backup))
    expect(parsed?.app).toBe('loomspace')
    expect(parsed?.appearance).toEqual({ theme: 'dark' })
    expect(parseWorkspaceBackup('{"v":999}')).toBeNull()
  })

  it('tracks RSS read/unread state', () => {
    _resetRssReadCacheForTest()
    expect(isRssItemRead('rss_1')).toBe(false)
    markRssItemRead('rss_1')
    expect(isRssItemRead('rss_1')).toBe(true)
    markRssItemsRead(['rss_2', 'rss_3'])
    expect(isRssItemRead('rss_3')).toBe(true)
  })
})
