/**
 * Mastodon 4.3+ Notification Filtering Policy (`/api/v2/notifications/policy`),
 * Notification Requests (`/api/v1/notifications/requests`), and v2 Group Actor
 * expansion (`/api/v2/notifications/:group_key/accounts`).
 */
import type { mastodon } from 'masto'

export type NotificationFilterAction = 'accept' | 'filter' | 'drop'

export interface NotificationPolicy {
  forNotFollowing: NotificationFilterAction
  forNotFollowers: NotificationFilterAction
  forNewAccounts: NotificationFilterAction
  forPrivateMentions: NotificationFilterAction
  forLimitedAccounts: NotificationFilterAction
  summary: {
    pendingRequestsCount: number
    pendingNotificationsCount: number
  }
}

export interface NotificationRequest {
  id: string
  createdAt: string
  updatedAt: string
  notificationsCount: number
  account: mastodon.v1.Account
  lastStatus?: mastodon.v1.Status | null
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  }
}

function normalizePolicy(raw: Record<string, unknown>): NotificationPolicy {
  const pick = (camel: string, snake: string): NotificationFilterAction => {
    const v = raw[camel] ?? raw[snake]
    return v === 'accept' || v === 'filter' || v === 'drop' ? v : 'accept'
  }
  const summary = (raw.summary || {}) as Record<string, unknown>
  return {
    forNotFollowing: pick('forNotFollowing', 'for_not_following'),
    forNotFollowers: pick('forNotFollowers', 'for_not_followers'),
    forNewAccounts: pick('forNewAccounts', 'for_new_accounts'),
    forPrivateMentions: pick('forPrivateMentions', 'for_private_mentions'),
    forLimitedAccounts: pick('forLimitedAccounts', 'for_limited_accounts'),
    summary: {
      pendingRequestsCount: Number(summary.pendingRequestsCount ?? summary.pending_requests_count ?? 0),
      pendingNotificationsCount: Number(summary.pendingNotificationsCount ?? summary.pending_notifications_count ?? 0),
    },
  }
}

export async function fetchNotificationPolicy(
  baseUrl: string,
  token: string,
): Promise<NotificationPolicy> {
  const origin = baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${origin}/api/v2/notifications/policy`, {
    headers: authHeaders(token),
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`Notification policy unavailable (${res.status})`)
  return normalizePolicy((await res.json()) as Record<string, unknown>)
}

export async function updateNotificationPolicy(
  baseUrl: string,
  token: string,
  patch: Partial<Omit<NotificationPolicy, 'summary'>>,
): Promise<NotificationPolicy> {
  const origin = baseUrl.replace(/\/+$/, '')
  const body: Record<string, NotificationFilterAction> = {}
  if (patch.forNotFollowing) body.for_not_following = patch.forNotFollowing
  if (patch.forNotFollowers) body.for_not_followers = patch.forNotFollowers
  if (patch.forNewAccounts) body.for_new_accounts = patch.forNewAccounts
  if (patch.forPrivateMentions) body.for_private_mentions = patch.forPrivateMentions
  if (patch.forLimitedAccounts) body.for_limited_accounts = patch.forLimitedAccounts

  const res = await fetch(`${origin}/api/v2/notifications/policy`, {
    method: 'PATCH',
    headers: { ...authHeaders(token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`Couldn’t update notification policy (${res.status})`)
  return normalizePolicy((await res.json()) as Record<string, unknown>)
}

export async function fetchNotificationRequests(
  baseUrl: string,
  token: string,
  limit = 40,
): Promise<NotificationRequest[]> {
  const origin = baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${origin}/api/v1/notifications/requests?limit=${limit}`, {
    headers: authHeaders(token),
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`Notification requests unavailable (${res.status})`)
  const rows = (await res.json()) as Array<Record<string, unknown>>
  return rows.map((r) => ({
    id: String(r.id || ''),
    createdAt: String(r.created_at ?? r.createdAt ?? ''),
    updatedAt: String(r.updated_at ?? r.updatedAt ?? ''),
    notificationsCount: Number(r.notifications_count ?? r.notificationsCount ?? 0),
    account: r.account as mastodon.v1.Account,
    lastStatus: (r.last_status ?? r.lastStatus ?? null) as mastodon.v1.Status | null,
  }))
}

export async function resolveNotificationRequest(
  baseUrl: string,
  token: string,
  requestId: string,
  action: 'accept' | 'dismiss',
): Promise<void> {
  const origin = baseUrl.replace(/\/+$/, '')
  const res = await fetch(
    `${origin}/api/v1/notifications/requests/${encodeURIComponent(requestId)}/${action}`,
    {
      method: 'POST',
      headers: authHeaders(token),
      signal: AbortSignal.timeout(12_000),
    },
  )
  if (!res.ok) throw new Error(`Couldn’t ${action} notification request (${res.status})`)
}

export async function fetchNotificationGroupAccounts(
  baseUrl: string,
  token: string,
  groupKey: string,
): Promise<mastodon.v1.Account[]> {
  const origin = baseUrl.replace(/\/+$/, '')
  const res = await fetch(
    `${origin}/api/v2/notifications/${encodeURIComponent(groupKey)}/accounts`,
    {
      headers: authHeaders(token),
      signal: AbortSignal.timeout(12_000),
    },
  )
  if (!res.ok) throw new Error(`Couldn’t load grouped accounts (${res.status})`)
  return (await res.json()) as mastodon.v1.Account[]
}
