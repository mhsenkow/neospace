/**
 * PWA install helpers — native beforeinstallprompt when Chrome offers it,
 * otherwise a manual “Add to Home screen” path (we can’t force Chrome’s ⋮ menu).
 */

import type { Ref } from 'vue'
import { STANDALONE_MQ, isStandaloneNow } from '~/composables/useStandaloneShell'

const DISMISS_KEY = 'neo-install-dismissed'
const VISIT_COUNT_KEY = 'neo-app-visits'

/** "Not now" is a snooze, not a verdict — the promo comes back after this long */
export const INSTALL_DISMISS_TTL_MS = 30 * 86_400_000

/** The stored value is the dismissal time (legacy "1" reads as long expired). */
export function isInstallDismissalActive(raw: string | null, now = Date.now()): boolean {
  const at = Number(raw)
  return Number.isFinite(at) && at > 0 && now - at < INSTALL_DISMISS_TTL_MS
}

const readDismissed = () => {
  try {
    return typeof localStorage !== 'undefined' && isInstallDismissalActive(localStorage.getItem(DISMISS_KEY))
  } catch {
    return false
  }
}

/**
 * Shared + read synchronously (client-only SPA). Set per-instance onMounted, the
 * promo rendered and animated out on every boot for people who had dismissed it,
 * and a dismiss / clearDismiss from one caller never reached the others.
 */
let dismissed: Ref<boolean> | null = null
let visitCount: Ref<number> | null = null
/** Visit bump is process-wide — layout + banners all call useInstallApp(). */
let visitCountedThisLoad = false

export function useInstallApp() {
  const { $pwa } = useNuxtApp()
  dismissed ??= ref(readDismissed())
  const dismissedRef = dismissed
  visitCount ??= ref(0)
  const visitCountRef = visitCount

  onMounted(() => {
    if (visitCountedThisLoad) {
      try {
        visitCountRef.value = Number(localStorage.getItem(VISIT_COUNT_KEY) || '0')
      } catch {
        /* keep */
      }
      return
    }
    visitCountedThisLoad = true
    try {
      const n = Number(localStorage.getItem(VISIT_COUNT_KEY) || '0') + 1
      localStorage.setItem(VISIT_COUNT_KEY, String(n))
      visitCountRef.value = n
    } catch {
      visitCountRef.value = 2
    }
  })
  // Same definition as the shell: standalone, minimal-ui, fullscreen or iOS home-screen
  const isStandalone = useMediaQuery(STANDALONE_MQ)

  const pwa = computed(
    () =>
      $pwa as
        | {
            showInstallPrompt?: boolean
            isPWAInstalled?: boolean
            install?: () => Promise<unknown>
            cancelInstall?: () => void
          }
        | undefined,
  )

  const isAndroid = computed(() => {
    if (typeof navigator === 'undefined') return false
    return /Android/i.test(navigator.userAgent)
  })

  const isIos = computed(() => {
    if (typeof navigator === 'undefined') return false
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return true
    // iPadOS 13+ reports a Mac user agent — a touch screen tells it apart from a real Mac
    return /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  })

  const alreadyInstalled = computed(
    () => !!pwa.value?.isPWAInstalled || isStandalone.value || isStandaloneNow(),
  )

  const canNativeInstall = computed(() => !!pwa.value?.showInstallPrompt)

  /** Show promo on Android (and iOS tips) when not already installed / dismissed. */
  const showPromo = computed(() => {
    if (alreadyInstalled.value || dismissedRef.value) return false
    if (visitCountRef.value < 2) return false
    return isAndroid.value || isIos.value || canNativeInstall.value
  })

  const installNative = async () => {
    try {
      await pwa.value?.install?.()
    } catch {
      /* user cancelled */
    }
  }

  const dismissPromo = () => {
    dismissedRef.value = true
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      /* ignore */
    }
    pwa.value?.cancelInstall?.()
  }

  const clearDismiss = () => {
    dismissedRef.value = false
    try {
      localStorage.removeItem(DISMISS_KEY)
    } catch {
      /* ignore */
    }
  }

  return {
    pwa,
    isAndroid,
    isIos,
    alreadyInstalled,
    canNativeInstall,
    showPromo,
    installNative,
    dismissPromo,
    clearDismiss,
  }
}
