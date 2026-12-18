# User module: account, token, sign-in

> Source: https://docs.crazygames.com/sdk/user/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames User module. Friends (`listFriends`) and system info (`systemInfo`) are in the skills that use them.

## Availability

```js
const u = window.CrazyGames.SDK.user;
if (!u.isUserAccountAvailable) { /* another site embeds the game: no account features */ }
```

## The current user

```js
const user = await u.getUser();   // null: not signed in on CrazyGames (a guest)
// { __dangerousUserId, username, profilePictureUrl }
```

- `username`: 6–20 characters, letters, digits, period and underscore.
- `profilePictureUrl`: an `https://images.crazygames.com/...` address.
- **Never authenticate with `__dangerousUserId`**: anything in the browser can be forged. Use the token.

## User token

```js
const token = await u.getUserToken({ signingKeyType: "IN_GAME_AUTH" });   // a JWT; error userNotAuthenticated for guests
```

- Lifetime 1 hour; the SDK refreshes and caches it. Do not store it: call the method whenever a token is needed.
- **Signing keys:** `IN_GAME_AUTH` (recommended, header `kid: "ingame-auth"`) or `IN_GAME_AUTH_LEGACY` (used when no
  signing key is given, `kid: "ingame-auth-legacy"`). Use the same key for every call (the SDK caches the token).
- Payload: `{ userId, gameId, username, profilePictureUrl, iat, exp }`.
- Never decode the token on the client to trust it; the client gets name and avatar from `getUser()`.

## Verifying the token on the server

- RS256 signature against the JWKS `https://userportal.crazygames.com/.well-known/jwks.json` (both keys are in it;
  pick the key by the header `kid`). Most JWT libraries fetch and cache the JWKS.
- Check `exp`.
- **Check `gameId` equals your game id** (shown on the Developer Portal under the game name). Otherwise a token from any
  other CrazyGames game signs in to yours.
- The identity is `userId` (stable); `username` and the picture can change.

```ts
import { createRemoteJWKSet, jwtVerify } from "jose";
const jwks = createRemoteJWKSet(new URL("https://userportal.crazygames.com/.well-known/jwks.json"));
export async function verifyCrazyGames(token: string, gameId: string) {
  const { payload } = await jwtVerify(token, jwks, { algorithms: ["RS256"] });
  if (String(payload.gameId) !== gameId) throw new Error("token of another game");
  return payload as { userId: string; username: string; profilePictureUrl: string };
}
```

## Sign-in prompt and listener

```js
const user = await u.showAuthPrompt();   // CrazyGames log in / register popup
// errors: showAuthPromptInProgress, userAlreadySignedIn, userCancelled

const listener = (user) => { /* the guest signed in: switch to the account */ };
u.addAuthListener(listener);
u.removeAuthListener(listener);
```

- The auth listener fires on **sign-in only**. A sign-out reloads the whole page.
- Games that rely on the Data module or Automatic Progress Save are reloaded by CrazyGames on sign-in automatically.
- `u.showAccountLinkPrompt()` → `{ response: "yes" | "no" }` is the standard modal for linking a CrazyGames account to an
  existing in-game account (only for games with their own accounts).

## Local testing (localhost)

The local SDK returns fixed values; change them with query parameters:

| Parameter | Affects | Values |
|---|---|---|
| `?user_account_available=false` | `isUserAccountAvailable` | `false` (default `true`) |
| `?user_response=` | `getUser` | `user1`, `user2`, `logged_out` |
| `?token_response=` | `getUserToken` | `user1`, `user2`, `expired_token`, `logged_out` |
| `?show_auth_prompt_response=` | `showAuthPrompt` | `user1`, `user2`, `user_cancelled` |
| `?link_account_response=` | `showAccountLinkPrompt` | `yes`, `no`, `logged_out` |

Defaults: `user1` everywhere, link prompt `yes`, account available. Local tokens are not real CrazyGames tokens; a
real server check needs the Preview tool.
