---
name: cg-play-again-together
description: Keep the group together after a match (PLAY AGAIN TOGETHER: next lobby for everyone on the scoreboard). Use when the QA form asks "Game retains friends in a lobby at end of round".
---

# Play again together

## Sources
- [Multiplayer requirements](../../crazy-games/requirements/06-multiplayer.md) (round-based games).
- Turnin' Green: [plan §6.4](../../../plans/done/crazygames-multiplayer-plan.md), spec `spec/multiplayer.md`.

## Steps
1. The match end screen has PLAY AGAIN TOGETHER.
2. The first player to press it creates a new room (same size and visibility, new seed) and writes its code once
   into the old room (`next`).
3. Everyone else still on the scoreboard is moved to that lobby automatically; later presses join it.
4. Server/database rules: `next` is written once, only by a player of the room, only after the game ended.

## Verify
Two clients: both end in the same new lobby; a third outsider cannot set `next`.

## Reference implementation (Turnin' Green)
`game/src/net/rooms.js` `playAgain`; `game/src/scenes/MatchEndScene.js`; `database.rules.json` `rooms/$room/next`.
