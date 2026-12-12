/**
 * Subscribe each Mastodon account independently to Web Push (Activity alerts).
 * Verifies real browser `Notification.permission` + `PushManager.getSubscription()`
 * instead of trusting a stale global localStorage boolean.
 */
import { useInstancesStore } from '~/stores/instances'
import { isNativeShell } from '~/utils/nativeShell'
import { mapErrorToMessage } from '~/utils/friendlyError'
import { clearPushPrefsIdb, syncPushPrefsToIdb } from '~/utils/pushPrefsIdb'

const STORAGE_KEY_LEGACY = 'neo-web-push-enabled'
const STORAGE_KEY_V2 = 'neo-web-push-accounts-v2'
const STORAGE_KEY_ALERTS = 'neo-web-push-alerts-v1'

export interface PushAlertPrefs {
  mention: boolean
  follow: boolean
  favourite: boolean
  reblog: boolean
  poll: boolean
  status: boolean
  update: boolean
}

export const DEFAULT_PUSH_ALERTS: PushAlertPrefs = {
  mention: true,
  follow: true,
  favourite: true,
  reblog: true,
  poll: true,
  status: true,
  update: true,
}

function readAccountMap(): Record<string, boolean> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY_V2)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') return parsed as Record<string, boolean>
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function readWebPushAccountMap(): Record<string, boolean> {
  return readAccountMap()
}

export function wasWebPushEnabledForAccount(accountId: string | null | undefined): boolean {
  if (!accountId) return false
  return Boolean(readAccountMap()[accountId])
}

function readAlertPrefsMap(): Record<string, PushAlertPrefs> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ALERTS)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') return parsed as Record<string, PushAlertPrefs>
  } catch {
    /* ignore */
  }
  return {}
}

function writeAlertPrefsMap(map: Record<string, PushAlertPrefs>) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(map))
    void syncPushPrefsToIdb(map, readAccountMap())
  } catch {
    /* ignore */
  }
}

function readAlertPrefsForAccount(accountId: string): PushAlertPrefs {
  const stored = readAlertPrefsMap()[accountId]
  return { ...DEFAULT_PUSH_ALERTS, ...stored }
}

function writeAlertPrefsForAccount(accountId: string, prefs: PushAlertPrefs) {
  const map = readAlertPrefsMap()
  map[accountId] = prefs
  writeAlertPrefsMap(map)
}

function writeAccountMap(map: Record<string, boolean>) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(map))
    const anyOn = Object.values(map).some(Boolean)
    if (anyOn) localStorage.setItem(STORAGE_KEY_LEGACY, '1')
    else localStorage.removeItem(STORAGE_KEY_LEGACY)
    void syncPushPrefsToIdb(readAlertPrefsMap(), map)
  } catch {
    /* ignore */
  }
}

export async function scrubWebPushForAccount(accountId: string) {
  const map = readAccountMap()
  delete map[accountId]
  writeAccountMap(map)
  const alerts = readAlertPrefsMap()
  delete alerts[accountId]
  writeAlertPrefsMap(alerts)
  if (!Object.values(map).some(Boolean)) {
    await clearPushPrefsIdb()
  }
}

export async function disableWebPushCompletely() {
  writeAccountMap({})
  writeAlertPrefsMap({})
  await clearPushPrefsIdb()
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(STORAGE_KEY_LEGACY)
    } catch {
      /* ignore */
    }
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) await sub.unsubscribe()
    } catch {
      /* ignore */
    }
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function bufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  const bytes = new Uint8Array(buf)
  let str = ''
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]!)
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function useWebPush() {
  const instances = useInstancesStore()
  const supported = useState('neo-web-push-supported', () => false)
  const enabled = useState('neo-web-push-enabled', () => false)
  const busy = useState('neo-web-push-busy', () => false)
  const error = useState<string | null>('neo-web-push-error', () => null)
  const alertPrefs = useState<PushAlertPrefs>('neo-web-push-alert-prefs', () => ({
    ...DEFAULT_PUSH_ALERTS,
  }))

  const loadAlertPrefs = () => {
    const accountId = instances.activeAccountId
    alertPrefs.value = accountId
      ? readAlertPrefsForAccount(accountId)
      : { ...DEFAULT_PUSH_ALERTS }
  }

  const refreshSupport = () => {
    if (!import.meta.client) return
    if (isNativeShell()) {
      supported.value = false
      enabled.value = false
      return
    }
    supported.value =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window

    const accountId = instances.activeAccountId
    const map = readAccountMap()
    const storedEnabled = accountId
      ? Boolean(map[accountId])
      : localStorage.getItem(STORAGE_KEY_LEGACY) === '1'

    if (!supported.value || Notification.permission !== 'granted') {
      enabled.value = false
      return
    }
    enabled.value = storedEnabled
    loadAlertPrefs()
    // Reconcile against the actual PushManager subscription asynchronously
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) return
        enabled.value = false
        if (accountId && map[accountId]) void disable(accountId)
      })
      .catch(() => {})
  }

  const fetchVapidKey = async (accountId: string): Promise<string | null> => {
    const client = instances.getClient(accountId)
    try {
      const info = await client.v2.instance.fetch()
      const key = info.configuration?.vapid?.publicKey
      if (key) return key
    } catch {
      /* fall through */
    }
    try {
      const existing = await client.v1.push.subscription.fetch()
      if (existing?.serverKey) return existing.serverKey
    } catch {
      /* none yet */
    }
    return null
  }

  const enable = async (alerts: Partial<PushAlertPrefs> = {}): Promise<boolean> => {
    error.value = null
    if (!supported.value) {
      error.value = 'This browser doesn’t support push notifications'
      return false
    }
    const accountId = instances.activeAccountId
    if (!accountId || !instances.isAuthenticated) {
      error.value = 'Sign in to enable Activity push'
      return false
    }
    busy.value = true
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        error.value = 'Notification permission was denied'
        return false
      }
      const vapid = await fetchVapidKey(accountId)
      if (!vapid) {
        error.value = 'Couldn’t read this server’s push key'
        return false
      }
      const reg = await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapid) as BufferSource,
        })
      }
      const json = sub.toJSON()
      const endpoint = json.endpoint
      const p256dh = json.keys?.p256dh || bufferToBase64Url(sub.getKey('p256dh'))
      const auth = json.keys?.auth || bufferToBase64Url(sub.getKey('auth'))
      if (!endpoint || !p256dh || !auth) {
        error.value = 'Push subscription was incomplete'
        return false
      }
      const client = instances.getClient(accountId)
      await client.v1.push.subscription.create({
        subscription: {
          endpoint,
          keys: { p256dh, auth },
        },
        data: {
          alerts: { ...DEFAULT_PUSH_ALERTS, ...alerts },
        },
        policy: 'all',
      })
      enabled.value = true
      const mergedAlerts = { ...DEFAULT_PUSH_ALERTS, ...alerts }
      alertPrefs.value = mergedAlerts
      writeAlertPrefsForAccount(accountId, mergedAlerts)
      const map = readAccountMap()
      map[accountId] = true
      writeAccountMap(map)
      return true
    } catch (e) {
      error.value = mapErrorToMessage(e).detail || 'Couldn’t enable push'
      return false
    } finally {
      busy.value = false
    }
  }

  const disable = async (targetAccountId?: string): Promise<boolean> => {
    error.value = null
    busy.value = true
    try {
      const accountId = targetAccountId || instances.activeAccountId
      if (accountId && instances.isAuthenticated) {
        try {
          await instances.getClient(accountId).v1.push.subscription.remove()
        } catch {
          /* already gone */
        }
      }
      const map = readAccountMap()
      if (accountId) delete map[accountId]
      writeAccountMap(map)
      const stillAny = Object.values(map).some(Boolean)
      if (!stillAny && supported.value) {
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.getSubscription()
        if (sub) await sub.unsubscribe()
      }
      if (!targetAccountId || targetAccountId === instances.activeAccountId) {
        enabled.value = false
      }
      return true
    } catch (e) {
      error.value = mapErrorToMessage(e).detail || 'Couldn’t disable push'
      return false
    } finally {
      busy.value = false
    }
  }

  const updateAlertPrefs = async (patch: Partial<PushAlertPrefs>): Promise<boolean> => {
    const accountId = instances.activeAccountId
    if (!accountId) return false
    const next = { ...alertPrefs.value, ...patch }
    alertPrefs.value = next
    writeAlertPrefsForAccount(accountId, next)
    if (!enabled.value) return true
    return enable(next)
  }

  if (import.meta.client) {
    refreshSupport()
    void syncPushPrefsToIdb(readAlertPrefsMap(), readAccountMap())
    watch(() => instances.activeAccountId, () => refreshSupport())
  }

  return {
    supported,
    enabled,
    busy,
    error,
    alertPrefs,
    enable,
    disable,
    refreshSupport,
    updateAlertPrefs,
    loadAlertPrefs,
  }
}
