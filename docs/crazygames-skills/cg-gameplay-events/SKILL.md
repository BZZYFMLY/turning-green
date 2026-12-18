---
name: cg-gameplay-events
description: Send CrazyGames gameplayStart / gameplayStop at the right moments. Use when the QA tool reports "First gameplay start" problems, or when menus, pauses, ads and game over screens are added.
---

# gameplayStart / gameplayStop

## Sources
- [Game module](../../crazy-games/sdk/04-game.md), [Technical requirements](../../crazy-games/requirements/02-technical.md) (initial download measured until the first `gameplayStart`).
- Turnin' Green: [plan §4](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7.2](../../../plans/crazygames-submission-checklist.md) ("First gameplay start implemented correctly").

## Rules
- `gameplayStart` when the player is actually in control of gameplay; `gameplayStop` on pause menu, dashboards that
  cover play, main menu, game over, ads, leaving the game.
- In multiplayer the simulation may keep running under a menu, but the player is not playing: send `gameplayStop`.
- The first `gameplayStart` ends the initial download measurement: send it from the game screen, never from the menu.

## Steps
1. Keep one `playing` boolean in the platform module; `setPlaying(on)` only calls the SDK when it changes.
2. Each frame (or on state changes) of the game screen: `setPlaying(!pauseMenuOpen && !ended)`.
3. On leaving the game screen: `setPlaying(false)`.

## Verify
QA tool: Gameplay Start/Stop events appear when opening and closing the pause menu.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `setPlaying`; `game/src/scenes/GameScene.js` `update` and `cleanup`.
