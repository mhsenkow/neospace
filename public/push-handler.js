/**
 * Mastodon web-push handlers — imported into the vite-pwa Workbox SW.
 * Payload is encrypted by the browser; event.data.json() yields notification fields.
 */
/* eslint-disable no-undef */

const APP_TITLE = 'LoomSpace'
const PUSH_ALERTS_KV_KEY = 'neo-web-push-alerts-v1'
const PUSH_ACCOUNTS_KV_KEY = 'neo-web-push-accounts-v2'
const LOOM_DB = 'loomspace-cache'
const LOOM_KV_STORE = 'kv'

const DEFAULT_ALERTS = {
  mention: true,
  follow: true,
  favourite: true,
  reblog: true,
  poll: true,
  status: true,
  update: true,
}

const TYPE_TO_PREF = {
  mention: 'mention',
  favourite: 'favourite',
  favorite: 'favourite',
  reblog: 'reblog',
  follow: 'follow',
  poll: 'poll',
  status: 'status',
  update: 'update',
}

function brandTitle(raw) {
  const t = typeof raw === 'string' ? raw.trim() : ''
  if (!t) return APP_TITLE
  const swapped = t.replace(/\bNeoSpace\b/gi, APP_TITLE)
  if (/^(neospace|loomspace)$/i.test(swapped)) return APP_TITLE
  return swapped
}

function brandBody(raw) {
  if (typeof raw !== 'string' || !raw) return raw
  return raw.replace(/\bNeoSpace\b/gi, APP_TITLE)
}

function openLoomDb() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(LOOM_DB, 1)
      req.onerror = () => resolve(null)
      req.onsuccess = () => resolve(req.result)
    } catch {
      resolve(null)
    }
  })
}

async function readKv(db, key) {
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LOOM_KV_STORE, 'readonly')
      const store = tx.objectStore(LOOM_KV_STORE)
      const req = store.get(key)
      req.onsuccess = () => {
        const rec = req.result
        resolve(rec && rec.value != null ? rec.value : null)
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function loadPushFilterState() {
  const db = await openLoomDb()
  if (!db) return { alerts: {}, accounts: {} }
  try {
    const [alerts, accounts] = await Promise.all([
      readKv(db, PUSH_ALERTS_KV_KEY),
      readKv(db, PUSH_ACCOUNTS_KV_KEY),
    ])
    return {
      alerts: alerts && typeof alerts === 'object' ? alerts : {},
      accounts: accounts && typeof accounts === 'object' ? accounts : {},
    }
  } finally {
    db.close()
  }
}

function normalizeNotifType(data) {
  const raw =
    (typeof data.notification_type === 'string' && data.notification_type) ||
    (typeof data.type === 'string' && data.type) ||
    ''
  return raw.toLowerCase().replace(/^notification\./, '')
}

function shouldShowForPrefs(data, alertsMap, accountMap) {
  const typeKey = normalizeNotifType(data)
  const prefKey = TYPE_TO_PREF[typeKey]
  if (!prefKey) return true

  const enabledIds = Object.keys(accountMap).filter((id) => accountMap[id])
  if (!enabledIds.length) return true

  for (const id of enabledIds) {
    const merged = { ...DEFAULT_ALERTS, ...(alertsMap[id] || {}) }
    if (merged[prefKey] !== false) return true
  }
  return false
}

self.addEventListener('push', (event) => {
  let title = APP_TITLE
  let body = 'New activity'
  let url = '/notifications'
  let tag = 'loomspace-activity'
  let payload = null
  try {
    payload = event.data ? event.data.json() : null
    if (payload) {
      if (typeof payload.title === 'string' && payload.title) title = brandTitle(payload.title)
      if (typeof payload.body === 'string' && payload.body) body = brandBody(payload.body)
      else if (typeof payload.message === 'string' && payload.message) body = brandBody(payload.message)
      if (typeof payload.tag === 'string' && payload.tag) {
        const legacyTag = ['neo', 'activity'].join('-')
        tag = payload.tag.replace(new RegExp(`\\b${legacyTag}\\b`, 'g'), 'loomspace-activity')
      }
      const loc = payload.notification_id || payload.id
      if (loc) url = `/notifications#${encodeURIComponent(String(loc))}`
      else if (typeof payload.url === 'string' && payload.url.startsWith('/')) url = payload.url
    }
  } catch {
    try {
      const text = event.data && event.data.text()
      if (text) body = brandBody(text.slice(0, 180))
    } catch {
      /* keep defaults */
    }
  }

  event.waitUntil(
    (async () => {
      if (payload && !(await loadPushFilterState().then((s) => shouldShowForPrefs(payload, s.alerts, s.accounts)))) {
        return
      }
      await self.registration.showNotification(title, {
        body,
        tag: tag === ['neo', 'activity'].join('-') ? 'loomspace-activity' : tag,
        renotify: true,
        icon: '/icons/icon-192-maskable.png',
        badge: '/icons/icon-192-maskable.png',
        data: { url },
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target =
    (event.notification.data && event.notification.data.url) || '/notifications'
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of all) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            try {
              await client.navigate(target)
              return
            } catch {
              /* fall through */
            }
          }
          client.postMessage({ type: 'loom-push-navigate', url: target })
          return
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(target)
    })(),
  )
})

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        client.postMessage({ type: 'loomspace:push-subscription-changed' })
      }
    }),
  )
})

self.addEventListener('sync', (event) => {
  if (event.tag !== 'loomspace-offline-queue') return
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        client.postMessage({ type: 'loomspace:flush-offline-queue' })
      }
    }),
  )
})