---
name: cg-sdk-extras
description: Small CrazyGames SDK features: happytime, setGameContext / clearGameContext for feedback reports, isOfflineMode. Use when polishing a Full Launch integration or the QA tool lists them.
---

# happytime, game context, offline mode

## Sources
- [Game module](../../crazy-games/sdk/04-game.md) (Happy time, Game context, Offline mode).
- Turnin' Green: [plan §4](../../../plans/done/crazygames-multiplayer-plan.md).

## Steps
1. `SDK.game.happytime()` sparingly for real achievements (Turnin' Green: unlocking a technology).
2. `SDK.game.setGameContext({ mode, room, players, day, seed })` while playing, deduplicated (send only on change);
   `clearGameContext()` when leaving the game. Player feedback then carries reproducible state.
3. `SDK.game.isOfflineMode`: a downloaded copy in the CG app; hide multiplayer and every network feature.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `happytime`, `gameContext`, `offlineMode`; `game/src/net/config.js` `firebaseConfigured`.
