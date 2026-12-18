---
name: cg-instant-multiplayer
description: Support the CrazyGames isInstantMultiplayer flag (party leader lands in a joinable private room at once). Use when the QA form asks "IsInstantMultiplayer is supported for party leader".
---

# Instant multiplayer

## Sources
- [Multiplayer requirements](../../crazy-games/requirements/06-multiplayer.md) (Instant Multiplayer), [Game module](../../crazy-games/sdk/04-game.md).
- Turnin' Green: [plan §6.3](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7.2–7.3](../../../plans/crazygames-submission-checklist.md).

## Steps
1. After loading, if `SDK.game.isInstantMultiplayer` is true: create a private room with default settings, without
   the main menu or tutorial.
2. Report it joinable immediately (`updateRoom` with `isJoinable: true`).
3. A lobby or a short configuration screen is allowed in between.

## Verify
QA tool settings: switch on "Instant Multiplayer", Relaunch: the game opens in a new lobby.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `instantMultiplayer`; `game/src/scenes/BootScene.js` → `NewGame` `instant`.
