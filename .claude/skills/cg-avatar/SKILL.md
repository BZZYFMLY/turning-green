---
name: cg-avatar
description: Show the CrazyGames profile picture as the player's avatar, safely and with a fallback. Use when a CrazyGames game shows players (lobby, scoreboard, friends, account corner).
---

# CrazyGames avatars

## References
- [user-module.md](../cg-account-login/references/user-module.md): `profilePictureUrl` in the user object and the token.
- [account-requirements.md](../cg-account-login/references/account-requirements.md): use the CrazyGames username and avatar.
- Code: [avatar.js](references/avatar.js) (`safePhoto`, `loadAvatar`, `drawAvatar`, `placeholder`),
  [verify-crazygames-token.js](../cg-account-login/references/verify-crazygames-token.js) (picture from the token).

## Trust
1. Take `profilePictureUrl` from the **verified** token on the server; accept only `https://images.crazygames.com/...`
   (length-limited, safe characters).
2. Keep it in the session; stored profiles may only carry the session's own picture (server check or database
   access rule), so nobody can show someone else's or an arbitrary URL (tracking pixels, offensive images).
3. On the client, draw only allowlisted hosts (`safePhoto`), also for pictures read back from the backend.

## Display
4. `images.crazygames.com` sends `Access-Control-Allow-Origin: *`: load with `crossOrigin = 'anonymous'`, so canvas and
   WebGL textures are not tainted.
5. Show it wherever names appear: own account corner, lobby, scoreboard, friend list, chat.
6. Fallback: a coloured circle with the initial, stable per name; also while the image loads and when it fails.
7. Cache per URL; retry a failed URL only on the next screen. The picture changes when the player changes it on
   CrazyGames: the next start brings the new URL in the token, so update the stored profile then.
8. Draw small and round (24–48 px in lists); the source images are larger, so downscale once per URL if you have many.

## Adapt
In case of Phaser: load with `scene.load.setCORS('anonymous')` and `scene.load.image(key, url)` at runtime, then mask
the image with a circle. DOM UI: an `<img>` with `border-radius: 50%`.

## Verify
- A profile write with a foreign picture URL is refused (test).
- With the network blocked for `images.crazygames.com` the placeholders appear and nothing breaks.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/user/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
