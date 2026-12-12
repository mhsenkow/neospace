/**
 * Prefer jumping to an existing home-board column over navigating to a
 * standalone route (messages / notifications / profile / search / group).
 */

import type { RouteLocationRaw } from 'vue-router'
import { useColumnsStore, type ColumnFeedType } from '~/stores/columns'
import { useComposeSheetStore } from '~/stores/composeSheet'
import { useInstancesStore } from '~/stores/instances'
import { useComposeModality, type ComposeModality } from '~/composables/useComposeModality'

/** Always re-set so index can re-park even when focusedColumnId is unchanged. */
export function usePendingColumnJump() {
  return useState<string | null>('neo-pending-column-jump', () => null)
}

/** Which board column is currently in view (home carousel / strip). */
export function useActiveBoardColumnId() {
  return useState<string | null>('neo-active-board-column-id', () => null)
}

/** Drawer / chrome can request the board’s Add feed sheet without owning its menu. */
export function useRequestAddFeed() {
  return useState('neo-request-add-feed', () => false)
}

/** True while the phone tab bar is tucked away (floating compose peek). */
export function useNavChromeHidden() {
  return useState('neo-nav-chrome-hidden', () => false)
}

/** Bumps when the user asks to refresh the focused home-board column (command palette). */
export function useRequestFeedRefresh() {
  const tick = useState('neo-feed-refresh-tick', () => 0)
  const requestFeedRefresh = () => {
    tick.value += 1
  }
  return { refreshTick: tick, requestFeedRefresh }
}

export function useKeyboardShortcutsHelp() {
  const open = useState('neo-keyboard-shortcuts-open', () => false)
  const showKeyboardShortcuts = () => {
    open.value = true
  }
  const hideKeyboardShortcuts = () => {
    open.value = false
  }
  return { shortcutsOpen: open, showKeyboardShortcuts, hideKeyboardShortcuts }
}

export function useBoardNav() {
  const columnsStore = useColumnsStore()
  const router = useRouter()
  const route = useRoute()
  const pendingColumnJump = usePendingColumnJump()
  const activeBoardColumnId = useActiveBoardColumnId()

  const requestColumnJump = (columnId: string) => {
    pendingColumnJump.value = columnId
  }

  const boardColumnIs = (feedType: ColumnFeedType, feedParam?: string) => {
    if (route.path !== '/') return false
    const id = activeBoardColumnId.value || columnsStore.focusedColumnId
    if (!id) return false
    const col = columnsStore.columns.find((c) => c.id === id)
    if (!col || col.feedType !== feedType) return false
    if (feedType === 'group') return col.groupTag === feedParam
    if (feedType === 'algorithm') return col.algorithmId === feedParam
    if (feedType === 'list') return col.listId === feedParam
    if (feedType === 'rss') return col.rssUrl === feedParam
    if (feedType === 'profile') return !col.profileAcct
    return true
  }

  /**
   * Park on a column without shelf-focus (packed/roomy keep siblings visible).
   * Tabs density still pins the focused feed — that's how the mode works.
   */
  const parkOnColumn = (columnId: string) => {
    if (columnsStore.deskDensity === 'tabs') {
      columnsStore.setFocusedColumn(columnId)
    }
    requestColumnJump(columnId)
  }

  /** Focus + request park on home for a column id that already exists. */
  const jumpToColumnId = async (columnId: string) => {
    parkOnColumn(columnId)
    if (route.path !== '/') await router.push('/')
  }

  /**
   * If the board already has this feed, jump to it on home.
   * Otherwise navigate to `fallback`. Returns true when a column was used.
   */
  const openFeedOrRoute = async (
    feedType: ColumnFeedType,
    fallback: RouteLocationRaw,
    feedParam?: string,
  ): Promise<boolean> => {
    const focusedId = columnsStore.focusExistingColumn(feedType, feedParam)
    if (!focusedId) {
      await router.push(fallback)
      return false
    }
    parkOnColumn(focusedId)
    if (route.path !== '/') await router.push('/')
    return true
  }

  /** Algorithms / Local / etc. — add if needed, then park on home (no desktop shelf-focus). */
  const openBoardFeed = async (feedType: ColumnFeedType, feedParam?: string) => {
    let id = columnsStore.findColumn(feedType, feedParam)?.id ?? null
    if (!id && columnsStore.columns.length >= columnsStore.maxColumns) {
      // Board full — ask before replacing a column (never silently evict Home)
      const { useOverlayStore } = await import('~/stores/overlay')
      const { useToastStore } = await import('~/stores/toast')
      const { columnChromeLabel } = await import('~/stores/columns')
      const { useAlgorithmsStore } = await import('~/stores/algorithms')
      const disposable =
        columnsStore.columns.find(
          (c) =>
            c.feedType !== 'home' &&
            (c.feedType === 'profile' || c.feedType === 'search'),
        ) ||
        [...columnsStore.columns].reverse().find((c) => c.feedType !== 'home')
      if (!disposable || columnsStore.columns.length <= 1) {
        useToastStore().show({ message: 'Board is full — remove a column first' })
        return
      }
      const algo = disposable.algorithmId
        ? useAlgorithmsStore().getRecipe(disposable.algorithmId)?.name
        : undefined
      const label = columnChromeLabel(disposable, { algorithmName: algo })
      const ok = await useOverlayStore().openConfirm({
        title: 'Board is full',
        body: `Replace “${label}” with this feed? You can undo from the toast.`,
        confirmLabel: 'Replace',
      })
      if (!ok) return
      id = columnsStore.replaceColumnWithView(disposable.id, feedType, feedParam)
    } else if (!id) {
      id = columnsStore.addColumn(feedType, feedParam) ?? null
    }
    if (id) parkOnColumn(id)
    if (route.path !== '/') await router.push('/')
  }

  /** Home chrome: leave shelf-focus and park on the primary feed. */
  const goHome = async () => {
    // Leave edge portals (search / inbox / activity / …) so Home means feeds
    const { setBoardPortal } = useBoardPortal()
    setBoardPortal(null)
    columnsStore.clearColumnFocus()
    const home =
      columnsStore.findColumn('home') ||
      columnsStore.columns[0]
    if (home) requestColumnJump(home.id)
    if (route.path !== '/') await router.push('/')
  }

  /**
   * New-post entry shared by the sidebar and tab bar: guests go to sign-in,
   * otherwise the sheet opens tagged with the group being viewed (route or focused column).
   * Pass `modality` from the peek FAB; omit it for the neutral tab-bar create.
   */
  const openCompose = (opts?: { modality?: ComposeModality }) => {
    if (!useInstancesStore().isAuthenticated) {
      router.push('/login')
      return
    }
    const routeTag =
      route.path.startsWith('/groups/') && route.params.tag ? String(route.params.tag) : null
    const focused = columnsStore.focusedColumn
    const columnTag = focused?.feedType === 'group' && focused.groupTag ? focused.groupTag : null
    useComposeSheetStore().show({
      groupTag: routeTag || columnTag || undefined,
      modality: opts?.modality ?? null,
    })
  }

  /** Peek FAB — open into the user's preferred modality (camera / pen / mic). */
  const openComposePreferred = () => {
    const { preferred } = useComposeModality()
    openCompose({ modality: preferred.value })
  }

  const openGroup = async (tag: string) => {
    const normalized = tag.replace(/^#/, '').toLowerCase()
    const used = await openFeedOrRoute('group', `/groups/${normalized}`, normalized)
    return used
  }

  /** Pin a server's Local feed on the board (Explore / InstancePreview). */
  const openServerOnBoard = async (host: string, feedType: 'local' | 'federated' = 'local') => {
    const clean = host.replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase()
    if (!clean) return
    await openBoardFeed(feedType, `host:${clean}`)
  }

  return {
    pendingColumnJump,
    activeBoardColumnId,
    requestColumnJump,
    boardColumnIs,
    jumpToColumnId,
    openFeedOrRoute,
    openBoardFeed,
    openGroup,
    openServerOnBoard,
    openCompose,
    openComposePreferred,
    goHome,
  }
}
