---
name: cg-gameplay-events
description: Send CrazyGames gameplayStart / gameplayStop at the right moments. Use when the QA tool reports "First gameplay start" problems, or when menus, pauses, ads and game over screens are added.
---

# gameplayStart / gameplayStop

## References
- [game-events.md](references/game-events.md): the calls and the initial download measurement.
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`setPlaying`),
  [game-screen-usage.js](references/game-screen-usage.js) (`boot`, `GameScreen.frame`, `gameOver`, `leave`).

## Rules
- `gameplayStart` when the player is actually in control of gameplay; `gameplayStop` on pause menu, dashboards that
  cover play, main menu, game over, ads, leaving the game.
- In multiplayer the simulation may keep running under a menu, but the player is not playing: send `gameplayStop`.
- The first `gameplayStart` ends the initial download measurement: send it from the game screen, never from the menu.
- Not on tab or focus changes: CrazyGames handles those.

## Steps
1. Keep one `playing` boolean in the platform module; `setPlaying(on)` only calls the SDK when it changes.
2. Each frame (or on state changes) of the game screen: `setPlaying(!pauseMenuOpen && !ended)`.
3. On leaving the game screen by any path: `setPlaying(false)`.

## Adapt
The example's `GameScreen` is a plain class. In case of Phaser: call `frame()` from the scene's `update()` and
`leave()` from its `shutdown` event.

## Verify
QA tool: Gameplay Start/Stop events appear when opening and closing the pause menu; "First gameplay start" turns green
only after entering the game screen.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/game/, https://docs.crazygames.com/requirements/technical/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
