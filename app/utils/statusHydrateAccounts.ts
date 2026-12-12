import type { mastodon } from 'masto'

/** Fetch account records in small parallel batches (DM mention hydration). */
export async function hydrateAccountsById(
  client: mastodon.rest.Client,
  ids: string[],
  opts?: { batchSize?: number; epoch?: number; isStale?: () => boolean },
): Promise<Record<string, mastodon.v1.Account>> {
  const batchSize = opts?.batchSize ?? 4
  const unique = [...new Set(ids.filter(Boolean))]
  const out: Record<string, mastodon.v1.Account> = {}
  for (let i = 0; i < unique.length; i += batchSize) {
    if (opts?.isStale?.()) break
    const chunk = unique.slice(i, i + batchSize)
    const results = await Promise.all(
      chunk.map((id) =>
        client.v1.accounts
          .$select(id)
          .fetch()
          .then((account) => ({ id, account }))
          .catch(() => null),
      ),
    )
    if (opts?.isStale?.()) break
    for (const row of results) {
      if (row?.account?.id) out[row.id] = row.account
    }
  }
  return out
}