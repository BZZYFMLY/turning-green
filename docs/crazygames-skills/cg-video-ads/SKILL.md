---
name: cg-video-ads
description: Integrate CrazyGames midgame and rewarded video ads by the rules (natural breaks, pause and mute, reward only on adFinished, off in Basic Launch). Use when adding ads or a "watch an ad for a reward" button.
---

# Midgame and rewarded ads

## References
- [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md): ads are off in Basic Launch.
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`midgameAd`, `rewardedAd`,
  `rewardedAvailable`), [game-screen-usage.js](../cg-gameplay-events/references/game-screen-usage.js) (`gameOver`).

## The ad API

```js
window.CrazyGames.SDK.ad.requestAd("midgame" | "rewarded", {
  adStarted:  () => { /* pause the game, mute */ },
  adFinished: () => { /* resume, unmute; rewarded: give the reward */ },
  adError:    (error) => { /* resume, unmute; no reward */ },   // { code, message }
});
const adblock = await window.CrazyGames.SDK.ad.hasAdblock();
```

| `adError` code | Meaning |
|---|---|
| `adsDisabled` | No ads this session (Basic Launch, kids site, offline mode with midgame). |
| `unfilled` | No ad available. |
| `adblock` | An adblocker blocks ads. |
| `adCooldown` | Requested too soon (midgame at most every 3 minutes, counting rewarded and preroll). |
| `other` | Anything else. |

Without an `adError` callback the SDK calls `adFinished` instead: **always pass `adError` for rewarded ads**, or a
failed ad gives the reward.

## Rules
- Only SDK ads. In Basic Launch ads are disabled; the game must run smoothly anyway (no freeze, no dead buttons).
- **Midgame:** at natural breaks only (game over, level or match end, map change), never during play and never on a
  navigation button (menu, settings, shop). Request at any such moment; CrazyGames decides the frequency (`adCooldown`).
- **During an ad:** game paused, input blocked until `adFinished`/`adError` (a request takes time: show a spinner),
  audio muted only once `adStarted` fires. Any `adError` → continue normally.
- **Rewarded:** optional, a special opportunity, not an expectation:
  - clearly labelled as an ad (e.g. a video icon); the "no thanks" choice is as visible as the ad button (same size,
    font, colour), never hidden or delayed;
  - not on an active gameplay screen; in a consistent place; not too often (show a timer or hide the button);
  - no chained ads for one reward; levels must not need a rewarded ad; offer an alternative (e.g. buy with coins);
  - between two levels either a midgame ad or a "watch to continue" offer, not both;
  - reward only on `adFinished`, and show clearly that it was given; on `adError` no reward ("try again later").
- **Adblock:** the game stays playable with an adblocker, without penalties. Extra features may be locked with a
  non-popup notice explaining why; never leave rewarded buttons clickable without effect (`adsDisabled` / `adblock`
  → hide them for the session).

## Steps
1. Wrap `requestAd` in a Promise with a timeout (e.g. 60 s), so the game never hangs.
2. Mute in `adStarted`, restore on finish/error (respect `muteAudio`, see `cg-audio-mute`).
3. Keep rewarded buttons behind a build flag (`VITE_CG_REWARDED=1`) until Full Launch: a button with no effect in
   Basic gets the game rejected.

## Verify
Locally the SDK shows an overlay instead of an ad; the QA tool lists Midgame / Rewarded requests (they stay grey in Basic).

## Adapt
The example mutes through the platform module (`setAudioMuter`, see `cg-audio-mute`); blocking input during the ad is
your UI: an overlay or disabled buttons until the Promise resolves.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/video-ads/, https://docs.crazygames.com/requirements/ads/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
