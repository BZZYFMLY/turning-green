---
name: cg-audio-mute
description: Follow CrazyGames' muteAudio setting, keep the in-game sound switch subordinate to it, mute during ads, and recover audio after mobile interruptions. Use when the portal option 'supports CrazyGames muting audio through SDK' is ticked, audio plays over an ad, or sound stays off after returning to the tab.
---

# Muting through the SDK

## References
- [game-settings.md](references/game-settings.md): `muteAudio`, the settings listener, `?muteAudio=true`.
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`setAudioMuter`,
  `setPlayerSound`, `platformMuted`, the ad functions).

## How the state is decided
The game is muted if **any** of these is true: CrazyGames' `muteAudio`, a video ad is playing, the player switched
sound off in the game. Only the platform module computes this and calls the game's single master-mute function, so
no other code path can unmute.

## Steps
1. At boot, after the SDK loaded: `setAudioMuter(muted => …)` with your engine's master mute. It applies the
   current state and registers `addSettingsChangeListener`, because the setting can change while the game runs.
2. Route the in-game sound switch through `setPlayerSound(on)`. While `platformMuted()` is true, show the switch as
   off and disabled (with a hint such as "Muted by CrazyGames"), so the player understands why it does nothing.
3. Ads: mute only when the ad really starts (`adStarted`, not on request: an unfilled request must not blink the
   sound), and restore on `adFinished` / `adError` (see `cg-video-ads`).
4. Separate music and effects volumes are fine; the master mute sits above both.
5. Mobile Safari suspends the `AudioContext` when the app is backgrounded or a call comes in. Resume it in a user
   gesture, since a `visibilitychange` alone is not enough:
   ```js
   document.addEventListener('touchend', () => { if (audioContext.state === 'suspended') audioContext.resume(); });
   ```
6. Tick "The game supports CrazyGames muting audio through SDK" on the portal (Full Launch requirement).

## Adapt
- In case of Phaser: `setAudioMuter(m => { game.sound.mute = m; })`; its WebAudio context is `game.sound.context`.
- Howler: `Howler.mute(m)`, context `Howler.ctx`. Plain WebAudio: a master `GainNode`, `gain.value = m ? 0 : 1`.

## Verify
- Local SDK: `?muteAudio=true` mutes the game from the first frame, and the in-game switch does not bring it back.
- QA tool: toggle the mute setting while playing; the game follows at once.
- A requested but unfilled midgame ad does not interrupt the music.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/game/, https://docs.crazygames.com/requirements/ads/, https://docs.crazygames.com/requirements/technical/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
