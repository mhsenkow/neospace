import { useOverlayStore } from '~/stores/overlay'
import { useToastStore } from '~/stores/toast'
import { isNativeShell } from '~/utils/nativeShell'

const RSS_BODY =
  'Paste an RSS or Atom feed URL\n(e.g. https://example.com/feed.xml or https://mastodon.social/@user.rss)'

const RSS_BODY_SHORT = 'Paste an RSS or Atom feed URL\n(e.g. https://example.com/feed.xml)'

/** In-app text prompt for an RSS/Atom URL; validates scheme and native http rules. */
export async function promptRssFeedUrl(opts?: { shortHint?: boolean }): Promise<string | null> {
  const overlayStore = useOverlayStore()
  const toastStore = useToastStore()
  const raw = await overlayStore.openTextPrompt({
    title: 'Add RSS feed',
    body: opts?.shortHint ? RSS_BODY_SHORT : RSS_BODY,
    placeholder: 'https://example.com/feed.xml',
    confirmLabel: 'Add',
  })
  if (raw === null) return null
  const url = raw.trim()
  if (!url) return null
  if (!/^https?:\/\//i.test(url)) {
    toastStore.show({ message: 'Feed URL must start with http:// or https://' })
    return null
  }
  if (isNativeShell() && /^http:\/\//i.test(url)) {
    toastStore.show({ message: 'On iOS, feed URLs must use https://' })
    return null
  }
  return url
}