/**
 * Extract a single quiet primary Topic Tag pill from a status's hashtags (Threads pattern).
 * Avoids visual clutter by returning at most one clean hashtag name when a post has 1-3 tags.
 */
import type { mastodon } from 'masto'

export function extractPrimaryTopicTag(
  status: Pick<mastodon.v1.Status, 'tags'> | null | undefined,
): string | null {
  const tags = status?.tags
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > 3) return null
  const first = tags[0]?.name?.trim()
  if (!first || first.length > 28) return null
  return first
}
