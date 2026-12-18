---
name: cg-avatar
description: Show the CrazyGames profile picture as the player's avatar, safely. Use when a CrazyGames game shows players (lobby, scoreboard, friends, account corner).
---

# CrazyGames avatars

## References
- [user-module.md](../references/user-module.md): `profilePictureUrl` in the user object and the token.
- [account-requirements.md](../references/account-requirements.md): use the CrazyGames username and avatar.
- Code: [avatar.js](../references/code/avatar.js) (`safePhoto`, placeholder, rule example),
  [verify-crazygames-token.js](../references/code/verify-crazygames-token.js) (picture from the token).

## Steps
1. Take `profilePictureUrl` from the **verified** token on the server; accept only `https://images.crazygames.com/...`
   (length-limited, safe characters).
2. Pass it to the client as the session's picture claim; stored photos must equal the session's claim (database rules
   or a server check), so nobody can show someone else's or an arbitrary URL.
3. On the client accept only the same host when drawing (an allowlist function).
4. `images.crazygames.com` sends `Access-Control-Allow-Origin: *`, so WebGL/canvas textures can load it with CORS.
5. Show it wherever names appear: own account corner, lobby, scoreboard, friend list. A coloured placeholder when missing.
