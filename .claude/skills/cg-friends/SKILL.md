---
name: cg-friends
description: Use the player's CrazyGames friends in the game (SDK listFriends) instead of an own friend system: their online state and invites without friend requests. Use when a CrazyGames multiplayer game has (or needs) a friend list.
---

# CrazyGames friends in the game

## References
- [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md): guidelines (use the friends list).
- [user-module.md](../cg-account-login/references/user-module.md): signed-in users, account ids.
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`crazyFriends`),
  [friends-sync.js](references/friends-sync.js) (`syncCrazyFriends`, `friendMap`, the server rules as comments).

## listFriends

```js
// page starts at 1, size at most 50
const page = await window.CrazyGames.SDK.user.listFriends({ page: 1, size: 50 });
// { friends: [{ id, username, profilePictureUrl }], page: 1, size: 50, hasMore: false, total: 1 }
```

Errors: `userNotAuthenticated` (a guest), `rateLimited` (at most one call every 250 ms), `requestInProgress` (one call
at a time), `unexpectedError`.

## Steps
1. Call `listFriends({ page, size: 50 })` until `hasMore` is false, sequentially, ≥ 250 ms apart. Guests: no friends.
2. Map each friend id to your account id (`cg-<id>`) and write the list under the player's own record
   (`cgFriends/<me>/<them> = username`) at every start, replacing the old list.
3. Server / access rules: a listed CrazyGames friend may read the player's online state and send lobby invites, like
   a game friend; a block cancels both. Only a CrazyGames session may write the list; keys must be account ids.
4. CrazyGames build UI: show only CrazyGames friends (no in-game friend requests); BLOCK stays; a friend who never
   played shows the CrazyGames username.
5. Delete the list with the account.

## Adapt
`store.set(path, value)` in the example is your backend write. The access rules are described in the file's comment;
express them in your database's rules or your server's checks.

## Verify
Server tests: a CrazyGames friend sees the state and can invite; a stranger cannot; after a block neither works.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/user/, https://docs.crazygames.com/requirements/multiplayer/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
