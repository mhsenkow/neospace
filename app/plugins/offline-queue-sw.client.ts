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
      webPush.refreshSupport()
      if (instances.isAuthenticated) void webPush.enable()
    }
  })
})