---
name: cg-sdk-extras
description: Small CrazyGames SDK features: happytime, setGameContext / clearGameContext for feedback reports, isOfflineMode, reportGameCompletedPercentage. Use when polishing a Full Launch integration or the QA tool lists them.
---

# happytime, game context, offline mode, completion

## References
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`happytime`, `gameContext`, `offlineMode`),
  [game-screen-usage.js](../cg-gameplay-events/references/game-screen-usage.js) (`GameScreen.frame`, `GameScreen.leave`).

## The calls

```js
const g = window.CrazyGames.SDK.game;
g.happytime();                               // the site celebrates (confetti)
g.setGameContext({ level: 12 });             // attached to player feedback (e-mail and Developer Portal)
g.clearGameContext();                        // when it is no longer relevant
g.isOfflineMode;                             // true: a downloaded copy in the CrazyGames app
g.reportGameCompletedPercentage(50);         // 0–100, progression or completion
```

## Steps
1. `happytime()` sparingly, for real achievements (a boss beaten, a record, a major unlock); not for every level or item.
2. `setGameContext({ mode, room, players, level, seed })` while playing, deduplicated (send only on change);
   `clearGameContext()` when leaving the game. Player feedback then carries reproducible state.
3. `isOfflineMode`: maybe no internet; hide multiplayer and every network feature (only rewarded ads may work there).
4. `reportGameCompletedPercentage`: report 100 at a meaningful completion point (endless games define their own
   milestone, consistently), intermediate values when there are levels or chapters; it should only move forward. After
   a content update report the recalculated value at game start. Leave it out if completion has no meaning in the game.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/game/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
