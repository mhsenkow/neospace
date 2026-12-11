/**
 * Interactive thread branch collapsing & unroll helpers for public threads (`status/[id].vue`).
 */

export interface ThreadReplyNode {
  id: string
  parentId?: string | null
  depth: number
}

/**
 * Filter a flattened depth-ordered reply list by hiding descendants of any collapsed reply id,
 * while computing how many hidden replies sit beneath each collapsed branch root.
 */
export function filterCollapsedReplies<T extends ThreadReplyNode>(
  nodes: readonly T[],
  collapsedIds: ReadonlySet<string>,
): { visible: T[]; hiddenCounts: Map<string, number> } {
  const visible: T[] = []
  const hiddenCounts = new Map<string, number>()

  let skippingBelowDepth: number | null = null
  let collapsedRootId: string | null = null

  for (const node of nodes) {
    if (skippingBelowDepth !== null) {
      if (node.depth > skippingBelowDepth) {
        if (collapsedRootId) {
          hiddenCounts.set(collapsedRootId, (hiddenCounts.get(collapsedRootId) || 0) + 1)
        }
        continue
      }
      skippingBelowDepth = null
      collapsedRootId = null
    }

    visible.push(node)
    if (collapsedIds.has(node.id)) {
      skippingBelowDepth = node.depth
      collapsedRootId = node.id
    }
  }

  return { visible, hiddenCounts }
}
