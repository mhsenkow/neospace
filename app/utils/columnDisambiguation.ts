import type { ColumnConfig } from '~/stores/columns'

/** When multiple columns share the same tab title, append a stable suffix. */
export function disambiguateColumnTitle(
  column: ColumnConfig,
  baseLabel: string,
  peers: ColumnConfig[],
): string {
  const same = peers.filter((c) => columnBaseKey(c) === columnBaseKey(column))
  if (same.length <= 1) return baseLabel
  if (column.feedType === 'algorithm' && column.algorithmId) {
    const tail = column.algorithmId.replace(/^algo_/, '').slice(-6)
    return `${baseLabel} · ${tail}`
  }
  const idx = same.findIndex((c) => c.id === column.id)
  return `${baseLabel} · ${idx + 1}`
}

function columnBaseKey(c: ColumnConfig): string {
  if (c.feedType === 'group' && c.groupTag) return `group:${c.groupTag}`
  if (c.feedType === 'algorithm' && c.algorithmId) return `algo:${c.algorithmId}`
  if (c.feedType === 'list' && c.listId) return `list:${c.listId}`
  if (c.feedType === 'rss' && c.rssUrl) return `rss:${c.rssUrl}`
  if (c.feedType === 'profile') return `profile:${c.profileAcct || ''}`
  if (c.instanceId) return `${c.feedType}:${c.instanceId}`
  if (c.serverHost) return `${c.feedType}:${c.serverHost}`
  return c.feedType
}