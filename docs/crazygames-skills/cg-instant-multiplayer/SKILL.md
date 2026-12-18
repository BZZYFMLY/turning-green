---
name: cg-instant-multiplayer
description: Support the CrazyGames isInstantMultiplayer flag (the party leader lands in a joinable private room at once). Use when the QA form asks "IsInstantMultiplayer is supported for party leader" or a game is listed on the CrazyGames multiplayer page.
---

# Instant multiplayer

## References
- [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md): "Instant multiplayer".
- [multiplayer-sdk.md](../cg-multiplayer-rooms/references/multiplayer-sdk.md): `isInstantMultiplayer`, `updateRoom`.
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`instantMultiplayer`),
  [game-screen-usage.js](../cg-gameplay-events/references/game-screen-usage.js) (`boot`).

## What happens
A player starts a party from CrazyGames (for example the Multiplayer landing page or "Play with friends"). The game
opens with `SDK.game.isInstantMultiplayer === true`. That player is the party leader; the friends follow through the
CrazyGames UI as soon as the leader is joinable.

## Decision at start (after `init`, before the main menu)
1. `inviteParams` set → join that room (an invite always wins).
2. `isInstantMultiplayer` true → create a **private** room with **default settings** and go to its lobby.
3. Otherwise → the normal first screen.

## Steps
1. Skip the main menu, intro and tutorial on this path. A short configuration screen (mode, player count) is
   allowed, but the room must exist and be reported **before** it, so friends can already join.
2. Report it right after creation: `updateRoom({ roomId, isJoinable: true, inviteParams: { room: code } })`.
3. Sign-in first: a CrazyGames account if signed in, else a guest session (no name picking; the CrazyGames username
   or a generated guest name).
4. Defaults: the most common mode and size, private visibility, a random seed or map. The leader can change settings
   in the lobby; joiners see the lobby as usual.
5. Games for 20+ players may put the leader into public gameplay instead, still joinable.
6. Failure (backend down, room limit reached): show a short message and fall back to the main menu with single
   player available; never a blank screen.
7. The flag stays true for the whole session: use it only at start, not again after the player leaves the room.

## Verify
- QA tool settings: switch on "Instant Multiplayer", Relaunch: the game opens in a new private lobby, and the room
  report appears in the QA log at once.
- With "Instant Multiplayer" and "Invite parameters simulation" together, the invite wins.
- Local SDK: there is no URL switch; test the branch by forcing the flag in a debug build.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/game/, https://docs.crazygames.com/requirements/multiplayer/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
