/**
 * Pure share/overflow action list builder for RealPostCard.
 * Extracted so action availability (Reader view, Quote, Bookmark Folders, Native Share)
 * can be unit-tested cleanly without mounting the full post card.
 */

export interface PostShareActionItem {
  id: string
  label: string
  hint?: string
}

export interface BookmarkFolderSummary {
  id: string
  name: string
  containsStatus: boolean
}

export interface BuildPostShareActionsInput {
  hasSystemShare: boolean
  canInteract: boolean
  canQuote: boolean
  isRssItem: boolean
  plainTextLength: number
  hasStatusUrl: boolean
  isBookmarked: boolean
  folders?: BookmarkFolderSummary[]
  /** When false and there are 7+ folders, append a “More folders…” row */
  foldersExpanded?: boolean
}

export function buildPostShareActions(input: BuildPostShareActionsInput): PostShareActionItem[] {
  const items: PostShareActionItem[] = [
    { id: 'copy', label: 'Copy link', hint: 'Share the original post URL' },
  ]
  if (input.hasSystemShare) {
    items.push({ id: 'system', label: 'Share via…', hint: 'Messages, apps, and more' })
  }
  if (input.canInteract && input.canQuote) {
    items.push({ id: 'quote', label: 'Quote', hint: 'Post with your comment' })
  }
  if (input.isRssItem || input.plainTextLength > 480 /* READER_PLAIN_TEXT_THRESHOLD */) {
    items.push({ id: 'reader', label: 'Reader view', hint: 'Clean 62ch distraction-free reading' })
  }
  if (input.folders && input.folders.length > 0) {
    const expanded = input.foldersExpanded ?? false
    const visible = expanded ? input.folders : input.folders.slice(0, 6)
    for (const folder of visible) {
      items.push({
        id: `folder:${folder.id}`,
        label: folder.containsStatus ? `✓ In “${folder.name}”` : `Save to “${folder.name}”`,
        hint: folder.containsStatus ? 'Remove from bookmark folder' : 'Add to bookmark folder',
      })
    }
    if (!expanded && input.folders.length > 6) {
      items.push({
        id: 'folders-more',
        label: 'More folders…',
        hint: 'Show additional bookmark folders',
      })
    }
  }
  if (input.hasStatusUrl) {
    items.push({ id: 'original', label: 'Open original', hint: 'View on the author’s server' })
  }
  return items
}
