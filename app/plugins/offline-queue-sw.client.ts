import { wasWebPushEnabledForAccount, useWebPush } from '~/composables/useWebPush'

/** Service worker → client hooks for offline-queue flush and push key rotation. */
export default defineNuxtPlugin(() => {
  if (!import.meta.client || !('serviceWorker' in navigator)) return

  navigator.serviceWorker.addEventListener('message', (event) => {
    const type = event.data?.type
    if (type === 'loomspace:flush-offline-queue') {
      void useOfflineQueue().flush()
      return
    }
    if (type === 'loomspace:push-subscription-changed') {
      const instances = useInstancesStore()
      const webPush = useWebPush()
      const accountId = instances.activeAccountId
      const hadEnabled = wasWebPushEnabledForAccount(accountId)
      webPush.refreshSupport()
      if (!instances.isAuthenticated || !accountId || !hadEnabled) return
      void (async () => {
        const ok = await webPush.enable()
        if (!ok && webPush.error.value) {
          useToastStore().show({
            message: `Push key rotated — ${webPush.error.value}`,
            duration: 5200,
          })
        }
      })()
    }
  })
})