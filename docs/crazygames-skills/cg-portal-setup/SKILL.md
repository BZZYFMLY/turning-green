---
name: cg-portal-setup
description: Fill in the CrazyGames Developer Portal game settings (game options, data module, multiplayer, lobby size, mobile, covers and preview video). Use when creating or updating a game submission on the portal.
---

# Developer Portal settings, covers and video

## Sources
- [Requirements intro](../../crazy-games/requirements/01-intro.md), [Game covers and preview video](../../crazy-games/requirements/07-game-covers.md), [Quality](../../crazy-games/requirements/08-quality.md).
- Turnin' Green: [checklist §1–2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. Game options: online multiplayer ✔; supports CrazyGames muting through SDK ✔ (if `cg-audio-mute` is done);
   supports mobile only after a real mobile test (else desktop only).
2. "Does your game save progress?" → Data Module (see `cg-data-module-saves`).
3. Multiplayer: lobby size (Turnin' Green 2–8).
4. Covers: 1920×1080, 800×1200, 800×800, consistent, title only, no borders/logos/"Play now".
5. Preview video: 15–20 s, ≤ 50 MB, 1080p landscape 16:9 and portrait 2:3, no sound, no black bars, no cursor, no promo text.
6. Upload the build contents (not the zip), note the build id.

## Reference implementation (Turnin' Green)
[checklist](../../../plans/crazygames-submission-checklist.md).
