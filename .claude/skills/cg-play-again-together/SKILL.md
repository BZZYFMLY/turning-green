---
name: cg-play-again-together
description: Keep the group together after a match (PLAY AGAIN TOGETHER: the next lobby for everyone on the scoreboard). Use when the QA form asks "Game retains friends in a lobby at end of round", or a round-based multiplayer game ends with players scattering.
---

# Play again together

## References
- [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md): "Round-based games".
- [multiplayer-sdk.md](../cg-multiplayer-rooms/references/multiplayer-sdk.md): report the new room (`updateRoom`).
- Code: [play-again-together.js](references/play-again-together.js) (`playAgain`, `followNext`, `memoryStore`,
  the server rules as comments).

## Two possible designs
- **Same room, next round:** simplest when the room survives the round: reset the round state, keep the players,
  return to the lobby. Use it if your backend allows it.
- **A new room for the group** (the example): when rooms are single-use (a seed, a log, a closed state). The finished
  room gets a `next` pointer that everyone follows.

## Steps (new-room design)
1. The match end screen has PLAY AGAIN TOGETHER as its main button.
2. The first player to press it creates a new lobby (same size and visibility, new seed) and writes its code once
   into the old room (`next`). Writing must be atomic (set-if-absent); a player who loses the race drops their own
   new lobby and joins the winner's.
3. Everyone else still on the scoreboard follows `next` and moves to that lobby automatically; later presses join it.
   Players who already left are not pulled back.
4. Server or access rules: `next` is written once, only by a player of the room, only after the round ended, and only
   pointing to a lobby that player created.
5. Report the new lobby to CrazyGames like any room (`updateRoom`, joinable while it has seats) and `leftRoom` for the
   old one.
6. Spectators of the old room come along as players if there are seats, else as spectators.
7. If the lobby fills up, the rest get a clear message and the normal menu.

## Adapt
`store` in the example is a three-function adapter (`get`, `setIfAbsent`, `watch`). Implement `setIfAbsent` with your
backend's transaction or conditional write, or a server endpoint.

## Verify
- Two clients press at the same moment: both end in the same new lobby, and only one lobby remains.
- A third client that was not in the room cannot set `next`.
- QA form row "Game retains friends in a lobby at end of round": Yes.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/multiplayer/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
