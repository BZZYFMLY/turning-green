---
name: cg-sdk-init
description: Load and initialize the CrazyGames HTML5 SDK v3 safely (script injection, init timeout, disabled environment, loading events) behind one platform module. Use when wiring the SDK into a game or debugging a game that hangs or misbehaves outside CrazyGames.
---

# Loading and initializing the SDK

## References
- [sdk-basics.md](references/sdk-basics.md): script, `init`, environments, error format.
- [game-events.md](../cg-gameplay-events/references/game-events.md): `loadingStart` / `loadingStop`.
- Code: [crazygames-platform.js](references/crazygames-platform.js) — the platform module every other cg-* skill
  uses (`loadCrazyGames`, `setLoading`, and one section per feature);
  [game-screen-usage.js](../cg-gameplay-events/references/game-screen-usage.js) (`boot`).

## Steps
1. In the CrazyGames build only, inject `https://sdk.crazygames.com/crazygames-sdk-v3.js` (or a `<script>` in `<head>`).
2. `await SDK.init()` with a timeout (8 s): the game must start even if the SDK never answers.
3. Treat `SDK.environment === 'disabled'` (outside CrazyGames) as "no SDK". `'local'` (localhost) and the Preview
   (`crazygames`) work.
4. Wrap the SDK in one platform module: every call is optional-chained and in `try`, so an SDK error never stops the game.
5. Initialize **before** the game reads settings or saves (the Data module replaces `localStorage`, see `cg-data-module-saves`).
6. `SDK.game.loadingStart()` when your own loading starts, `loadingStop()` when the first screen is ready.

## Adapt
- The module is engine-neutral; the only engine hook is the master mute (`setAudioMuter`, see `cg-audio-mute`).
- Without Vite: replace `import.meta.env.VITE_PLATFORM` / `VITE_CG_*` with your bundler's build-time constants.

## Verify
- Offline / blocked SDK: the game still starts (single player).
- QA tool: "Loading Start" and "Loading Stop" turn green.

## Pitfalls
- Calling SDK methods before `init` resolves throws.
- Do not depend on `__dangerousUserId` or other client data for security (see `cg-account-login`).

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/intro/, https://docs.crazygames.com/sdk/game/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
