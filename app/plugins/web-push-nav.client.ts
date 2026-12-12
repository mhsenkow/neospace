/**
 * When a push notification is clicked and the SW can't navigate the client,
 * it posts { type: 'loom-push-navigate', url } (legacy: neo-push-navigate).
 */
export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return
  const router = useRouter()
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; url?: string } | null
    if (!data || typeof data.url !== 'string') return
    const isPushNav =
      data.type === 'loom-push-navigate' || data.type === 'neo-push-navigate'
    if (!isPushNav) return
    const raw = data.url.trim()
    const url =
      raw.startsWith('/') && !raw.startsWith('//') && !raw.includes(' ')
        ? raw.split(/[\n\r]/)[0]!
        : '/notifications'
    void router.push(url)
  })
})
