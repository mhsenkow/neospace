import { describe, expect, it } from 'vitest'
import {
  _resetFlipPreloadForTest,
  collectUpcomingMediaUrls,
  flipPreloadRetainUrls,
} from '~/utils/flipPreload'
import { useSessionMediaMute } from '~/composables/useSessionMediaMute'
import type { mastodon } from 'masto'

function mediaStatus(id: string, previewUrl: string): mastodon.v1.Status {
  return {
    id,
    mediaAttachments: [{ id: `m-${id}`, previewUrl, url: previewUrl }],
  } as unknown as mastodon.v1.Status
}

describe('Social UX Wave 5: Flip N+2 preloading & session-wide video mute', () => {
  it('collects N+1 and N+2 preview URLs for upcoming Flip slides', () => {
    _resetFlipPreloadForTest()
    const list = [
      mediaStatus('0', 'https://cdn.example/0.jpg'),
      mediaStatus('1', 'https://cdn.example/1.jpg'),
      mediaStatus('2', 'https://cdn.example/2.jpg'),
      mediaStatus('3', 'https://cdn.example/3.jpg'),
    ]
    expect(collectUpcomingMediaUrls(list, 0, 2)).toEqual([
      'https://cdn.example/1.jpg',
      'https://cdn.example/2.jpg',
    ])
    expect(collectUpcomingMediaUrls(list, 3, 2)).toEqual([])
  })

  it('retains preload URLs only for mounted slides and upcoming lookahead', () => {
    _resetFlipPreloadForTest()
    const list = [
      mediaStatus('0', 'https://cdn.example/0.jpg'),
      mediaStatus('1', 'https://cdn.example/1.jpg'),
      mediaStatus('2', 'https://cdn.example/2.jpg'),
      mediaStatus('3', 'https://cdn.example/3.jpg'),
      mediaStatus('4', 'https://cdn.example/4.jpg'),
    ]
    const keep = flipPreloadRetainUrls(list, 4, 2, 2)
    expect(keep.has('https://cdn.example/0.jpg')).toBe(false)
    expect(keep.has('https://cdn.example/4.jpg')).toBe(true)
    expect(keep.has('https://cdn.example/2.jpg')).toBe(true)
  })

  it('syncs video mute state across all mounted players in a session', () => {
    const a = useSessionMediaMute()
    const b = useSessionMediaMute()
    a.setMuted(true)
    expect(b.muted.value).toBe(true)
    a.toggleMuted()
    expect(b.muted.value).toBe(false)
    b.setMuted(true)
    expect(a.muted.value).toBe(true)
  })
})
