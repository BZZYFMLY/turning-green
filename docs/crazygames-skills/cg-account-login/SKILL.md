---
name: cg-account-login
description: Sign players in with their CrazyGames account (server-verified user token) and let guests play, with no external login. Use when a CrazyGames game needs accounts, a backend identity, or must remove Google/e-mail login.
---

# CrazyGames account and guests

## Sources
- [Account integration requirements](../../crazy-games/requirements/05-account-integration.md), [User module](../../crazy-games/sdk/05-user.md) (`getUserToken`,
  token verification, auth listener, local testing).
- Turnin' Green: [plan §3](../../../plans/done/crazygames-multiplayer-plan.md) (backend options), [checklist §3](../../../plans/crazygames-submission-checklist.md).

## Rules
- External login options (Google, Facebook, e-mail) are forbidden in the CG build; remove their code, not just the button.
- Guests must be able to play. A guest gets no lasting in-game account (temporary session only).
- No in-game logout for a CG account (CG reloads the page itself).

## Steps
1. Client: `SDK.user.getUser()`; `null` → guest. Signed in → `SDK.user.getUserToken()` (JWT, RS256).
2. Server: verify the RS256 JWT against the JWKS `https://userportal.crazygames.com/.well-known/jwks.json`
   (match `kid`, cache the keys for an hour), check `exp`, and **`gameId` equals your game id** (otherwise any CG game's token works). The identity is
   `userId`; take `username` and `profilePictureUrl` from the verified token, not from the client.
3. Issue your own session for `cg-<userId>` (custom token, cookie, or WebSocket auth).
4. Fetch a fresh token at every start (users rename themselves) and update the stored name and picture.
5. Guest: a temporary anonymous session only when they enter multiplayer; no profile, friends or cloud data.
6. A sign-in button for guests calls `SDK.user.showAuthPrompt()`; `SDK.user.addAuthListener` switches to the account
   while playing (or reload in the menu).
7. The CG name replaces in-game name picking in the CG build.

## Verify
- Local SDK: `?user_response=user1` / `logged_out`, `?token_response=...`.
- Server refuses a token with another `gameId` or a bad signature (unit test).

## Pitfalls
- `__dangerousUserId` is client-side and spoofable: never trust it.
- Keep `CG_GAME_ID` in the server's environment; without it every token is refused.

## Reference implementation (Turnin' Green)
`game/server/auth.js` `verifyCrazyGames`; `game/src/net/cf/auth.js` (`crazyGamesToken`, `crazyGamesUsername`);
`game/src/ui/accountCorner.js`.
