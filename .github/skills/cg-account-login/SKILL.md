---
name: cg-account-login
description: Sign players in with their CrazyGames account (server-verified user token), let guests play, link existing in-game accounts, and remove external logins. Use when a CrazyGames game needs accounts or a backend identity, must remove Google/e-mail login, or wants to link CrazyGames accounts to its own.
---

# CrazyGames account, guests and account linking

## References
- [account-requirements.md](references/account-requirements.md): what CrazyGames requires (guests, no external
  login, the start-up flow, linking).
- [user-module.md](references/user-module.md): `getUser`, `getUserToken`, token verification, auth prompt and
  listener, account link prompt, local test parameters.
- Code: [verify-crazygames-token.js](references/verify-crazygames-token.js) (server),
  [client-sign-in.js](references/client-sign-in.js) (client).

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

## Account linking (games with their own accounts)
Needed when players already have accounts in your game (e.g. from the web version), or when you create accounts for
CrazyGames guests (then it is strongly recommended).
1. Never offer your own login form in the CrazyGames build. Instead, when a signed-in CrazyGames player could own an
   existing account (e.g. it has progress elsewhere), ask with the standard modal:
   ```js
   const { response } = await SDK.user.showAccountLinkPrompt();   // "yes" | "no"
   // errors: showAccountLinkPromptInProgress, userNotAuthenticated
   ```
2. On "yes", connect the accounts on the server: for example the player gets a one-time link code on the web
   version and enters it here, and the server stores `crazyGamesId = userId` on the existing account (after
   verifying the CrazyGames token). On "no", continue with the CrazyGames-only account.
3. Moving progress between accounts (import or export) is your responsibility: merge deliberately, never overwrite.
4. Local test: `?link_account_response=yes|no|logged_out`.

## Adapt
- Server: the example uses Web Crypto only (Workers, Deno, Node 20+); with a JWT library use the JWKS helper and add
  the `gameId` check (see user-module.md).
- Session transport: replace `/api/whoami` and `/api/guest` with your backend's sign-in calls (custom token,
  cookie, or the first WebSocket message).

## Verify
- Local SDK: `?user_response=user1` / `logged_out`, `?token_response=...`. Local tokens are fake: the server check
  needs the Preview tool.
- Server refuses a token with another `gameId`, a bad signature or an expired token (unit tests).
- To find the game id before the portal shows it: decode the payload of a Preview token once (`gameId`).

## Pitfalls
- `__dangerousUserId` is client-side and spoofable: never trust it.
- Keep the game id (e.g. `CG_GAME_ID`) in the server's environment; without it every token is refused.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/user/, https://docs.crazygames.com/requirements/account-integration/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
