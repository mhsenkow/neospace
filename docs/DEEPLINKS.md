# Universal Links & custom scheme (LoomSpace)

## Web origins

Production: `https://neospace.ibm.io` (see `NUXT_PUBLIC_SITE_URL`).

## Apple App Site Association (AASA)

Served from:

- `/.well-known/apple-app-site-association` (Pages function + static copy under `public/`)
- `/apple-app-site-association` (optional duplicate)

Current allowlisted paths include OAuth return, feeds, and profile routes. **`/login` and `/login/*`** are included so Universal Links can reopen the sign-in screen after handoffs from sibling apps (`?compose=loom|bruh|notebook`).

## Custom URL scheme

Capacitor URL types: `loomspace://` (legacy `neospace://`).

In-app resolution: `app/utils/nativeCapabilities.ts` → `resolveUniversalLinkPath`.

Safe prefixes (HTTPS and custom scheme):

| Prefix | Purpose |
|--------|---------|
| `/status/` | Thread deep link |
| `/profile`, `/profile/` | Profile |
| `/groups`, `/groups/` | Hashtag / group |
| `/packs/` | Pack import |
| `/algorithms/` | Algorithm import |
| `/messages`, `/notifications`, `/explore` | Panel routes |
| `/login` | Sign-in (compose handoff when logged out) |

Paths outside this list return `null` (ignored).

## OAuth alignment

Mastodon OAuth redirect: `/auth/callback` — listed in AASA and must match server app redirect URIs (`loomspace://auth/callback` on native).

When adding a new universal route, update **both** `public/.well-known/apple-app-site-association` and `functions/.well-known/apple-app-site-association.ts`, then extend `ALLOWED_DEEP_LINK_PREFIXES` only when the SPA route is safe to open without extra guards.