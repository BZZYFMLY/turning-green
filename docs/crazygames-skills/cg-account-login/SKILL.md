---
name: cg-account-login
description: Sign players in with their CrazyGames account (server-verified user token) and let guests play, with no external login. Use when a CrazyGames game needs accounts, a backend identity, or must remove Google/e-mail login.
---

# CrazyGames account and guests

## References
- [account-requirements.md](../references/account-requirements.md): what CrazyGames requires (guests, no external
  login, the start-up flow).
- [user-module.md](../references/user-module.md): `getUser`, `getUserToken`, token verification, auth prompt and
  listener, local test parameters.
- Code: [verify-crazygames-token.js](../references/code/verify-crazygames-token.js) (server),
  [client-sign-in.js](../references/code/client-sign-in.js) (client).

## Rules
- External login options (Google, Facebook, e-mail) are forbidden in the CrazyGames build; remove their code, not just the button.
- Guests must be able to play. A guest gets no lasting in-game account (a temporary session only), or one that is
  linked to the CrazyGames account when the guest signs in.
- No in-game logout for a CrazyGames account (CrazyGames reloads the page itself).

## Steps
1. Client: `SDK.user.getUser()`; `null` → guest. Signed in → `SDK.user.getUserToken({ signingKeyType: 'IN_GAME_AUTH' })`.
2. Server: verify the RS256 JWT against the JWKS (match `kid`, cache the keys for an hour, refetch on an unknown
   `kid`), check `exp`, and **`gameId` equals your game id** (otherwise any CrazyGames game's token works). The
   identity is `userId`; take `username` and `profilePictureUrl` from the verified token, not from the client.
3. Issue your own session for `cg-<userId>` (custom token, cookie, or WebSocket auth).
4. Fetch a fresh token at every start (users rename themselves) and update the stored name and picture. Refresh it
   while playing if reconnects need it (it lives 1 hour).
5. Guest: a temporary anonymous session only when they enter multiplayer; no profile, friends or cloud data.
6. A sign-in button for guests (not the main call to action) calls `SDK.user.showAuthPrompt()`; never open the prompt
   automatically. `SDK.user.addAuthListener` switches to the account while playing (or reload in the menu).
7. The CrazyGames username replaces in-game name picking in the CrazyGames build.

## Verify
- Local SDK: `?user_response=user1` / `logged_out`, `?token_response=...`. Local tokens are fake: the server check
  needs the Preview tool.
- Server refuses a token with another `gameId` or a bad signature (unit test).
- To find the game id before the portal shows it: decode the payload of a Preview token once (`gameId`).

## Pitfalls
- `__dangerousUserId` is client-side and spoofable: never trust it.
- Keep the game id (e.g. `CG_GAME_ID`) in the server's environment; without it every token is refused.
