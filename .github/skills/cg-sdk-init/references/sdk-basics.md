# CrazyGames HTML5 SDK v3: loading, init, environments

> Source: https://docs.crazygames.com/sdk/intro/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames SDK introduction.

## Modules

`window.CrazyGames.SDK` has the modules `ad` (video ads, adblock detection), `banner`, `game` (events, settings,
multiplayer), `user` (account, system info, friends, leaderboard score) and `data` (cloud saves). In-game purchases
are invite-only (Xsolla).

## Loading and init

```html
<!-- in <head>, before the game code (or injected only in the CrazyGames build) -->
<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
```

```js
await window.CrazyGames.SDK.init();   // required in v3; the SDK is unusable until it resolves
```

- Initialize during the loading screen, before the game reads settings or saves: the Data module preloads the
  player's data during `init`.
- Async methods return promises (no callbacks). Errors always have the form `{ code, message }`.
- v3 changes from v2: manual `init`; `environment`, `user.isUserAccountAvailable` and `user.systemInfo` are plain
  properties; loading events are `loadingStart()` / `loadingStop()`.

## Environments (`SDK.environment`)

| Value | Where | Behaviour |
|---|---|---|
| `uninitialized` | anywhere, before `init` resolves | do not call SDK methods |
| `local` | `localhost`, `127.0.0.1` (or any domain with `?useLocalSdk=true`) | works with simulated values; ads show an overlay text; events are logged to the console |
| `crazygames` | CrazyGames domains, the Preview / QA tool (`crazygames.com/preview`) | the real thing |
| `disabled` | any other domain (your own site) | `init` waits ~7 s, then **every method throws**: treat it as "no SDK" |

The Preview tool on the Developer Portal is the most realistic test: upload the build there.
