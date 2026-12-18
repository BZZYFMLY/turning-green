# Technical requirements

> Source: https://docs.crazygames.com/requirements/technical/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames technical requirements.

## Size and files (Basic Launch already)

- Total size ≤ **250 MB**, at most **1500 files**.
- Initial download ≤ **50 MB** (≤ 20 MB for the mobile homepage), measured until the first `gameplayStart`; without the
  SDK the total size counts. Externally loaded files: the time to gameplay must be ≤ 20 s.
- **Relative paths only** for the game's own files; absolute paths fail on CrazyGames.

## Devices and browsers

- Must work in Chrome and Edge (badly working games are disabled on Safari).
- Chromebooks are a large audience: the game is disabled on Chromium OS if it does not run smoothly with 4 GB RAM.
- Mouse and keyboard; touch as well if mobile is supported. Landscape on desktop (portrait games get side bars).
- **Device type:** use the SDK's system info (`desktop` / `tablet` / `mobile`), **not touch detection**
  (`ontouchstart`, `navigator.maxTouchPoints`): many laptops have touchscreens.
- Mobile: orientation is set on the portal (CrazyGames asks the player to rotate, no own lock needed); add
  `user-select: none` (with `-webkit-` / `-moz-` / `-ms-` prefixes) to `body` against magnifier and selection on long
  press; mind safe areas in the CrazyGames app; on iOS resume a suspended `AudioContext` in a touch or click handler.

## SDK integration

- Basic Launch with the SDK: the first `gameplayStart` (it measures the initial download); ads are disabled anyway.
- Full Launch: `gameplayStart` / `gameplayStop`, the `muteAudio` setting, the Data module (if there is progress), the User
  module (if there are accounts or names), optionally `loadingStart` / `loadingStop`.

## Sitelock

A sitelock must allow every `crazygames.com` origin and the origins of the CrazyGames iOS and Android apps.

## User consent

Personal data beyond the SDK's events → a Terms & Conditions and/or Privacy Policy notice for new players (a simple
notice rather than a blocking pop-up).
