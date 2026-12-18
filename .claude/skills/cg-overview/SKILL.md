---
name: cg-overview
description: Entry point for putting a web (HTML5) game on CrazyGames. Asks what kind of game it is and which launch phase it targets, then lists which cg-* skills to apply and in which order. Use first whenever a CrazyGames integration, submission or QA task starts and it is unclear which cg-* skill applies.
---

# CrazyGames integration: where to start

The cg-* skills each cover one operation. This one picks them. Shared documentation parts live in the `references/`
folder of one owner skill and the others link there, so keep the skill folders together.

## 1. Answer these about the game
1. **Launch phase:** Basic Launch (first release: SDK optional, no ads, no monetization) or Full Launch (selected by
   CrazyGames after Basic: the full integration is required)? See
   [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md).
2. **Multiplayer?** Online play with other people (rooms, lobbies)?
3. **Accounts?** Player names, profiles, friends or server-side data?
4. **Progress?** Saves, unlocks, settings worth keeping across devices?
5. **Chat or user generated content?** (text chat, names, drawings)
6. **Monetization wanted** (Full Launch only): video ads, banners, a leaderboard (invite only)?
7. **Devices:** desktop only, or mobile too?
8. **Delivery:** HTML5 package uploaded to CrazyGames (normal), or an iframe game served from your own server?

## 2. Skills to apply, in this order

| Step | Always | If… |
|---|---|---|
| Build | `cg-build-target`, `cg-sdk-init` | — |
| Core SDK | `cg-gameplay-events`, `cg-locale-and-device`, `cg-audio-mute` (Full) | progress → `cg-data-module-saves` |
| Page | `cg-page-fixes`, `cg-small-iframe-layout` | sitelock or own server → `cg-sitelock` |
| Accounts | — | names/profiles/server data → `cg-account-login`, `cg-avatar`, `cg-privacy-notice` |
| Multiplayer | — | `cg-multiplayer-rooms`, `cg-instant-multiplayer`, `cg-play-again-together`, `cg-room-capacity`; friends → `cg-friends`; chat → `cg-chat-moderation` |
| Release (Basic) | `cg-ci-and-secrets`, `cg-portal-setup`, `cg-qa-and-submission` | — |
| Full Launch | `cg-land-in-gameplay`, `cg-audio-mute` | ads → `cg-video-ads`, `cg-banner-ads`; leaderboard → `cg-leaderboard`; polish → `cg-sdk-extras` |

Basic Launch needs, at minimum: the size limits and relative paths (`cg-build-target`), a correct first
`gameplayStart` if the SDK is used (`cg-gameplay-events`), no external login or ads, readable layout
(`cg-small-iframe-layout`), English, PEGI 12, and a privacy notice if personal data is stored. Multiplayer Full
features are optional in Basic but make the multiplayer QA rows green.

## 3. Ground rules for every step
- Everything CrazyGames-specific sits behind one build flag and one platform module
  ([crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js)); the web build stays unchanged.
- The game must never stop because the SDK is missing, slow or throws.
- Test locally first (`localhost` uses a simulated SDK with `?param=` switches), then in the Developer Portal Preview
  with the QA tool, which is the only realistic environment.
- Submitting or saving the QA form is the owner's decision: prepare it, do not send it on your own.

## Skill index
| Skill | Covers |
|---|---|
| `cg-build-target` | a separate CrazyGames build, size limits, zip |
| `cg-sdk-init` | loading and initializing the SDK, the platform module |
| `cg-gameplay-events` | gameplayStart / gameplayStop, loading events |
| `cg-locale-and-device` | language and device type from systemInfo |
| `cg-audio-mute` | the muteAudio setting, muting during ads |
| `cg-data-module-saves` | saves in the Data module |
| `cg-account-login` | CrazyGames account, guests, server token check, account linking |
| `cg-avatar` | profile pictures |
| `cg-privacy-notice` | privacy policy / terms notice |
| `cg-multiplayer-rooms` | room data, invite links, join listener |
| `cg-instant-multiplayer` | the isInstantMultiplayer flow |
| `cg-play-again-together` | keeping the group together after a round |
| `cg-friends` | CrazyGames friends as the friend list |
| `cg-chat-moderation` | disableChat, profanity filter |
| `cg-room-capacity` | backend capacity, room limits, allowed origins |
| `cg-page-fixes` | context menu, selection, scrolling keys, restricted keys |
| `cg-small-iframe-layout` | readable UI in the iframe sizes |
| `cg-sitelock` | running only on CrazyGames domains, iframe CSP |
| `cg-land-in-gameplay` | new players straight into gameplay (Full) |
| `cg-video-ads` | midgame and rewarded ads |
| `cg-banner-ads` | in-game banners |
| `cg-leaderboard` | encrypted score submission |
| `cg-sdk-extras` | happytime, game context, offline mode, completion |
| `cg-ci-and-secrets` | building the package in CI |
| `cg-portal-setup` | Developer Portal settings, covers, preview video |
| `cg-qa-and-submission` | Preview, QA tool, QA form |

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/intro/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
