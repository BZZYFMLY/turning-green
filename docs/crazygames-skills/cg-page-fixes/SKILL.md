---
name: cg-page-fixes
description: Apply CrazyGames' common HTML5 fixes: no own fullscreen button, no context menu, no text selection, no page scrolling by Space/arrows/wheel, pause on a key other than Esc. Use when preparing a page for the CrazyGames iframe.
---

# Common fixes for the CrazyGames iframe

## References
- [gameplay-requirements.md](../references/gameplay-requirements.md): no own fullscreen button, intuitive controls.
- [technical-requirements.md](../references/technical-requirements.md): `user-select: none` on mobile.
- Code: [page-fixes.html](../references/code/page-fixes.html), [vite.config.js](../references/code/vite.config.js)
  (the `window.__CG_BUILD` page flag).

## Steps
1. No own fullscreen button or "press F11" hint in the CrazyGames build (CrazyGames has its own); a small-window
   notice only asks for a larger window.
2. `contextmenu` → `preventDefault()`; `body { user-select: none }` with the vendor prefixes (text fields keep selection).
3. `keydown` Space and arrows → `preventDefault()` unless the target is an input/textarea, so the portal page does not
   scroll; `wheel` → `preventDefault()` (`passive: false`) if the game does not need native scrolling.
4. Restricted keys: **Esc** leaves fullscreen on the web, so give the pause menu a second key (e.g. `P`) and mention it
   in the help; `Ctrl/Cmd + W` closes the tab. Prefer layout-independent bindings (`KeyboardEvent.code`), since AZERTY
   players have ZQSD where QWERTY has WASD.
5. Webviews (e.g. the Samsung app) need pausing on `visibilitychange` (`document.visibilityState === 'hidden'`).
