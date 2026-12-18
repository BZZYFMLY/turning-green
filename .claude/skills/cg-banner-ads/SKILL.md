---
name: cg-banner-ads
description: Show CrazyGames in-game banners (fixed or responsive) on suitable screens by the rules, and clear them correctly. Use when adding banner ads to a CrazyGames game in Full Launch.
---

# In-game banners

## References
- [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md): ads are off in Basic Launch.
- Code: [banners.js](references/banners.js) (`showBanner`, `showResponsiveBanner`, `hideBanner`, `hideAllBanners`).

## The banner API

```js
const b = window.CrazyGames.SDK.banner;
await b.requestBanner({ id: "banner-container", width: 300, height: 250 });   // a visible div of exactly that size
await b.requestResponsiveBanner("responsive-container");                      // the largest size that fits
b.clearBanner("banner-container");
b.clearAllBanners();
```

Fixed sizes: 728×90, 300×250, 320×50, 468×60, 320×100. Responsive sizes: 970×90, 320×50, 160×600, 336×280, 728×90,
300×600, 468×60, 970×250, 300×250, 250×250, 120×600 (centred in the container; nothing if none fits).

Errors: `bannersDisabled` (Basic Launch, kids site, the CrazyGames mobile app), `unfilled`, `missingId`, `notVisible`
(the container is not fully visible), `noAvailableSizes`, `notCreated`, `videoAdPlaying`, `invalidSize`,
`bannerCooldown` (the same container within 20 s), `maxRefreshReached` (the session limit), `other`.

## Rules
- Only on useful screens that stay open ≥ 5 s on average (menu, results, shop, level select); **never during gameplay**.
- Never covering game UI, at any window size, mobile included; at most 2 banners on a screen.
- Clearly distinguishable from game content; no "Advertisement" frame needed.
- CrazyGames refreshes visible banners automatically; do not refresh yourself (20 s cooldown counts both).
- Clear the banner when its screen closes, or the old one flashes on the next request.
- Banners cost performance: do not show them where the game is heavy.

## Steps
1. Reserve a place in the screen layout that fits the banner at the smallest iframe size (821×462), or use a
   responsive container that shrinks with the layout.
2. On screen open: `showBanner(id, size, position)`; on screen close or when gameplay starts: `hideBanner(id)`.
3. Treat every error as "no banner": hide the container, keep the layout; after `bannersDisabled` or
   `maxRefreshReached` stop requesting for the session.
4. Keep banners off in Basic Launch builds (they fail with `bannersDisabled` anyway) and never show an empty box.

## Adapt
Banners are HTML elements over the canvas: position them from your UI layout in CSS pixels. In case of Phaser: a DOM
element (`scene.add.dom`) or a div positioned from the scale manager's canvas bounds.

## Verify
Locally the SDK shows a demo banner; resize to 821×462 and check nothing is covered; the QA tool lists the banner
requests (grey in Basic Launch).

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/banners/, https://docs.crazygames.com/requirements/ads/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
