import type { mastodon } from 'masto'
import { stripHtml } from '~/utils/stripHtml'
import { shareViaNativeOrWeb } from '~/utils/nativeCapabilities'

export type ShareHandlerDeps = {
  statusUrl: () => string | undefined
  displayStatus: () => mastodon.v1.Status
  copyLink: () => Promise<void>
  openQuoteComposer: () => void | Promise<void>
  openReaderView: () => void
  bookmarkStatusId: () => string
  toggleStatusInFolder: (folderId: string, statusId: string) => boolean | null
  findFolderName: (folderId: string) => string | undefined
  showToast: (message: string, opts?: { duration?: number }) => void
}

export async function handlePostShareActionId(id: string, deps: ShareHandlerDeps) {
  if (id === 'copy') {
    await deps.copyLink()
    return
  }
  if (id === 'system') {
    const url = deps.statusUrl()
    if (!url) return
    try {
      await shareViaNativeOrWeb({
        title: 'LoomSpace',
        text: stripHtml(deps.displayStatus().content || '').slice(0, 200),
        url,
      })
    } catch (e: unknown) {
      if ((e as { name?: string })?.name !== 'AbortError') await deps.copyLink()
    }
    return
  }
  if (id === 'quote') {
    void deps.openQuoteComposer()
    return
  }
  if (id === 'reader') {
    deps.openReaderView()
    return
  }
  if (id.startsWith('folder:')) {
    const folderId = id.slice('folder:'.length)
    const folderResult = deps.toggleStatusInFolder(folderId, deps.bookmarkStatusId())
    const folderName = deps.findFolderName(folderId)
    if (folderResult === null) {
      deps.showToast('Bookmark folder is full on this device — remove a post to make room.', {
        duration: 4200,
      })
      return
    }
    if (folderName) {
      deps.showToast(
        folderResult ? `Saved to “${folderName}”` : `Removed from “${folderName}”`,
      )
    }
    return
  }
  if (id === 'original') {
    const url = deps.statusUrl()
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }
}