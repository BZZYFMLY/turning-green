---
name: cg-locale-and-device
description: Pick the language from CrazyGames systemInfo.locale and decide mobile/desktop from systemInfo.device.type. Use when localizing a CrazyGames build or adding a mobile notice / desktop-only gate.
---

# Language and device from systemInfo

## References
- [gameplay-requirements.md](../references/gameplay-requirements.md): English required, language from `locale`.
- [technical-requirements.md](../references/technical-requirements.md): rely on CrazyGames' device detection.
- Code: [crazygames-platform.js](../references/code/crazygames-platform.js) (`platformLocale`, `crazyDevice`),
  [game-screen-usage.js](../references/code/game-screen-usage.js) (`boot`).

## systemInfo

A plain property after `init`: `window.CrazyGames.SDK.user.systemInfo`.

```js
{
  countryCode: "US",
  locale: "en-US",                       // use this for the language
  device: { type: "desktop" },           // "desktop" | "tablet" | "mobile"
  os: { name: "Windows", version: "10" },
  browser: { name: "Chrome", version: "107.0.0.0" },
  applicationType: "web"                 // "web" | "pwa" | "google_play_store" | "apple_store"
}
```

## Steps
1. Language: `systemInfo.locale` (e.g. `hu-HU`) decides; anything unsupported → English. The browser language is used
   only outside CrazyGames. A language the player picked in the settings still wins.
2. Device: `systemInfo.device.type`. A desktop-only game shows its "desktop only" notice for `tablet`/`mobile` and does
   not start. Fall back to a user-agent test only when the SDK gives nothing.
3. On the portal leave "supports mobile devices" unticked for desktop-only games.

## Pitfalls
- Touch detection (`ontouchstart`, `maxTouchPoints`) misclassifies touchscreen laptops: do not use it in the CrazyGames build.
- The device gate runs after `SDK.init()`: an inline page script must not decide it in the CrazyGames build
  (skip it when `window.__CG_BUILD` is set).
