---
name: cg-audio-mute
description: Follow CrazyGames' muteAudio setting and mute during ads. Use when the portal option 'supports CrazyGames muting audio through SDK' is ticked, or audio plays over an ad.
---

# Muting through the SDK

## References
- [game-settings.md](../references/game-settings.md): `muteAudio`, the settings listener, `?muteAudio=true`.
- Code: [crazygames-platform.js](../references/code/crazygames-platform.js) (`followMuteSetting`, the ad functions).

## Steps
1. `apply = () => game.sound.mute = SDK.game.settings.muteAudio || adPlaying`; call it at start and from
   `SDK.game.addSettingsChangeListener(apply)`.
2. The CrazyGames setting takes precedence: the in-game volume switch cannot unmute while CrazyGames mutes.
3. Ads mute only when the ad really starts (`adStarted`, not when it is requested), and restore on finish or error
   (see `cg-video-ads`), then call `apply` again.
4. Tick "The game supports CrazyGames muting audio through SDK" on the portal.

## Verify
Local SDK: `?muteAudio=true` mutes the game, and the in-game sound switch does not bring it back.
