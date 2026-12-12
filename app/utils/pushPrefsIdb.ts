/**
 * Mirror web-push alert prefs into IndexedDB so the service worker can filter
 * notifications without localStorage (unavailable in push-handler.js).
 */
import { setKv, deleteKv } from '~/utils/loomDb'

export const PUSH_ALERTS_KV_KEY = 'neo-web-push-alerts-v1'
export const PUSH_ACCOUNTS_KV_KEY = 'neo-web-push-accounts-v2'

export async function syncPushPrefsToIdb(
  alerts: Record<string, unknown>,
  accounts: Record<string, boolean>,
): Promise<void> {
  try {
    await setKv(PUSH_ALERTS_KV_KEY, alerts)
    await setKv(PUSH_ACCOUNTS_KV_KEY, accounts)
  } catch {
    /* offline / quota */
  }
}

export async function clearPushPrefsIdb(): Promise<void> {
  try {
    await Promise.all([deleteKv(PUSH_ALERTS_KV_KEY), deleteKv(PUSH_ACCOUNTS_KV_KEY)])
  } catch {
    /* ignore */
  }
}