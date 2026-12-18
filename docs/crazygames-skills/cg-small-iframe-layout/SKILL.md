---
name: cg-small-iframe-layout
description: Make the game readable and playable in the CrazyGames iframe sizes (down to 821×462, QA frame 821×418) at device pixel ratio 1. Use when the QA tool or Preview shows a too-small window, cut-off panels or unreadable UI.
---

# Layout for the CrazyGames iframe

## References
- [gameplay-requirements.md](../cg-qa-and-submission/references/gameplay-requirements.md): the iframe sizes, readability at DPR 1.
- Code: [page-fixes.html](../cg-page-fixes/references/page-fixes.html) (the minimum window gate).

## Sizes to support
| Where | CSS pixels |
|---|---|
| Desktop, not fullscreen (most players) | **821×462**, 907×510, 1077×606, 1216×684 |
| Preview / QA tool frame | 821×418 |
| Desktop fullscreen | 1280×720, 1366×768, 1536×864, 1920×1080 |
| Mobile / tablet (if supported) | 800×450, 1080×607 |

The non-fullscreen sizes are what most players see first: design for 821×462, not for 1920×1080.

## Steps
1. **One UI scale.** Compute it from the canvas size in CSS pixels, with breakpoints, and use it for every font,
   panel and button:
   ```js
   const s = Math.min(innerWidth / 1280, innerHeight / 720);
   const ui = s < 0.7 ? 'compact' : s < 1 ? 'small' : 'normal';   // layout variant
   const scale = Math.max(0.65, Math.min(1.25, s));                  // multiply sizes by this
   ```
2. **Compact layouts for short heights** (≤ 480 px): fewer rows, side panels instead of stacked ones, scrollable
   lists instead of growing panels, icons with tooltips instead of long labels.
3. **Readable at DPR 1:** body text ≥ 12 CSS px at the smallest size, buttons ≥ 28 px high; avoid thin fonts and
   low-contrast text; render the canvas at `devicePixelRatio` for sharpness, but lay out in CSS pixels.
4. **Minimum window** 800×400 (fits the 821×418 QA frame): below it a notice covers the game and the game pauses, with
   no fullscreen offer in the CrazyGames build (see `cg-page-fixes`).
5. React to resizes at any time (the player enters or leaves fullscreen mid-game): re-layout, never reload.
6. Modal dialogs must fit: cap their height to the window and scroll inside.

## Verify
- Browser dev tools, responsive mode with DPR 1: every screen (menu, lobby, game, pause, results, dialogs) at 821×418,
  821×462, 907×510, 1077×606, 1216×684 and 1920×1080. Nothing cut off, nothing overlapping, all text readable.
- Resize from 1920×1080 to 821×462 while playing: the game re-lays out without a reload.
- QA form "Complies to Gameplay requirements": Yes.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/gameplay/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
