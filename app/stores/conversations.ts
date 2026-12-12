/**
 * Mastodon direct-message conversations (visibility: direct threads).
 * @see https://docs.joinmastodon.org/methods/conversations/
 */

import { defineStore } from 'pinia'
import type { mastodon } from 'masto'
import { activeClient, clientFor } from '~/composables/useMasto'
import { useInstancesStore } from './instances'
import { shouldPollNow, pollingMultiplier } from '~/utils/networkAware'
import { logWarn } from '~/utils/log'
import { dmPreviewText, findExactOneToOne } from '~/utils/dmHelpers'
import { findThreadConversation } from '~/utils/dmThread'

const PAGE_LIMIT = 40
const POLL_MS = 45_000
const POLL_BACKOFF_MAX_MS = 180_000

interface ConversationsState {
  conversations: mastodon.v1.Conversation[]
  isLoading: boolean
  isRefreshing: boolean
  isLoadingMore: boolean
  hasMore: boolean
  error: string | null
  loadMoreError: string | null
  quietRefreshFailures: number
}

type LiveRefreshStop = () => void

let pollTimer: ReturnType<typeof setTimeout> | null = null
let focusHandler: (() => void) | null = null
let pollConsumers = 0
let fetchSeq = 0
let pollIntervalMs = POLL_MS

/** Account the cached list belongs to — switching accounts must not mix inboxes */
let listAccountId: string | null = null

/** previewFor runs per row per render — memoize by status (objects are replaced on update) */
const previewCache = new WeakMap<object, string>()

/**
 * The inbox belongs to the active account. activeClient() honours a page's
 * read-account override (status/profile opened from another account's
 * notification) — polling through it would merge that account's DMs in here.
 */
function inboxClient(): mastodon.rest.Client {
  const id = useInstancesStore().activeAccountId
  return id ? clientFor(id) : activeClient()
}

export const useConversationsStore = defineStore('conversations', {
  state: (): ConversationsState => ({
    conversations: [],
    isLoading: false,
    isRefreshing: false,
    isLoadingMore: false,
    hasMore: true,
    error: null,
    loadMoreError: null,
    quietRefreshFailures: 0,
  }),

  getters: {
    unreadCount: (state): number =>
      state.conversations.filter((c) => c.unread).length,

    badgeLabel(): string {
      const n = this.unreadCount
      if (n <= 0) return ''
      return n > 99 ? '99+' : String(n)
    },
  },

  actions: {
    async fetchConversations(opts: boolean | { force?: boolean; quiet?: boolean } = false) {
      const force = typeof opts === 'boolean' ? opts : !!opts.force
      const quiet = typeof opts === 'object' && !!opts.quiet
      const instancesStore = useInstancesStore()
      if (!instancesStore.hasAuthenticatedInstance) {
        this.conversations = []
        this.hasMore = false
        return
      }
      if ((this.isLoading || this.isRefreshing) && !force) return

      const accountId = instancesStore.activeAccountId
      if (accountId !== listAccountId) {
        this.conversations = []
        this.hasMore = true
        listAccountId = accountId
      }
      const seq = ++fetchSeq
      if (!quiet) {
        if (this.conversations.length) this.isRefreshing = true
        else this.isLoading = true
      }
      this.error = null
      try {
        const client = inboxClient()
        const items = await client.v1.conversations.list({
          limit: PAGE_LIMIT,
        })
        if (seq !== fetchSeq) return
        const page = Array.isArray(items) ? items : []
        const pageIds = new Set(page.map((c) => c.id))
        const older = this.conversations.filter((c) => !pageIds.has(c.id))
        const hadExtraPages = older.length > 0
        this.conversations = [...page, ...older]
        if (!hadExtraPages) {
          this.hasMore = page.length >= PAGE_LIMIT
        }
        if (quiet) {
          this.quietRefreshFailures = 0
          pollIntervalMs = POLL_MS
        }
      } catch (e: unknown) {
        if (seq !== fetchSeq) return
        const message = e instanceof Error ? e.message : 'Could not load messages'
        if (!quiet) this.error = message
        else {
          this.quietRefreshFailures += 1
          pollIntervalMs = Math.min(POLL_BACKOFF_MAX_MS, POLL_MS * 2 ** this.quietRefreshFailures)
        }
        logWarn('conversations fetch failed:', e)
      } finally {
        if (seq === fetchSeq) {
          this.isLoading = false
          this.isRefreshing = false
        }
      }
    },

    async loadMore() {
      if (!this.hasMore || this.isLoadingMore || this.isLoading) return
      const last = this.conversations[this.conversations.length - 1]
      if (!last?.id) {
        this.hasMore = false
        return
      }
      this.isLoadingMore = true
      this.loadMoreError = null
      const seq = fetchSeq
      try {
        const client = inboxClient()
        const items = await client.v1.conversations.list({
          limit: PAGE_LIMIT,
          maxId: last.id,
        })
        // A refresh / account switch landed meanwhile — this page is stale
        if (seq !== fetchSeq) return
        const batch = Array.isArray(items) ? items : []
        const seen = new Set(this.conversations.map((c) => c.id))
        const fresh = batch.filter((c) => !seen.has(c.id))
        this.conversations = [...this.conversations, ...fresh]
        this.hasMore = batch.length >= PAGE_LIMIT
      } catch (e: unknown) {
        logWarn('conversations loadMore failed:', e)
        this.loadMoreError = e instanceof Error ? e.message : 'Could not load more'
      } finally {
        this.isLoadingMore = false
      }
    },

    markReadLocal(conversationId: string) {
      const idx = this.conversations.findIndex((c) => c.id === conversationId)
      if (idx !== -1 && this.conversations[idx]?.unread) {
        this.conversations[idx] = { ...this.conversations[idx]!, unread: false }
      }
    },

    async markRead(conversationId: string) {
      this.markReadLocal(conversationId)
      try {
        const client = inboxClient()
        const updated = await client.v1.conversations.$select(conversationId).read()
        const idx = this.conversations.findIndex((c) => c.id === conversationId)
        if (idx !== -1) {
          this.conversations[idx] = updated
        }
      } catch (e) {
        logWarn('mark conversation read failed:', e)
      }
    },

    async markReadForThread(opts: {
      statusIds: string[]
      accountIds: string[]
    }) {
      if (!this.conversations.length) {
        await this.fetchConversations({ quiet: true })
      }
      const match = findThreadConversation(this.conversations, opts)

      if (match?.unread) await this.markRead(match.id)
    },

    findDirectWith(accountId: string): mastodon.v1.Conversation | null {
      return findExactOneToOne(this.conversations, accountId)
    },

    async remove(conversationId: string) {
      // Optimistic: the row leaves immediately, and comes back in place if the server refuses
      const index = this.conversations.findIndex((c) => c.id === conversationId)
      const removed = index === -1 ? null : this.conversations[index]!
      if (removed) this.conversations = this.conversations.filter((c) => c.id !== conversationId)
      try {
        const client = inboxClient()
        await client.v1.conversations.$select(conversationId).remove()
      } catch (e: unknown) {
        if (removed && !this.conversations.some((c) => c.id === conversationId)) {
          const next = [...this.conversations]
          next.splice(Math.min(index, next.length), 0, removed)
          this.conversations = next
        }
        this.error = e instanceof Error ? e.message : 'Could not remove conversation'
        throw e
      }
    },

    async refreshUnreadBadge() {
      await this.fetchConversations({ force: true, quiet: true })
    },

    previewFor(c: mastodon.v1.Conversation, myId?: string | null, myAcct?: string | null): string {
      const status = c.lastStatus
      if (!status) return 'No messages yet'
      let clipped = previewCache.get(status)
      if (clipped === undefined) {
        // Incoming DMs open with "@me" — strip our own handle too
        const participantAccts = [...(c.accounts || []).map((a) => a.acct), myAcct || '']
        clipped = dmPreviewText(status, participantAccts)
        previewCache.set(status, clipped)
      }
      if (!clipped) return 'No messages yet'
      const mine =
        (!!myId && status.account.id === myId) ||
        (!!myAcct && status.account.acct?.toLowerCase() === myAcct.toLowerCase())
      return mine ? `You: ${clipped}` : clipped
    },

    startLiveRefresh(): LiveRefreshStop {
      pollConsumers += 1
      if (pollTimer) {
        return () => this.stopLiveRefresh()
      }

      let lastTickAt = 0
      const tick = () => {
        const instancesStore = useInstancesStore()
        if (!instancesStore.hasAuthenticatedInstance) return
        if (!shouldPollNow()) return
        // Returning to the tab fires both visibilitychange and focus — one fetch is enough
        const now = Date.now()
        if (now - lastTickAt < 5000) return
        lastTickAt = now
        void this.fetchConversations({ quiet: true, force: true })
      }

      // Self-rescheduling so failure backoff (pollIntervalMs) actually applies
      const schedule = () => {
        pollTimer = setTimeout(() => {
          tick()
          if (pollTimer) schedule()
        }, Math.round(pollIntervalMs * pollingMultiplier()))
      }
      schedule()
      focusHandler = () => {
        if (typeof document !== 'undefined' && !document.hidden) tick()
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', focusHandler)
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', focusHandler)
      }
      return () => this.stopLiveRefresh()
    },

    /** Logout / session end — clear polling even if consumers weren't balanced. */
    haltLiveRefresh() {
      pollConsumers = 0
      if (pollTimer) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      if (focusHandler) {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', focusHandler)
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', focusHandler)
        }
        focusHandler = null
      }
    },

    stopLiveRefresh() {
      pollConsumers = Math.max(0, pollConsumers - 1)
      if (pollConsumers > 0) return
      if (pollTimer) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      if (focusHandler) {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', focusHandler)
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('focus', focusHandler)
        }
        focusHandler = null
      }
    },

    resetQuietRefreshFailures() {
      this.quietRefreshFailures = 0
      pollIntervalMs = POLL_MS
    },
  },
})
