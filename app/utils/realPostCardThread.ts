import type { RouteLocationRaw } from 'vue-router'

/** Internal router target for a status thread view. */
export function buildStatusThreadRoute(
  statusId: string,
  statusUrl?: string | null,
): RouteLocationRaw | null {
  const id = statusId?.trim()
  if (!id) return null
  return {
    path: `/status/${id}`,
    query: statusUrl ? { url: statusUrl } : undefined,
  }
}

export function threadTeaserLabel(repliesCount: number, engagementSummary: string): string {
  if (engagementSummary) return engagementSummary
  if (repliesCount === 1) return 'View reply'
  return `View ${repliesCount} replies`
}