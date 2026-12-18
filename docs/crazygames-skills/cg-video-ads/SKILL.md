---
name: cg-video-ads
description: Integrate CrazyGames midgame and rewarded video ads by the rules (natural breaks, pause and mute, reward only on adFinished, off in Basic Launch). Use when adding ads or a "watch an ad for a reward" button.
---

# Midgame and rewarded ads

## Sources
- [Ad requirements](../../crazy-games/requirements/04-ads.md), [Video ads SDK](../../crazy-games/sdk/02-video-ads.md).
- Turnin' Green: [plan §9](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7.3](../../../plans/crazygames-submission-checklist.md), [spec](../../../spec/crazygames.md) ("Hang és reklám").

## Rules
- Only SDK ads. In Basic Launch ads are disabled; the game must run smoothly anyway (no freeze, no dead buttons).
- Midgame: at natural breaks only (game over, match end), never during play; CG decides frequency (`adCooldown`).
- During an ad: game paused, input blocked, audio muted. `adError` (unfilled, cooldown, adblock) → continue normally.
- Rewarded: optional, clearly labelled as an ad, not on an active gameplay screen, not too often (timer),
  reward only on `adFinished`; `adsDisabled` / `adblock` → hide the buttons for the session.

## Steps
1. `SDK.ad.requestAd('midgame' | 'rewarded', { adStarted, adFinished, adError })` wrapped in a Promise with a timeout.
2. Mute in `adStarted`, restore on finish/error (respect `muteAudio`, see `cg-audio-mute`).
3. Keep rewarded buttons behind a build flag (`VITE_CG_REWARDED=1`) until Full Launch: a button with no effect in
   Basic gets the game rejected.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `midgameAd`, `rewardedAd`, `rewardedAvailable`; bonus button in `HudScene`,
second chance in `GameOverScene`.
