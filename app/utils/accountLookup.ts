/**
 * Shared Mastodon account lookup (`accounts.lookup` with fallback to `v2.search`).
 * Replaces duplicate implementations across stores/status.ts, stores/profile.ts, and composables.
 */
import type { mastodon } from 'masto'

export async function resolveAccountOnClient(
  client: mastodon.rest.Client,
  acct: string,
): Promise<mastodon.v1.Account | null> {
  const clean = acct.replace(/^@/, '').trim()
  if (!clean) return null
  try {
    return await client.v1.accounts.lookup({ acct: clean })
  } catch {
    /* lookup not supported on some forks or account not yet cached locally */
  }
  try {
    const res = await client.v2.search.list({
      q: clean,
      type: 'accounts',
      resolve: true,
      limit: 5,
    })
    const needle = clean.toLowerCase()
    return (
      res.accounts.find((a) => a.acct.toLowerCase() === needle) ||
      res.accounts.find((a) => a.username.toLowerCase() === needle) ||
      res.accounts[0] ||
      null
    )
  } catch {
    return null
  }
}
