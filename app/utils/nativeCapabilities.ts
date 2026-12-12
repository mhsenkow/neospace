/**
 * Unified native Capacitor / Web Platform capability bridge:
 *   - Haptics (Capacitor Haptics plugin -> navigator.vibrate fallback)
 *   - StatusBar theme sync (Capacitor StatusBar plugin -> meta[name="theme-color"])
 *   - Native Share sheet (Capacitor Share plugin -> Web Share API)
 *   - Universal Link / custom-scheme deep link route resolver
 */
import { prefersReducedMotion } from '~/utils/reducedMotion'

type CapacitorGlobal = {
  Plugins?: {
    Haptics?: {
      impact?: (opts: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>
      selectionStart?: () => Promise<void>
    }
    StatusBar?: {
      setStyle?: (opts: { style: 'DARK' | 'LIGHT' }) => Promise<void>
      setBackgroundColor?: (opts: { color: string }) => Promise<void>
    }
    Share?: {
      share?: (opts: { title?: string; text?: string; url?: string }) => Promise<void>
    }
  }
}

function getCapPlugins(): CapacitorGlobal['Plugins'] {
  if (typeof window === 'undefined') return undefined
  return (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor?.Plugins
}

export async function triggerHaptic(
  style: 'light' | 'medium' | 'heavy' | 'selection' = 'light',
): Promise<void> {
  if (prefersReducedMotion()) return
  const haptics = getCapPlugins()?.Haptics
  try {
    if (haptics) {
      if (style === 'selection' && haptics.selectionStart) {
        await haptics.selectionStart()
        return
      }
      if (haptics.impact) {
        await haptics.impact({
          style: style === 'heavy' ? 'HEAVY' : style === 'medium' ? 'MEDIUM' : 'LIGHT',
        })
        return
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = style === 'heavy' ? 18 : style === 'medium' ? 10 : 5
      navigator.vibrate(ms)
    }
  } catch {
    /* ignore */
  }
}

export async function syncNativeStatusBar(isDark: boolean, bgColor?: string): Promise<void> {
  const statusBar = getCapPlugins()?.StatusBar
  try {
    if (statusBar?.setStyle) {
      await statusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' })
    }
    if (bgColor && statusBar?.setBackgroundColor) {
      await statusBar.setBackgroundColor({ color: bgColor })
    }
  } catch {
    /* ignore */
  }
}

export async function shareViaNativeOrWeb(payload: {
  title?: string
  text?: string
  url?: string
}): Promise<boolean> {
  const capShare = getCapPlugins()?.Share
  try {
    if (capShare?.share) {
      await capShare.share(payload)
      return true
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share(payload)
      return true
    }
  } catch {
    return false
  }
  return false
}

const ALLOWED_DEEP_LINK_PREFIXES = [
  '/status/',
  '/groups',
  '/groups/',
  '/packs/',
  '/algorithms/',
  '/profile',
  '/profile/',
  '/notifications',
  '/messages',
  '/explore',
  '/login',
]

/**
 * Resolve an incoming Universal Link (`https://neospace.ibm.io/...`) or custom-scheme
 * URL (`loomspace://status/123`) to an internal Vue Router path, or `null` if unsupported.
 */
export function resolveUniversalLinkPath(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  try {
    const parsed = new URL(rawUrl)
    let path = parsed.pathname || ''
    if (parsed.protocol === 'loomspace:' || parsed.protocol === 'neospace:') {
      // Custom scheme: loomspace://status/123 -> host="status", pathname="/123"
      const host = parsed.host ? `/${parsed.host}` : ''
      path = `${host}${parsed.pathname || ''}`
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
    if (!ALLOWED_DEEP_LINK_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix))) {
      return null
    }
    return `${path}${parsed.search}${parsed.hash}`
  } catch {
    return null
  }
}
