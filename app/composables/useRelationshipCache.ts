/**
 * Shared relationship cache for feed cards / activity — batch-fetch and
 * optimistic follow so many cards can show a + badge without N+1 storms.
 */
import type { mastodon } from 'masto'
import { toValue, type MaybeRefOrGetter } from 'vue'
import { activeClient } from '~/composables/useMasto'
import { useInstancesStore } from '~/stores/instances'
import { logWarn } from '~/utils/log'

const MAX_CACHE_ENTRIES = 500
const cache = reactive(new Map<string, mastodon.v1.Relationship>())
const pending = new Set<string>()
const settled = reactive(new Set<string>())
let flushTimer: ReturnType<typeof setTimeout> | null = null
const queue = new Map<string, { ownerId: string; accountId: string }>()

function scopeKey(ownerId: string, accountId: string): string {
  return `${ownerId}|${accountId}`
}

function setBounded(key: string, rel: mastodon.v1.Relationship) {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, rel)
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (!oldest) break
    cache.delete(oldest)
    settled.delete(oldest)
  }
}

export function clearRelationshipCache(ownerId?: string) {
  if (!ownerId) {
    cache.clear()
    settled.clear()
    pending.clear()
    queue.clear()
    return
  }
  const prefix = `${ownerId}|`
  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
  for (const key of [...settled]) {
    if (key.startsWith(prefix)) settled.delete(key)
  }
  for (const key of [...queue.keys()]) {
    if (key.startsWith(prefix)) queue.delete(key)
  }
}

const flush = async () => {
  flushTimer = null
  const instances = useInstancesStore()
  const activeOwner = instances.activeAccountId || ''
  const entries = [...queue.entries()].filter(
    ([key, item]) => item.accountId && item.ownerId === activeOwner && !pending.has(key) && !settled.has(key),
  )
  queue.clear()
  if (!entries.length) return
  if (!instances.hasAuthenticatedInstance || !activeOwner) {
    for (const [key] of entries) settled.add(key)
    return
  }
  for (const [key] of entries) pending.add(key)
  try {
    const client = activeClient()
    // Mastodon caps relationship lookups; chunk to stay polite
    for (let i = 0; i < entries.length; i += 40) {
      if (instances.activeAccountId !== activeOwner) return
      const chunk = entries.slice(i, i + 40)
      const rels = await client.v1.accounts.relationships.fetch({
        id: chunk.map(([, item]) => item.accountId),
      })
      if (instances.activeAccountId !== activeOwner) return
      for (const rel of rels) {
        const key = scopeKey(activeOwner, rel.id)
        setBounded(key, rel)
        settled.add(key)
      }
      for (const [key] of chunk) {
        if (!settled.has(key)) settled.add(key)
      }
    }
  } catch (e) {
    logWarn('relationship cache fetch failed', e)
    for (const [key] of entries) settled.add(key)
  } finally {
    for (const [key] of entries) pending.delete(key)
  }
}

export function useRelationshipCache() {
  const instances = useInstancesStore()
  const owner = () => instances.activeAccountId || ''

  const relationshipOf = (accountId: MaybeRefOrGetter<string | null | undefined>) =>
    computed(() => {
      const id = toValue(accountId)
      const o = owner()
      return id && o ? cache.get(scopeKey(o, id)) || null : null
    })

  const isSettled = (accountId: MaybeRefOrGetter<string | null | undefined>) =>
    computed(() => {
      const id = toValue(accountId)
      const o = owner()
      return !!id && !!o && settled.has(scopeKey(o, id))
    })

  const ensure = (accountId: string | null | undefined) => {
    const o = owner()
    if (!accountId || !o) return
    const key = scopeKey(o, accountId)
    if (settled.has(key) || pending.has(key) || queue.has(key)) return
    if (accountId === instances.currentUser?.id) {
      settled.add(key)
      return
    }
    queue.set(key, { ownerId: o, accountId })
    if (!flushTimer) flushTimer = setTimeout(() => void flush(), 80)
  }

  const follow = async (accountId: string) => {
    const o = owner()
    if (!accountId || !o || !instances.hasAuthenticatedInstance) return null
    const key = scopeKey(o, accountId)
    const prev = cache.get(key)
    const wasFollowingOrRequested = !!(prev?.following || prev?.requested)
    const optimistic: mastodon.v1.Relationship = {
      ...(prev || ({ id: accountId } as mastodon.v1.Relationship)),
      following: !wasFollowingOrRequested,
      requested: false,
    }
    // Locked accounts usually land as requested — keep optimistic following for open accounts
    setBounded(key, optimistic)
    try {
      const client = activeClient()
      if (wasFollowingOrRequested) {
        const updated = await client.v1.accounts.$select(accountId).unfollow()
        if (owner() === o) setBounded(key, updated)
        return updated
      }
      const updated = await client.v1.accounts.$select(accountId).follow()
      if (owner() === o) setBounded(key, updated)
      return updated
    } catch (e) {
      if (owner() === o) {
        if (prev) setBounded(key, prev)
        else cache.delete(key)
      }
      throw e
    } finally {
      settled.add(key)
    }
  }

  return { relationshipOf, isSettled, ensure, follow, cache, clear: clearRelationshipCache }
}
