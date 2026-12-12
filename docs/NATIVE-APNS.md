# Native push (APNs) — roadmap

## Current state (Capacitor iOS shell)

- **Web Push / Activity notifications** work in the **installed PWA** and in Safari via the Mastodon Web Push API + `public/push-handler.js` (VAPID, service worker).
- The **App Store Capacitor shell** does **not** register APNs tokens or show remote pushes today. Settings → Notifications explains that Activity push targets the web/PWA install path (`isNativeShell()` disables the web-push toggle in the Cap shell).

## Why

Fediverse Activity payloads are designed around Web Push encryption and instance-managed subscriptions. A native path needs:

1. Per-account device token registration with each Mastodon server (or a LoomSpace relay).
2. Background notification handling that respects multi-account alert prefs (mirrors `neo-web-push-alerts-v1` / account map).
3. App Store privacy disclosures and a clear user opt-in parallel to web push.

## Planned direction

| Phase | Work |
|-------|------|
| 1 | Universal Links + in-app routing (shipped) — open `/notifications`, `/status/:id`, etc. |
| 2 | **Local notifications** only (optional) — e.g. offline queue flush nudges via `@capacitor/local-notifications` |
| 3 | **APNs bridge** — store device token, proxy or direct Mastodon push registration per server capability audit |
| 4 | Parity with web alert toggles (`Push alerts` in Settings) |

## Build / plugins

After adding Capacitor push plugins, run `npx cap sync ios` and bump `CURRENT_PROJECT_VERSION` in `ios/App/App.xcodeproj/project.pbxproj` for TestFlight.

## Related code

- Web push: `app/composables/useWebPush.ts`, `public/push-handler.js`
- Native shell detection: `app/utils/nativeShell.ts`
- Cap review copy: `ios/APP_STORE_CONNECT.md`