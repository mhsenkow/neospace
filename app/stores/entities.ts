/**
 * Account-scoped normalized entity cache for Mastodon statuses & accounts.
 * Keeps optimistic state (favourited, reblogged, bookmarked, counts, edits)
 * coherent across multi-column boards, thread views, and overlay sheets.
 */
import { reactive } from 'vue'
import { defineStore } from 'pinia'
import type { mastodon } from 'masto'

const MAX_STATUSES = 1200

export interface StatusPatch {
  favourited?: boolean
  favouritesCount?: number
  reblogged?: boolean
  reblogsCount?: number
  bookmarked?: boolean
  repliesCount?: number
  content?: string
  spoilerText?: string
  editedAt?: string | null
}

function entityKey(ownerId: string, statusId: string): string {
  return `${ownerId}|${statusId}`
}

export const useEntitiesStore = defineStore('entities', () => {
  const statuses = reactive(new Map<string, mastodon.v1.Status>())
  const patches = reactive(new Map<string, StatusPatch>())

  function upsertStatus(ownerId: string, status: mastodon.v1.Status) {
    if (!ownerId || !status?.id) return
    const key = entityKey(ownerId, status.id)
    if (statuses.has(key)) statuses.delete(key)
    statuses.set(key, status)
    while (statuses.size > MAX_STATUSES) {
      const oldest = statuses.keys().next().value
      if (!oldest) break
      statuses.delete(oldest)
      patches.delete(oldest)
    }
  }

  function upsertStatuses(ownerId: string, list: mastodon.v1.Status[]) {
    for (const s of list) {
      upsertStatus(ownerId, s)
      if (s.reblog) upsertStatus(ownerId, s.reblog)
    }
  }

  function patchStatus(ownerId: string, statusId: string, patch: StatusPatch) {
    if (!ownerId || !statusId) return
    const key = entityKey(ownerId, statusId)
    const prev = patches.get(key) || {}
    patches.set(key, { ...prev, ...patch })
    const existing = statuses.get(key)
    if (existing) {
      statuses.set(key, { ...existing, ...patch })
    }
  }

  function getPatch(ownerId: string, statusId: string): StatusPatch | null {
    if (!ownerId || !statusId) return null
    return patches.get(entityKey(ownerId, statusId)) || null
  }

  function getStatus(ownerId: string, statusId: string): mastodon.v1.Status | null {
    if (!ownerId || !statusId) return null
    return statuses.get(entityKey(ownerId, statusId)) || null
  }

  function clearForAccount(ownerId?: string) {
    if (!ownerId) {
      statuses.clear()
      patches.clear()
      return
    }
    const prefix = `${ownerId}|`
    for (const k of [...statuses.keys()]) {
      if (k.startsWith(prefix)) statuses.delete(k)
    }
    for (const k of [...patches.keys()]) {
      if (k.startsWith(prefix)) patches.delete(k)
    }
  }

  return {
    statuses,
    patches,
    upsertStatus,
    upsertStatuses,
    patchStatus,
    getPatch,
    getStatus,
    clearForAccount,
  }
})
