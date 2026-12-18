---
name: cg-page-fixes
description: Apply CrazyGames' common HTML5 fixes: no own fullscreen button, no context menu, no text selection, no page scrolling by Space/arrows, pause on a key other than Esc. Use when preparing a page for the CG iframe.
---

# Common fixes for the CrazyGames iframe

## Sources
- [Common HTML5 fixes](../../crazy-games/sdk/12-html5-common-fixes.md), [Gameplay requirements](../../crazy-games/requirements/03-gameplay.md) (no fullscreen button).
- Turnin' Green: [plan §1 (row 4), §4, §5](../../../plans/done/crazygames-multiplayer-plan.md).

## Steps
1. No own fullscreen button or "press F11" hint in the CG build (CG has its own); a small-window notice only asks
   for a larger window.
2. `contextmenu` → `preventDefault()`; `body { user-select: none }` (text fields keep selection).
3. `keydown` Space and arrows → `preventDefault()` unless the target is an input/textarea, so the portal page does not scroll.
4. Esc leaves fullscreen on CrazyGames: give the pause menu a second key (`P`) and mention it in the help.

## Reference implementation (Turnin' Green)
`game/index.html` (`cg` branch), `game/src/scenes/GameScene.js` (`keydown-P`).
