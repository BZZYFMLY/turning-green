# Multiplayer SDK: rooms, invites, instant multiplayer

> Source: https://docs.crazygames.com/sdk/game/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames Game module ("Multiplayer features"). The requirements behind it: [multiplayer-requirements.md](./multiplayer-requirements.md).

## Room data

A room is the unique place where the player is playing or waiting (it need not exist on a server, e.g. a WebRTC
group). With it CrazyGames shows invite buttons, notifications, the player's status and "join friend".

| Field | Meaning |
|---|---|
| `roomId` | Unique within the game at any time; with several regions make it unique across them (e.g. `id + region`). |
| `isJoinable` | Others can join this player, and this player can invite. |
| `inviteParams` | Passed to players who accept an invite or join this player. |

```js
const g = window.CrazyGames.SDK.game;
g.updateRoom({ roomId: "123eu" });                                    // the player entered a room
g.updateRoom({ isJoinable: true, inviteParams: { room: "123" } });   // it can be joined now
g.updateRoom({ isJoinable: false });                                  // full, nobody else can join
g.leftRoom();                                                         // the player left the room
g.updateRoom({ roomId: "123eu", isJoinable: true, inviteParams: { room: "123" } });   // all at once
```

## Joining from an invite

A player who follows an invite notification, an invite link or the friends drawer arrives in one of two ways:

- **The game is already running:** the join listener fires.

  ```js
  const listener = (inviteParams) => { /* go to that room */ };
  g.addJoinRoomListener(listener);
  g.removeJoinRoomListener(listener);
  ```

- **The game loads:** `g.inviteParams` is set (it is `null` when the game was not started from an invite). Check it at
  start; a single value: `g.getInviteParam("room")` (a string or `null`).

## Invite link

```js
const link = g.inviteLink({ room: "123" });   // the CrazyGames URL of the game with these parameters
```

Add a region parameter if rooms are regional, so a join from another region can be handled.

## Instant multiplayer

`g.isInstantMultiplayer` (formerly `isInstantJoin`, deprecated): when true, the player came from a multiplayer entry of
CrazyGames (e.g. the Multiplayer landing page) and must be sent straight into multiplayer, in a joinable place.

## Deprecated: invite button

`g.showInviteButton(params)` / `g.hideInviteButton()` are replaced by room data. Do not use them in new code.
