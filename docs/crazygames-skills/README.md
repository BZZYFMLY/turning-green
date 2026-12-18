# CrazyGames integration skills

The operations of integrating a web game with CrazyGames, one operation per skill (`<slug>/SKILL.md` with `name`
and `description` frontmatter). The folder is self-contained: copy it to another repository as it is.

- [`references/`](./references/): the parts of the CrazyGames requirements and SDK documentation that several skills
  need, condensed. A part that only one skill needs is written into that skill.
- [`references/code/`](./references/code/): code examples the skills link to (a platform module around the SDK, build
  config, server token check, client sign-in, page fixes, profanity filter, CI job…).

When a CrazyGames integration step changes, update its skill here too.

## References

| File | Contents |
|---|---|
| [`sdk-basics.md`](./references/sdk-basics.md) | SDK modules, loading, `init`, environments |
| [`game-events.md`](./references/game-events.md) | `gameplayStart` / `gameplayStop`, `loadingStart` / `loadingStop`, the initial download |
| [`game-settings.md`](./references/game-settings.md) | `muteAudio`, `disableChat`, the settings listener |
| [`multiplayer-sdk.md`](./references/multiplayer-sdk.md) | room data, invite link and parameters, join listener, instant multiplayer |
| [`multiplayer-requirements.md`](./references/multiplayer-requirements.md) | the "Online with Friends" requirements and guidelines, chat |
| [`user-module.md`](./references/user-module.md) | `getUser`, user token and its server check, auth prompt and listener, local testing |
| [`account-requirements.md`](./references/account-requirements.md) | account scenarios, the in-game account flow, progress save, user consent |
| [`technical-requirements.md`](./references/technical-requirements.md) | size limits, devices and browsers, SDK integration levels, sitelock |
| [`gameplay-requirements.md`](./references/gameplay-requirements.md) | iframe sizes, language, no fullscreen button, no cross-promotion, PEGI 12 |
| [`launch-and-qa.md`](./references/launch-and-qa.md) | Basic and Full Launch, the Preview / QA tool |

## Skills

### Build and SDK basics

| # | Skill | What it covers |
|---|---|---|
| 1 | [`cg-build-target`](./cg-build-target/SKILL.md) | Set up a separate CrazyGames build of a web game from the same code (build mode, build-time flags, relative paths, size limits, zip of the contents). |
| 2 | [`cg-sdk-init`](./cg-sdk-init/SKILL.md) | Load and initialize the CrazyGames HTML5 SDK v3 safely (script injection, init timeout, disabled environment, loading events). |
| 3 | [`cg-gameplay-events`](./cg-gameplay-events/SKILL.md) | Send CrazyGames gameplayStart / gameplayStop at the right moments. |
| 4 | [`cg-locale-and-device`](./cg-locale-and-device/SKILL.md) | Pick the language from CrazyGames systemInfo.locale and decide mobile/desktop from systemInfo.device.type. |
| 5 | [`cg-audio-mute`](./cg-audio-mute/SKILL.md) | Follow CrazyGames' muteAudio setting and mute during ads. |
| 6 | [`cg-data-module-saves`](./cg-data-module-saves/SKILL.md) | Store saves and settings in the CrazyGames Data module (account-bound progress). |

### Accounts and identity

| # | Skill | What it covers |
|---|---|---|
| 7 | [`cg-account-login`](./cg-account-login/SKILL.md) | Sign players in with their CrazyGames account (server-verified user token) and let guests play, with no external login. |
| 8 | [`cg-avatar`](./cg-avatar/SKILL.md) | Show the CrazyGames profile picture as the player's avatar, safely. |
| 9 | [`cg-privacy-notice`](./cg-privacy-notice/SKILL.md) | Add the privacy policy / terms mention CrazyGames asks for when personal data (names, avatars, chat) is stored. |

### Multiplayer

| # | Skill | What it covers |
|---|---|---|
| 10 | [`cg-multiplayer-rooms`](./cg-multiplayer-rooms/SKILL.md) | Report rooms to CrazyGames (updateRoom / leftRoom), copy invite links, handle invite parameters and the join listener. |
| 11 | [`cg-instant-multiplayer`](./cg-instant-multiplayer/SKILL.md) | Support the CrazyGames isInstantMultiplayer flag (party leader lands in a joinable private room at once). |
| 12 | [`cg-play-again-together`](./cg-play-again-together/SKILL.md) | Keep the group together after a match (PLAY AGAIN TOGETHER: next lobby for everyone on the scoreboard). |
| 13 | [`cg-friends`](./cg-friends/SKILL.md) | Use the player's CrazyGames friends in the game (SDK listFriends) instead of an own friend system: their online state and invites without friend requests. |
| 14 | [`cg-chat-moderation`](./cg-chat-moderation/SKILL.md) | Honour CrazyGames' disableChat setting and filter profanity in chat and names (CrazyGames word list, whole words). |
| 15 | [`cg-room-capacity`](./cg-room-capacity/SKILL.md) | Size the multiplayer backend for CrazyGames traffic (room limit, server choice, lobby size). |

### Monetization and extras

| # | Skill | What it covers |
|---|---|---|
| 16 | [`cg-video-ads`](./cg-video-ads/SKILL.md) | Integrate CrazyGames midgame and rewarded video ads by the rules (natural breaks, pause and mute, reward only on adFinished, off in Basic Launch). |
| 17 | [`cg-leaderboard`](./cg-leaderboard/SKILL.md) | Submit encrypted scores to a CrazyGames leaderboard. |
| 18 | [`cg-sdk-extras`](./cg-sdk-extras/SKILL.md) | Small CrazyGames SDK features: happytime, setGameContext / clearGameContext for feedback reports, isOfflineMode. |

### Page, layout and input

| # | Skill | What it covers |
|---|---|---|
| 19 | [`cg-page-fixes`](./cg-page-fixes/SKILL.md) | Apply CrazyGames' common HTML5 fixes: no own fullscreen button, no context menu, no text selection, no page scrolling by Space/arrows, pause on a key other than Esc. |
| 20 | [`cg-small-iframe-layout`](./cg-small-iframe-layout/SKILL.md) | Make the game readable and playable in the CrazyGames iframe sizes (down to 821×462, QA frame 821×418). |

### Release

| # | Skill | What it covers |
|---|---|---|
| 21 | [`cg-ci-and-secrets`](./cg-ci-and-secrets/SKILL.md) | Build the CrazyGames package in CI and manage its GitHub environment variables and secrets with gh. |
| 22 | [`cg-portal-setup`](./cg-portal-setup/SKILL.md) | Fill in the CrazyGames Developer Portal game settings (game options, data module, multiplayer, lobby size, mobile, covers and preview video). |
| 23 | [`cg-qa-and-submission`](./cg-qa-and-submission/SKILL.md) | Run the CrazyGames Preview / QA tool, fill in the QA results form and submit. Use before a Basic or Full Launch submission, or when QA tool rows are not green. |

## Suggested order

1. Build and SDK basics → 2. Accounts → 3. Page and layout → 4. Multiplayer → 5. Release (Basic Launch) →
6. Monetization and extras (Full Launch).
