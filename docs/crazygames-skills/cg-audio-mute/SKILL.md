---
name: cg-audio-mute
description: Follow CrazyGames' muteAudio setting and mute during ads. Use when the portal option 'supports CrazyGames muting audio through SDK' is ticked, or audio plays over an ad.
---

# Muting through the SDK

## Sources
- [Game module, settings](../../crazy-games/sdk/04-game.md), [Ad requirements](../../crazy-games/requirements/04-ads.md) (mute during video ads).
- Turnin' Green: [plan §4](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. `apply = () => game.sound.mute = SDK.game.settings.muteAudio || adPlaying`; call it at start and from
   `SDK.game.addSettingsChangeListener(apply)`.
2. The CG setting takes precedence: the in-game volume switch cannot unmute while CG mutes.
3. Ads set `adPlaying` in `adStarted` and clear it when the ad ends (see `cg-video-ads`), then call `apply`.
4. Tick "The game supports CrazyGames muting audio through SDK" on the portal.

## Verify
Local SDK: `?muteAudio=true` mutes the game.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `followMuteSetting`.
