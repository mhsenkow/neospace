/**
 * Multiplexed Mastodon Streaming API (WebSocket) manager with automatic backoff,
 * visibility/offline pausing, and clean fallback to REST polling when unavailable.
 *
 * Uses Mastodon's WebSocket multiplexing protocol (`/api/v1/streaming`):
 * one socket per (instanceOrigin, accessToken), subscribing/unsubscribing channels
 * (`user`, `direct`, `public`, `public:local`, `hashtag`, `list`) on demand.
 */
import { ref, readonly } from 'vue'
import { isOnline, isSaveDataEnabled, isDocumentHidden } from '~/utils/networkAware'
import { logWarn } from '~/utils/log'

export type MastodonStreamName =
  | 'user'
  | 'direct'
  | 'public'
  | 'public:local'
  | 'hashtag'
  | 'list'

export interface StreamChannel {
  stream: MastodonStreamName
  tag?: string
  list?: string
}

export interface StreamEventMessage {
  event: 'update' | 'status.update' | 'delete' | 'notification' | 'conversation' | 'announcement' | string
  payload: unknown
  stream: string[]
}

export type StreamListener = (msg: StreamEventMessage) => void

export interface StreamEndpoint {
  /** Unique connection key (e.g. instanceId or hostname) */
  key: string
  /** Streaming base origin (wss://streaming.example or https://example) */
  streamingBase: string
  /** Optional OAuth access token (passed via WebSocket subprotocol, never URL) */
  accessToken?: string
}

interface ChannelEntry {
  channel: StreamChannel
  listeners: Set<StreamListener>
}

interface ConnectionSlot {
  endpoint: StreamEndpoint
  ws: WebSocket | null
  channels: Map<string, ChannelEntry>
  connected: boolean
  failures: number
  reconnectTimer: ReturnType<typeof setTimeout> | null
  disabled: boolean
}

const MIN_RECONNECT_MS = 2_000
const MAX_RECONNECT_MS = 60_000
const MAX_CONSECUTIVE_FAILURES = 6

const slots = new Map<string, ConnectionSlot>()
const connectedKeys = ref<Set<string>>(new Set())
let lifecycleBound = false

export function streamChannelKey(ch: StreamChannel): string {
  if (ch.stream === 'hashtag') return `hashtag:${(ch.tag || '').toLowerCase()}`
  if (ch.stream === 'list') return `list:${ch.list || ''}`
  return ch.stream
}

export function buildStreamingWsUrl(base: string): string | null {
  try {
    const u = new URL(base)
    if (u.protocol === 'https:') u.protocol = 'wss:'
    if (u.protocol !== 'wss:') return null
    return `${u.origin}/api/v1/streaming`
  } catch {
    return null
  }
}

export function streamReconnectDelay(failures: number): number {
  const exp = Math.min(failures, 5)
  return Math.min(MAX_RECONNECT_MS, MIN_RECONNECT_MS * 2 ** exp)
}

function updateConnectedFlag(key: string, isConnected: boolean) {
  const next = new Set(connectedKeys.value)
  if (isConnected) next.add(key)
  else next.delete(key)
  connectedKeys.value = next
}

function sendControl(ws: WebSocket | null, type: 'subscribe' | 'unsubscribe', ch: StreamChannel) {
  if (!ws || ws.readyState !== 1) return
  try {
    const body: Record<string, string> = { type, stream: ch.stream }
    if (ch.tag) body.tag = ch.tag
    if (ch.list) body.list = ch.list
    ws.send(JSON.stringify(body))
  } catch {
    /* socket closing */
  }
}

function parseFrame(raw: string): StreamEventMessage | null {
  try {
    const parsed = JSON.parse(raw) as { event?: string; payload?: unknown; stream?: string[] }
    if (!parsed || typeof parsed.event !== 'string') return null
    let payload: unknown = parsed.payload
    if (typeof payload === 'string' && (payload.startsWith('{') || payload.startsWith('['))) {
      try {
        payload = JSON.parse(payload)
      } catch {
        /* keep raw string (e.g. delete status id) */
      }
    }
    return {
      event: parsed.event,
      payload,
      stream: Array.isArray(parsed.stream) ? parsed.stream : [],
    }
  } catch {
    return null
  }
}

function matchFrameToChannel(frameStreams: string[], ch: StreamChannel): boolean {
  if (!frameStreams.length) return true
  if (ch.stream === 'hashtag' && ch.tag) {
    return frameStreams.includes('hashtag') && frameStreams.includes(ch.tag.toLowerCase())
  }
  if (ch.stream === 'list' && ch.list) {
    return frameStreams.includes('list') && frameStreams.includes(ch.list)
  }
  return frameStreams.includes(ch.stream)
}

function closeSlotSocket(slot: ConnectionSlot) {
  if (slot.reconnectTimer) {
    clearTimeout(slot.reconnectTimer)
    slot.reconnectTimer = null
  }
  if (slot.ws) {
    try {
      slot.ws.onopen = null
      slot.ws.onmessage = null
      slot.ws.onerror = null
      slot.ws.onclose = null
      slot.ws.close()
    } catch {
      /* ignore */
    }
    slot.ws = null
  }
  if (slot.connected) {
    slot.connected = false
    updateConnectedFlag(slot.endpoint.key, false)
  }
}

function connectSlot(slot: ConnectionSlot) {
  if (
    slot.disabled ||
    slot.ws ||
    !slot.channels.size ||
    !isOnline() ||
    isDocumentHidden() ||
    isSaveDataEnabled() ||
    typeof WebSocket === 'undefined'
  ) {
    return
  }

  const wsUrl = buildStreamingWsUrl(slot.endpoint.streamingBase)
  if (!wsUrl) {
    slot.disabled = true
    return
  }

  try {
    const protocols = slot.endpoint.accessToken ? [slot.endpoint.accessToken] : undefined
    const ws = protocols ? new WebSocket(wsUrl, protocols) : new WebSocket(wsUrl)
    slot.ws = ws

    ws.onopen = () => {
      if (slot.ws !== ws) return
      slot.connected = true
      slot.failures = 0
      updateConnectedFlag(slot.endpoint.key, true)
      for (const entry of slot.channels.values()) {
        sendControl(ws, 'subscribe', entry.channel)
      }
    }

    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return
      const msg = parseFrame(ev.data)
      if (!msg) return
      for (const entry of slot.channels.values()) {
        if (!matchFrameToChannel(msg.stream, entry.channel)) continue
        for (const fn of [...entry.listeners]) {
          try {
            fn(msg)
          } catch (e) {
            logWarn('stream listener failed', e)
          }
        }
      }
    }

    ws.onerror = () => {
      /* handled by onclose backoff */
    }

    ws.onclose = () => {
      if (slot.ws !== ws) return
      slot.ws = null
      slot.connected = false
      updateConnectedFlag(slot.endpoint.key, false)
      if (!slot.channels.size || isDocumentHidden() || !isOnline()) return
      slot.failures += 1
      if (slot.failures >= MAX_CONSECUTIVE_FAILURES) {
        slot.disabled = true
        return
      }
      const delay = streamReconnectDelay(slot.failures - 1)
      slot.reconnectTimer = setTimeout(() => {
        slot.reconnectTimer = null
        connectSlot(slot)
      }, delay)
    }
  } catch (e) {
    logWarn('streaming websocket init failed', e)
    slot.disabled = true
  }
}

function bindLifecycle() {
  if (lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') return
  lifecycleBound = true

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      for (const slot of slots.values()) closeSlotSocket(slot)
    } else if (isOnline() && !isSaveDataEnabled()) {
      for (const slot of slots.values()) {
        slot.disabled = false
        slot.failures = 0
        connectSlot(slot)
      }
    }
  })

  window.addEventListener('offline', () => {
    for (const slot of slots.values()) closeSlotSocket(slot)
  })

  window.addEventListener('online', () => {
    if (isDocumentHidden() || isSaveDataEnabled()) return
    for (const slot of slots.values()) {
      slot.disabled = false
      slot.failures = 0
      connectSlot(slot)
    }
  })
}

export function subscribeMastodonStream(
  endpoint: StreamEndpoint,
  channel: StreamChannel,
  listener: StreamListener,
): () => void {
  bindLifecycle()
  let slot = slots.get(endpoint.key)
  if (!slot) {
    slot = {
      endpoint,
      ws: null,
      channels: new Map(),
      connected: false,
      failures: 0,
      reconnectTimer: null,
      disabled: false,
    }
    slots.set(endpoint.key, slot)
  } else {
    slot.endpoint = endpoint
  }

  const chKey = streamChannelKey(channel)
  let entry = slot.channels.get(chKey)
  const isNewChannel = !entry
  if (!entry) {
    entry = { channel, listeners: new Set() }
    slot.channels.set(chKey, entry)
  }
  entry.listeners.add(listener)

  if (slot.connected && isNewChannel) {
    sendControl(slot.ws, 'subscribe', channel)
  } else if (!slot.ws && !slot.disabled) {
    connectSlot(slot)
  }

  return () => {
    const current = slots.get(endpoint.key)
    if (!current) return
    const chEntry = current.channels.get(chKey)
    if (!chEntry) return
    chEntry.listeners.delete(listener)
    if (!chEntry.listeners.size) {
      current.channels.delete(chKey)
      sendControl(current.ws, 'unsubscribe', channel)
    }
    if (!current.channels.size) {
      closeSlotSocket(current)
      slots.delete(endpoint.key)
    }
  }
}

export function isStreamConnected(key: string): boolean {
  return connectedKeys.value.has(key)
}

export function useMastodonStream() {
  return {
    connectedKeys: readonly(connectedKeys),
    subscribe: subscribeMastodonStream,
    isConnected: isStreamConnected,
  }
}

export function _resetStreamsForTest() {
  for (const slot of slots.values()) closeSlotSocket(slot)
  slots.clear()
  connectedKeys.value = new Set()
}
