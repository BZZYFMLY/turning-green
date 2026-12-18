---
name: cg-instant-multiplayer
description: Support the CrazyGames isInstantMultiplayer flag (party leader lands in a joinable private room at once). Use when the QA form asks "IsInstantMultiplayer is supported for party leader".
---

# Instant multiplayer

## References
- [multiplayer-requirements.md](../references/multiplayer-requirements.md): "Instant multiplayer".
- [multiplayer-sdk.md](../references/multiplayer-sdk.md): `isInstantMultiplayer`, `updateRoom`.
- Code: [crazygames-platform.js](../references/code/crazygames-platform.js) (`instantMultiplayer`),
  [game-screen-usage.js](../references/code/game-screen-usage.js) (`boot`).

## Steps
1. After loading, if `SDK.game.isInstantMultiplayer` is true: create a private room with default settings, without
   the main menu or tutorial.
2. Report it joinable immediately (`updateRoom` with `isJoinable: true`).
3. A lobby or a short configuration screen (mode, player count) is allowed in between. Games for 20+ players may put
   the player into public play instead.
4. An invite (`inviteParams`) wins over instant multiplayer: join that room.

## Verify
QA tool settings: switch on "Instant Multiplayer", Relaunch: the game opens in a new lobby.
