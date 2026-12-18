---
name: cg-friends
description: Use the player's CrazyGames friends in the game (SDK listFriends) instead of an own friend system: their online state and invites without friend requests. Use when a CG build should list CG friends in game.
---

# CrazyGames friends in the game

## Sources
- [User module, Get friends](../../crazy-games/sdk/05-user.md), [Multiplayer guidelines](../../crazy-games/requirements/06-multiplayer.md).
- Turnin' Green: [plan §6.2](../../../plans/done/crazygames-multiplayer-plan.md).

## Steps
1. `SDK.user.listFriends({ page, size: 50 })` until `hasMore` is false (one call every 250 ms; one at a time).
   Guests get `userNotAuthenticated`: no friends.
2. Map each friend id to your account id (`cg-<id>`) and write the list under the player's own node
   (`cgFriends/<me>/<them> = username`) at every start, replacing the old list.
3. Rules / server: a listed CG friend may read the player's online state and send lobby invites, like a game
   friend; a block cancels both. Only a CG session may write the list; keys must be account ids.
4. CG build UI: show only CG friends (no name#tag requests); BLOCK stays; a friend who never played shows the CG username.
5. Delete the list with the account.

## Verify
Server tests: a CG friend sees the state and can invite; a stranger cannot; after a block neither works.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `crazyFriends`; `game/src/net/friends.js` `syncCrazyFriends`, `watchFriends`;
`game/src/ui/friendsDialog.js`; `database.rules.json` `cgFriends`.
