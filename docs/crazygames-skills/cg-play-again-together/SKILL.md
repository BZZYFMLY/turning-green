---
name: cg-play-again-together
description: Keep the group together after a match (PLAY AGAIN TOGETHER: next lobby for everyone on the scoreboard). Use when the QA form asks "Game retains friends in a lobby at end of round".
---

# Play again together

## References
- [multiplayer-requirements.md](../references/multiplayer-requirements.md): "Round-based games".
- [multiplayer-sdk.md](../references/multiplayer-sdk.md): report the new room (`updateRoom`).
- Code: [play-again-together.js](../references/code/play-again-together.js) (`playAgain`, `followNext`, rules).

## Steps
1. The match end screen has PLAY AGAIN TOGETHER.
2. The first player to press it creates a new room (same size and visibility, new seed) and writes its code once
   into the old room (`next`).
3. Everyone else still on the scoreboard is moved to that lobby automatically; later presses join it.
4. Server/database rules: `next` is written once, only by a player of the room, only after the game ended, and only
   pointing to a lobby that player created.
5. The new lobby is reported to CrazyGames like any room (joinable while it has seats).

## Verify
Two clients: both end in the same new lobby; a third outsider cannot set `next`.
