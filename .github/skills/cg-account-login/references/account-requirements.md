# Account integration requirements

> Source: https://docs.crazygames.com/requirements/account-integration/, https://docs.crazygames.com/requirements/technical/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames account integration requirements. The SDK calls: [user-module.md](./user-module.md).

## What CrazyGames wants

- No standalone in-game username or avatar: use the CrazyGames ones.
- No extra login flow in the game.
- Guests can always play.

## Scenarios

| Game | Basic Launch | Full Launch |
|---|---|---|
| No user accounts | nothing to integrate; progress may use the Data module | show the CrazyGames username and avatar (`getUser()`; `null` → continue as guest); progress in the Data module |
| Own back-end with accounts | guests and CrazyGames users play as guests by default; **no external login** (Google, Facebook, e-mail) | the in-game account flow below |

## In-game account flow (Full Launch)

At **every** game start (devices are shared, profiles change):

1. `getUserToken()` and verify it on the server (signature, expiry, **`gameId`**) → `userId`.
2. **Not signed in** (`userNotAuthenticated`): let the player start as a guest, as the main path.
   - Do not create an in-game account for a guest, or if you do, it must be linkable when the guest signs in later.
     Do not identify guests across sessions by local data alone (shared devices).
   - A "Log in with CrazyGames" button is allowed, not as the main call to action; a good place is the top right
     corner; it calls `showAuthPrompt()`. Never open the prompt automatically.
3. **Signed in:**
   - known `userId`: update the stored username and avatar (they can change), load the player's data, play;
   - new `userId`: create the account automatically, keyed by `userId` (never by username); optionally move the
     guest progress to it.

During the game:

- A guest who signs in while playing is detected with the auth listener → follow the signed-in path (reload if needed).
- A sign-out reloads the page: nothing to do.
- **No in-game logout and no external login** (Facebook, Google, e-mail). Importing or exporting accounts is the game's
  responsibility; the SDK's account link prompt helps (recommended if the game creates accounts for guests).

## Progress save (Full Launch, unless the game has no progress)

1. Preferably the **Data module**: saved to the CrazyGames account; guests' progress is local and moves to the cloud
   when they sign in (if there was none).
2. Or your own back-end linked to `userId` (mind guests signing in, one player on several devices, several players on
   one device).
3. Or CrazyGames' Automatic Progress Save (not for games with in-game purchases).

## User consent

If the game collects personal data beyond the SDK's own events (names, avatars, chat, server saves), it shows new
players a **Terms & Conditions and/or Privacy Policy** notice. A simple notice is recommended, not a blocking pop-up;
opening the policy in a new tab is fine.
