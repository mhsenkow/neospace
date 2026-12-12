import { ref, type Ref } from 'vue'
import type { mastodon } from 'masto'
import { activeCredentials } from '~/composables/useMasto'
import { useInstancesStore, type ExtendedStatus } from '~/stores/instances'
import { fetchStatusHistory, type StatusEditRevision } from '~/utils/statusHistory'
import { lazyEditHistoryEnabled } from '~/utils/loomFeatureFlags'

export function useRealPostCardEditHistory(opts: {
  displayStatus: Ref<mastodon.v1.Status>
  statusRow: Ref<mastodon.v1.Status>
}) {
  const instancesStore = useInstancesStore()
  const editHistoryOpen = ref(false)
  const editHistoryLoading = ref(false)
  const editHistoryError = ref<string | null>(null)
  const editHistory = ref<StatusEditRevision[]>([])
  const panelMounted = ref(false)

  const openEditHistory = async () => {
    editHistoryOpen.value = !editHistoryOpen.value
    if (!editHistoryOpen.value) return
    if (lazyEditHistoryEnabled()) panelMounted.value = true
    if (editHistory.value.length || editHistoryLoading.value) return
    editHistoryLoading.value = true
    editHistoryError.value = null
    try {
      const ext = opts.statusRow.value as ExtendedStatus
      let baseUrl = ext._instanceUrl || ''
      let token: string | undefined
      if (instancesStore.hasAuthenticatedInstance) {
        try {
          const creds = activeCredentials()
          if (!baseUrl || baseUrl === creds.url) {
            baseUrl = creds.url
            token = creds.accessToken
          }
        } catch {
          /* fallback to origin */
        }
      }
      if (!baseUrl && opts.displayStatus.value.url) {
        baseUrl = new URL(opts.displayStatus.value.url).origin
      }
      if (!baseUrl) throw new Error('Server origin unknown')
      editHistory.value = await fetchStatusHistory(opts.displayStatus.value.id, baseUrl, token)
    } catch (e) {
      editHistoryError.value = e instanceof Error ? e.message : 'Couldn’t load edit history'
    } finally {
      editHistoryLoading.value = false
    }
  }

  return {
    editHistoryOpen,
    editHistoryLoading,
    editHistoryError,
    editHistory,
    panelMounted,
    openEditHistory,
  }
}