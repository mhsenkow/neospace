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

const VISIBLE_CHAIN_CAP = 3

function statusTarget(s: mastodon.v1.Status) {
  return s.reblog || s
}

function areConnected(a: mastodon.v1.Status, b: mastodon.v1.Status): boolean {
  return (
    !!a.account?.id &&
    a.account.id === b.account?.id &&
    (b.inReplyToId === a.id || a.inReplyToId === b.id)
  )
}

export function annotateSelfThreadBundles(
  statuses: readonly mastodon.v1.Status[],
): Map<string, ThreadBundleAnnotation> {
  const out = new Map<string, ThreadBundleAnnotation>()
  if (statuses.length < 2) return out

  // Mark pairwise connectors
  for (let i = 0; i < statuses.length - 1; i++) {
    const curr = statusTarget(statuses[i]!)
    const next = statusTarget(statuses[i + 1]!)
    if (!areConnected(curr, next)) continue

    const prevCurr = out.get(curr.id)?.connector
    out.set(curr.id, {
      connector: prevCurr === 'top' || prevCurr === 'both' ? 'both' : 'bottom',
    })
    const prevNext = out.get(next.id)?.connector
    out.set(next.id, {
      connector: prevNext === 'bottom' || prevNext === 'both' ? 'both' : 'top',
    })
  }

  // Walk contiguous self-reply runs; put hiddenTailCount on the last visible card
  // when the chain is longer than VISIBLE_CHAIN_CAP (N = replies beyond the visible tip).
  let runStart = 0
  while (runStart < statuses.length) {
    let runEnd = runStart
    while (
      runEnd + 1 < statuses.length &&
      areConnected(statusTarget(statuses[runEnd]!), statusTarget(statuses[runEnd + 1]!))
    ) {
      runEnd++
    }
    const runLen = runEnd - runStart + 1
    if (runLen > VISIBLE_CHAIN_CAP) {
      const tail = statusTarget(statuses[runEnd]!)
      const prev = out.get(tail.id) || { connector: undefined as ThreadSpineConnector }
      out.set(tail.id, {
        ...prev,
        hiddenTailCount: runLen - VISIBLE_CHAIN_CAP,
      })
    }
    runStart = runEnd + 1
  }

  return out
}
