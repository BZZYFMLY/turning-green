---
name: cg-small-iframe-layout
description: Make the game readable and playable in the CrazyGames iframe sizes (down to 821×462, QA frame 821×418). Use when the QA tool or Preview shows a too-small window or unreadable UI.
---

# Layout for the CG iframe

## Sources
- [Gameplay requirements](../../crazy-games/requirements/03-gameplay.md) (iframe sizes 821×462, 907×510, 1077×606, 1216×684).
- Turnin' Green: [plan §5](../../../plans/done/crazygames-multiplayer-plan.md), `plans/done/responsive-ui-plan.md`, [checklist §4](../../../plans/crazygames-submission-checklist.md).

## Steps
1. One central UI scale with breakpoints; compact layouts for short heights.
2. Minimum window 800×400 (the QA frame is 821×418); below it a notice, no fullscreen offer (see `cg-page-fixes`).
3. Check every screen at the four iframe sizes and at 821×418.

## Reference implementation (Turnin' Green)
`game/src/ui/uiScale.js`, `game/index.html` (size gate).
