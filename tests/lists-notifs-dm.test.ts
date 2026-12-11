import { describe, expect, it, vi } from 'vitest'
import { findAddedDmHandles } from '~/utils/dmMentions'
import { fetchNotificationPolicy, updateNotificationPolicy } from '~/utils/notifPolicy'

describe('Subject 8: Lists, Notification v2 Policy, and DM @handle privacy guard', () => {
  it('detects third-party @handles added to a DM while ignoring existing participants and self', () => {
    expect(
      findAddedDmHandles('Hey @alice, should we loop in @carol@remote.social?', ['alice@local.social'], 'me@local.social'),
    ).toEqual(['carol@remote.social'])

    expect(
      findAddedDmHandles('Just @alice and @me here', ['alice@local.social'], 'me@local.social'),
    ).toEqual([])

    expect(
      findAddedDmHandles('Email me at bob@example.com or ping @dave!', ['alice'], 'me'),
    ).toEqual(['dave'])
  })

  it('fetches and normalizes Mastodon 4.3+ notification policy', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        for_not_following: 'filter',
        for_not_followers: 'accept',
        for_new_accounts: 'filter',
        for_private_mentions: 'drop',
        for_limited_accounts: 'drop',
        summary: { pending_requests_count: 3, pending_notifications_count: 7 },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const policy = await fetchNotificationPolicy('https://mastodon.social', 'tok')
    expect(policy.forNotFollowing).toBe('filter')
    expect(policy.forPrivateMentions).toBe('drop')
    expect(policy.summary.pendingRequestsCount).toBe(3)

    await updateNotificationPolicy('https://mastodon.social', 'tok', { forNewAccounts: 'drop' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})
