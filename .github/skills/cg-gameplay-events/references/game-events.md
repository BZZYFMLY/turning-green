# Gameplay and loading events

> Source: https://docs.crazygames.com/sdk/game/, https://docs.crazygames.com/requirements/technical/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames Game module and technical requirements.

## gameplayStart / gameplayStop

```js
window.CrazyGames.SDK.game.gameplayStart();
window.CrazyGames.SDK.game.gameplayStop();
```

- `gameplayStart` whenever the player starts or resumes playing (game start, resume, revive, next level).
- `gameplayStop` on every break: entering a menu, level end, pause.
- Do **not** send them when the player switches tab or focus; CrazyGames handles that itself.
- CrazyGames uses them to avoid heavy work on the site during play and to report gameplay metrics (required for a
  Full Launch; for a Basic Launch with the SDK, at least the first `gameplayStart` is required).

## The first gameplayStart measures the initial download

- The **initial download size** is measured from the start of loading until the first `gameplayStart`; it must be
  **≤ 50 MB** (≤ 20 MB to be eligible for the mobile homepage).
- Send it only when the player is really in a playable state: menus and extra loading steps do not count.
- Without the SDK the total file size counts instead (then ≤ 50 MB).

## loadingStart / loadingStop (optional, Full Launch)

```js
window.CrazyGames.SDK.game.loadingStart();   // your own loading begins
window.CrazyGames.SDK.game.loadingStop();    // loading done, the first screen is ready
```

They let CrazyGames report loading times and fail rates.
