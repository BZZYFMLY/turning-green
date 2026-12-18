---
name: cg-small-iframe-layout
description: Make the game readable and playable in the CrazyGames iframe sizes (down to 821×462, QA frame 821×418). Use when the QA tool or Preview shows a too-small window or unreadable UI.
---

# Layout for the CrazyGames iframe

## References
- [gameplay-requirements.md](../references/gameplay-requirements.md): the iframe sizes, readability at DPR 1.
- Code: [page-fixes.html](../references/code/page-fixes.html) (the minimum window gate).

## Steps
1. One central UI scale with breakpoints; compact layouts for short heights. Test with `devicePixelRatio` 1.
2. Minimum window 800×400 (the QA frame is 821×418); below it a notice and a paused game, with no fullscreen offer
   (see `cg-page-fixes`).
3. Check every screen at 821×462, 907×510, 1077×606, 1216×684, the fullscreen sizes (1280×720 … 1920×1080) and 821×418.
