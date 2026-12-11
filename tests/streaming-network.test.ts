import { afterEach, describe, expect, it, vi } from 'vitest'
import { mapInstanceConfig, normalizeStreamingUrl } from '~/utils/instanceInfo'
import { isOnline, isSaveDataEnabled, pollingMultiplier, shouldPollNow } from '~/utils/networkAware'
import {
  _resetStreamsForTest,
  buildStreamingWsUrl,
  isStreamConnected,
  streamChannelKey,
  streamReconnectDelay,
  subscribeMastodonStream,
} from '~/composables/useMastodonStream'

class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: (() => void) | null = null
  closed = false

  constructor(
    public url: string,
    public protocols?: string[],
  ) {
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  open() {
    this.readyState = 1
    this.onopen?.()
  }

  emitMessage(data: unknown) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) })
  }

  close() {
    this.closed = true
    this.readyState = 3
    this.onclose?.()
  }
}

describe('Subject 2: Mastodon Streaming & Network-Aware Polling', () => {
  afterEach(() => {
    _resetStreamsForTest()
    FakeWebSocket.instances = []
    vi.unstubAllGlobals()
  })

  it('normalizes and captures streamingUrl from v2 instance config', () => {
    expect(normalizeStreamingUrl('wss://streaming.mastodon.social')).toBe(
      'wss://streaming.mastodon.social',
    )
    expect(normalizeStreamingUrl('https://mastodon.social/api/v1/streaming')).toBe(
      'wss://mastodon.social',
    )
    expect(normalizeStreamingUrl('http://insecure.example')).toBeUndefined()

    const mapped = mapInstanceConfig({
      title: 'Test',
      configuration: {
        urls: { streaming: 'wss://stream.example.social' },
      },
    })
    expect(mapped.streamingUrl).toBe('wss://stream.example.social')
  })

  it('adapts polling multiplier for Save-Data / 2G and offline state', () => {
    vi.stubGlobal('navigator', { onLine: true, connection: { saveData: false, effectiveType: '4g' } })
    expect(isOnline()).toBe(true)
    expect(isSaveDataEnabled()).toBe(false)
    expect(pollingMultiplier()).toBe(1)
    expect(shouldPollNow()).toBe(true)

    vi.stubGlobal('navigator', { onLine: true, connection: { saveData: true, effectiveType: '4g' } })
    expect(isSaveDataEnabled()).toBe(true)
    expect(pollingMultiplier()).toBe(2.5)

    vi.stubGlobal('navigator', { onLine: false })
    expect(isOnline()).toBe(false)
    expect(shouldPollNow()).toBe(false)
  })

  it('multiplexes channels over one WebSocket, dispatches parsed events, and tears down cleanly', () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    vi.stubGlobal('navigator', { onLine: true })

    expect(buildStreamingWsUrl('https://mastodon.social')).toBe(
      'wss://mastodon.social/api/v1/streaming',
    )
    expect(streamChannelKey({ stream: 'hashtag', tag: 'Rust' })).toBe('hashtag:rust')
    expect(streamReconnectDelay(0)).toBe(2000)
    expect(streamReconnectDelay(4)).toBe(32000)

    const userEvents: unknown[] = []
    const tagEvents: unknown[] = []

    const unsubUser = subscribeMastodonStream(
      { key: 'acc1', streamingBase: 'wss://stream.example', accessToken: 'tok-123' },
      { stream: 'user' },
      (m) => userEvents.push(m),
    )
    const unsubTag = subscribeMastodonStream(
      { key: 'acc1', streamingBase: 'wss://stream.example', accessToken: 'tok-123' },
      { stream: 'hashtag', tag: 'design' },
      (m) => tagEvents.push(m),
    )

    expect(FakeWebSocket.instances).toHaveLength(1)
    const ws = FakeWebSocket.instances[0]!
    expect(ws.protocols).toEqual(['tok-123'])

    ws.open()
    expect(isStreamConnected('acc1')).toBe(true)
    expect(ws.sent.map((s) => JSON.parse(s))).toEqual([
      { type: 'subscribe', stream: 'user' },
      { type: 'subscribe', stream: 'hashtag', tag: 'design' },
    ])

    ws.emitMessage({
      stream: ['user'],
      event: 'update',
      payload: JSON.stringify({ id: '999', content: '<p>hi</p>' }),
    })
    expect(userEvents).toHaveLength(1)
    expect((userEvents[0] as { payload: { id: string } }).payload.id).toBe('999')
    expect(tagEvents).toHaveLength(0)

    unsubTag()
    expect(JSON.parse(ws.sent.at(-1)!)).toEqual({
      type: 'unsubscribe',
      stream: 'hashtag',
      tag: 'design',
    })
    expect(ws.closed).toBe(false)

    unsubUser()
    expect(ws.closed).toBe(true)
    expect(isStreamConnected('acc1')).toBe(false)
  })
})
