/**
 * Full Mastodon Lists CRUD for the signed-in account (board columns, drawer chrome,
 * list management, and adding/removing accounts on profiles).
 */
import type { mastodon } from 'masto'
import { useInstancesStore } from '~/stores/instances'

export type ListRepliesPolicy = 'followed' | 'list' | 'none'

export type MastodonListRow = {
  id: string
  title: string
  repliesPolicy?: ListRepliesPolicy
  exclusive?: boolean
}

export function useMastodonLists() {
  const instances = useInstancesStore()
  const lists = useState<MastodonListRow[]>('neo-mastodon-lists', () => [])
  const loading = useState('neo-mastodon-lists-loading', () => false)
  const loadedFor = useState<string | null>('neo-mastodon-lists-account', () => null)
  const error = useState<string | null>('neo-mastodon-lists-error', () => null)

  const activeClientOrThrow = () => {
    const accountId = instances.activeAccountId
    if (!accountId || !instances.isAuthenticated) {
      throw new Error('Sign in to manage lists')
    }
    return { accountId, client: instances.getClient(accountId) }
  }

  const refresh = async (force = false) => {
    const accountId = instances.activeAccountId
    if (!accountId || !instances.isAuthenticated) {
      lists.value = []
      loadedFor.value = null
      return
    }
    if (!force && loadedFor.value === accountId && lists.value.length) return
    loading.value = true
    error.value = null
    try {
      const client = instances.getClient(accountId)
      const rows: MastodonListRow[] = []
      for await (const batch of client.v1.lists.list()) {
        const chunk = (Array.isArray(batch) ? batch : [batch]) as mastodon.v1.List[]
        for (const list of chunk) {
          if (list?.id && list.title) {
            rows.push({
              id: list.id,
              title: list.title,
              repliesPolicy: list.repliesPolicy as ListRepliesPolicy | undefined,
              exclusive: (list as mastodon.v1.List & { exclusive?: boolean }).exclusive,
            })
          }
        }
        if (rows.length >= 40) break
      }
      lists.value = rows
      loadedFor.value = accountId
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Couldn’t load lists'
    } finally {
      loading.value = false
    }
  }

  const createList = async (
    title: string,
    opts?: { repliesPolicy?: ListRepliesPolicy; exclusive?: boolean },
  ): Promise<MastodonListRow> => {
    const clean = title.trim()
    if (!clean) throw new Error('List title is required')
    const { client } = activeClientOrThrow()
    const created = await client.v1.lists.create({
      title: clean,
      ...(opts?.repliesPolicy ? { repliesPolicy: opts.repliesPolicy } : {}),
      ...(opts?.exclusive !== undefined ? { exclusive: opts.exclusive } : {}),
    } as mastodon.rest.v1.CreateListParams)
    const row: MastodonListRow = {
      id: created.id,
      title: created.title,
      repliesPolicy: created.repliesPolicy as ListRepliesPolicy | undefined,
      exclusive: (created as mastodon.v1.List & { exclusive?: boolean }).exclusive,
    }
    lists.value = [...lists.value, row]
    return row
  }

  const updateList = async (
    id: string,
    patch: { title: string; repliesPolicy?: ListRepliesPolicy; exclusive?: boolean },
  ): Promise<MastodonListRow> => {
    const clean = patch.title.trim()
    if (!clean) throw new Error('List title is required')
    const { client } = activeClientOrThrow()
    const updated = await client.v1.lists.$select(id).update({
      title: clean,
      ...(patch.repliesPolicy ? { repliesPolicy: patch.repliesPolicy } : {}),
      ...(patch.exclusive !== undefined ? { exclusive: patch.exclusive } : {}),
    } as mastodon.rest.v1.UpdateListParams)
    const row: MastodonListRow = {
      id: updated.id,
      title: updated.title,
      repliesPolicy: updated.repliesPolicy as ListRepliesPolicy | undefined,
      exclusive: (updated as mastodon.v1.List & { exclusive?: boolean }).exclusive,
    }
    lists.value = lists.value.map((l) => (l.id === id ? row : l))
    return row
  }

  const deleteList = async (id: string): Promise<void> => {
    const { client } = activeClientOrThrow()
    await client.v1.lists.$select(id).remove()
    lists.value = lists.value.filter((l) => l.id !== id)
  }

  const listAccounts = async (listId: string): Promise<mastodon.v1.Account[]> => {
    const { client } = activeClientOrThrow()
    const out: mastodon.v1.Account[] = []
    for await (const batch of client.v1.lists.$select(listId).accounts.list({ limit: 80 })) {
      const chunk = (Array.isArray(batch) ? batch : [batch]) as mastodon.v1.Account[]
      out.push(...chunk)
      if (out.length >= 200) break
    }
    return out
  }

  const addAccountsToList = async (listId: string, accountIds: string[]): Promise<void> => {
    if (!accountIds.length) return
    const { client } = activeClientOrThrow()
    await client.v1.lists.$select(listId).accounts.create({ accountIds })
  }

  const removeAccountsFromList = async (listId: string, accountIds: string[]): Promise<void> => {
    if (!accountIds.length) return
    const { client } = activeClientOrThrow()
    await client.v1.lists.$select(listId).accounts.remove({ accountIds })
  }

  const listsContainingAccount = async (accountId: string): Promise<MastodonListRow[]> => {
    const { client } = activeClientOrThrow()
    const raw = await client.v1.accounts.$select(accountId).lists.list()
    return raw.map((l) => ({
      id: l.id,
      title: l.title,
      repliesPolicy: l.repliesPolicy as ListRepliesPolicy | undefined,
    }))
  }

  if (import.meta.client) {
    watch(
      () => instances.activeAccountId,
      () => {
        void refresh(true)
      },
      { immediate: true },
    )
  }

  return {
    lists,
    loading,
    error,
    refresh,
    createList,
    updateList,
    deleteList,
    listAccounts,
    addAccountsToList,
    removeAccountsFromList,
    listsContainingAccount,
  }
}
