---
name: cg-sdk-init
description: Load and initialize the CrazyGames HTML5 SDK v3 safely (script injection, init timeout, disabled environment, loading events). Use when wiring the SDK into a game or debugging a game that hangs or misbehaves outside CrazyGames.
---

# Loading and initializing the SDK

## References
- [sdk-basics.md](../references/sdk-basics.md): script, `init`, environments, error format.
- [game-events.md](../references/game-events.md): `loadingStart` / `loadingStop`.
- Code: [crazygames-platform.js](../references/code/crazygames-platform.js) (`loadCrazyGames`, `setLoading`),
  [game-screen-usage.js](../references/code/game-screen-usage.js) (`boot`).

## Steps
1. In the CrazyGames build only, inject `https://sdk.crazygames.com/crazygames-sdk-v3.js` (or a `<script>` in `<head>`).
2. `await SDK.init()` with a timeout (8 s): the game must start even if the SDK never answers.
3. Treat `SDK.environment === 'disabled'` (outside CrazyGames) as "no SDK". `'local'` (localhost) and the Preview
   (`crazygames`) work.
4. Wrap the SDK in one platform module: every call is optional-chained and in `try`, so an SDK error never stops the game.
5. Initialize **before** the game reads settings or saves (the Data module replaces `localStorage`, see `cg-data-module-saves`).
6. `SDK.game.loadingStart()` when your own loading starts, `loadingStop()` when the first screen is ready.

## Verify
- Offline / blocked SDK: the game still starts (single player).
- QA tool: "Loading Start" and "Loading Stop" turn green.

## Pitfalls
- Calling SDK methods before `init` resolves throws.
- Do not depend on `__dangerousUserId` or other client data for security (see `cg-account-login`).
