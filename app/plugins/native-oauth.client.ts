/**
 * Capacitor deep-link & Universal Link handler:
 * - OAuth callbacks (`loomspace://auth/callback`, legacy `neospace://`, HTTPS)
 * - In-app Universal Links (`/status/:id`, `/groups/:tag`, `/packs/import`, etc.)
 */
import { App } from '@capacitor/app'
import { closeOAuthBrowser } from '~/utils/nativeAuth'
import {
  isNativeShell,
  isOAuthCallbackUrl,
  oauthCallbackRouteFromUrl,
} from '~/utils/nativeShell'
import { resolveUniversalLinkPath } from '~/utils/nativeCapabilities'

export default defineNuxtPlugin(() => {
  if (!isNativeShell()) return

  const router = useRouter()

  void App.addListener('appUrlOpen', async ({ url }) => {
    if (isOAuthCallbackUrl(url)) {
      await closeOAuthBrowser()
      const path = oauthCallbackRouteFromUrl(url)
      await router.replace(path)
      return
    }
    const deepPath = resolveUniversalLinkPath(url)
    if (deepPath) {
      await router.push(deepPath)
    }
  })
})
