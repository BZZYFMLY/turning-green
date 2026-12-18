---
name: cg-avatar
description: Show the CrazyGames profile picture as the player's avatar, safely. Use when CG avatars must appear in lobbies, scoreboards or friend lists.
---

# CrazyGames avatars

## Sources
- [User module](../../crazy-games/sdk/05-user.md) (`profilePictureUrl`), [Account integration](../../crazy-games/requirements/05-account-integration.md) (use the CG username and avatar).
- Turnin' Green: [plan §6.6](../../../plans/done/crazygames-multiplayer-plan.md).

## Steps
1. Take `profilePictureUrl` from the **verified** token on the server; accept only `https://images.crazygames.com/...`
   (length-limited, safe characters).
2. Pass it to the client as the session's picture claim; stored photos must equal the session's claim (database rules
   or server check), so nobody can show someone else's or an arbitrary URL.
3. On the client accept only the same host when drawing (an allowlist function).
4. `images.crazygames.com` sends `Access-Control-Allow-Origin: *`, so WebGL/canvas textures can load it with CORS.
5. Show it wherever names appear: own account corner, lobby, scoreboard, friend list. A coloured placeholder when missing.

## Reference implementation (Turnin' Green)
`game/server/auth.js` (picture), `database.rules.json` (photo validators), `game/src/net/connection.js` `safePhoto`,
`game/src/ui/avatar.js`.
