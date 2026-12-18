---
name: cg-portal-setup
description: Fill in the CrazyGames Developer Portal game settings (game options, data module, multiplayer, lobby size, mobile, covers and preview video). Use when creating or updating a game submission on the portal.
---

# Developer Portal settings, covers and video

## References
- [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md): Basic and Full Launch, what the submission needs.

## Game settings
1. Game options: online multiplayer ✔ (if any); "supports CrazyGames muting audio through SDK" ✔ only if
   `cg-audio-mute` is done; "supports mobile" only after a real mobile test (else desktop only). Mobile orientation
   is set here too (CrazyGames asks players to rotate).
2. "Does your game save progress?" → **Yes, using the Data Module from the CrazyGames SDK** (see `cg-data-module-saves`).
3. Multiplayer: lobby size (e.g. 2–8) with the build upload.
4. Metadata: description and controls. Store links go into the portal's metadata fields, never into the game.
5. Upload the build contents (not the zip); note the build id.

## Covers (all three are required)
- Landscape 16:9 **1920×1080**, portrait 2:3 **800×1200**, square 1:1 **800×800**; consistent visuals across the three.
- Forbidden: borders; any text but the title ("New", "Play now"…); icons or store logos; visuals you have no rights
  to; blurry or pixelated images.
- Advice: not just a screenshot (the hover video shows gameplay); a main character or strong motif, the title in a
  fitting stylised font, simple and readable at small sizes. Update covers occasionally (e.g. with new content);
  after Full Launch new artwork can be A/B tested on the portal.

## Preview video
- **15–20 s** (longer is cut), **≤ 50 MB**, no sound, not sped up (CrazyGames speeds it up slightly).
- Two files: landscape 1080p 16:9 and portrait 1080p 2:3 (both mandatory).
- Avoid: black screens or logo transitions, black bars, the default mouse cursor, "Play now" or promotional text,
  app or social icons.
- Open with the static cover as the first frame; show the most exciting moments (full lobbies, varied maps, the best
  items or progression). Animated footage is fine if it represents the gameplay.

## Quality guidelines (recommended)
- Onboarding inside gameplay, skippable, visual rather than text; show the controls (keyboard overlay).
- Clear goals, consistent controls, quick feedback, consistent art style and audio levels.
- A unique name and look that is not easily confused with another game; the genre does not change after submission.
- If solo and multiplayer are both offered, solo is as prominent; if there is no solo play, say so clearly.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/intro/, https://docs.crazygames.com/requirements/game-covers/, https://docs.crazygames.com/requirements/quality/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
