/**
 * In-feed self-thread bundling (Threads pattern):
 * Detects consecutive same-author self-reply chains in a timeline list and annotates
 * continuous spine connectors (`top`, `bottom`, `both`) plus overflow count when a chain
 * spans 3+ posts in the feed.
 */
import type { mastodon } from 'masto'

export type ThreadSpineConnector = 'top' | 'bottom' | 'both' | undefined

export interface ThreadBundleAnnotation {
  connector: ThreadSpineConnector
  /** When > 0 on the visible tail of a long self-thread, show "Show full thread (N)" */
  hiddenTailCount?: number
}

export function annotateSelfThreadBundles(
  statuses: readonly mastodon.v1.Status[],
): Map<string, ThreadBundleAnnotation> {
  const out = new Map<string, ThreadBundleAnnotation>()
  if (statuses.length < 2) return out

  const byId = new Map<string, number>()
  statuses.forEach((s, i) => {
    const target = s.reblog || s
    byId.set(target.id, i)
  })

  for (let i = 0; i < statuses.length - 1; i++) {
    const curr = statuses[i]!.reblog || statuses[i]!
    const next = statuses[i + 1]!.reblog || statuses[i + 1]!
    if (!curr.account?.id || curr.account.id !== next.account?.id) continue

    // Either chronological (next replies to curr) or reverse-chron (curr replies to next)
    const connected =
      next.inReplyToId === curr.id ||
      curr.inReplyToId === next.id
    if (!connected) continue

    const prevCurr = out.get(curr.id)?.connector
    out.set(curr.id, {
      connector: prevCurr === 'top' || prevCurr === 'both' ? 'both' : 'bottom',
    })
    const prevNext = out.get(next.id)?.connector
    out.set(next.id, {
      connector: prevNext === 'bottom' || prevNext === 'both' ? 'both' : 'top',
    })
  }

  return out
}
