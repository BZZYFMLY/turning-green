---
name: cg-multiplayer-rooms
description: Report rooms to CrazyGames (updateRoom / leftRoom), copy invite links, handle invite parameters and the join listener. Use when making an online multiplayer game work with CG "Play with Friends", invites and notifications.
---

# Rooms, invites and joining

## Sources
- [Multiplayer requirements](../../crazy-games/requirements/06-multiplayer.md), [Game module, multiplayer](../../crazy-games/sdk/04-game.md).
- Turnin' Green: [plan §6.1–6.2](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7](../../../plans/crazygames-submission-checklist.md).

## Steps
1. In a lobby and on every state change: `SDK.game.updateRoom({ roomId, isJoinable, inviteParams: { room: code } })`.
   `roomId` is unique within the game at any time. Joinable = others can enter (a free seat, or a running game that
   accepts spectators).
2. On leaving, kick or room deletion: `SDK.game.leftRoom()`.
3. COPY LINK in the CG build copies `SDK.game.inviteLink({ room: code })`, not your own URL.
4. At start: `SDK.game.inviteParams` (or `getInviteParam('room')`) → go straight to that room, skipping intro and tutorial.
5. While running: `SDK.game.addJoinRoomListener(params => ...)` → join without a reload; ask first if the player is
   in another game.
6. A full or started room should still be enterable as a spectator (CG guideline); list full and running public
   rooms with WATCH.

## Verify (QA tool)
"Game updates multiplayer room" after creating a room; "InviteLink functionality used" after COPY LINK;
"Room join listener used"; QA settings "Invite parameters simulation" `{"room":"CODE"}` + "Call join listener".

## Pitfalls
- Do not use the deprecated invite button API.
- Report `leftRoom` from every exit path, also scene shutdowns.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` (`reportRoom`, `reportLeftRoom`, `crazyInviteLink`, `invitedRoom`, `onCrazyJoinRoom`);
`game/src/scenes/LobbyScene.js`, `game/src/net/rooms.js`.
