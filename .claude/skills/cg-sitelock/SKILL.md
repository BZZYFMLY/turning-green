---
name: cg-sitelock
description: Lock an HTML5 game to CrazyGames domains (sitelock) without breaking the website or the iOS and Android apps, protect an iframe game with a CSP header, and check the Origin on the backend. Use when a CrazyGames build must not run elsewhere, or a sitelocked game shows a white screen in the CrazyGames app.
---

# Sitelock and allowed origins

## References
- [technical-requirements.md](../cg-build-target/references/technical-requirements.md): "Sitelock".
- Code: [sitelock.js](references/sitelock.js) (`allowedHost`, `sitelock`, `IFRAME_CSP`, `allowedOrigin`).

## HTML5 package (the usual case)
CrazyGames serves the game from a `*.crazygames.com` host, e.g.
`https://<game>.game-files.crazygames.com/<game>/<build>/index.html`, on the website and in both apps.
1. In the CrazyGames build only, check the game's **own** hostname first thing: `crazygames.com` or any
   `*.crazygames.com` (plus `localhost` / `127.0.0.1` for local testing).
2. On any other host show "Available only on CrazyGames" (or a blank screen) and stop.
3. If you check the embedder instead (`document.referrer`, `location.ancestorOrigins`), compare the host only: in the
   iOS app the embedding page's scheme is `capacitor`, not `https`.
4. Optional: obfuscate the check (e.g. obfuscator.io) so it is harder to remove.

## Iframe game (served from your server)
Send `Content-Security-Policy: frame-ancestors 'self' *.crazygames.com capacitor://*.crazygames.com`.
Keep the `capacitor://` entry: without it the iOS app shows a white screen with only a CSP violation in the console.
`frame-ancestors` applies to every ancestor (the app embeds `games.crazygames.com`, which embeds the game).

## Backend
Servers the game talks to check the `Origin` header for CORS and WebSocket upgrades: allow
`https://*.game-files.crazygames.com` and, for local testing, `http://localhost:*` / `http://127.0.0.1:*`.

## Verify
- The package runs in the Preview and on localhost; copied to another host it shows the notice.
- QA form "Runs on all CrazyGames domains": Yes (nothing blocks a CrazyGames origin).
- iOS app (if mobile is supported): no white screen.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/resources/html5/sitelock/, https://docs.crazygames.com/requirements/technical/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
