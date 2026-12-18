---
name: cg-locale-and-device
description: Pick the language from CrazyGames systemInfo.locale and decide mobile/desktop from systemInfo.device.type. Use when localizing a CrazyGames build or adding a mobile notice / desktop-only gate.
---

# Language and device from systemInfo

## Sources
- [User module, System info](../../crazy-games/sdk/05-user.md), [Gameplay requirements](../../crazy-games/requirements/03-gameplay.md) (default language English),
  [Technical requirements](../../crazy-games/requirements/02-technical.md) (rely on CG device detection).
- Turnin' Green: [plan §4](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §1](../../../plans/crazygames-submission-checklist.md).

## Steps
1. Language: `SDK.user.systemInfo.locale` (e.g. `hu-HU`) decides; anything unsupported → English. The browser
   language is used only outside CrazyGames. A language the player picked in the settings still wins.
2. Device: `systemInfo.device.type` is `desktop`, `tablet` or `mobile`. A desktop-only game shows its "desktop only"
   notice for `tablet`/`mobile` and does not start. Fall back to a user-agent test only when the SDK gives nothing.
3. On the portal leave "supports mobile devices" unticked for desktop-only games.

## Pitfalls
- Touch detection misclassifies touchscreen laptops: do not use it in the CG build.
- The device gate runs after `SDK.init()`: the inline page script must not decide it in the CG build.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `platformLocale`, `crazyDevice`; `game/src/main.js` (mobile gate);
`game/index.html` (user-agent gate skipped when `window.__TG_CG`).
