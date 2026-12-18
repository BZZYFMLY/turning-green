# CrazyGames integration skills

Agent skills for putting an HTML5 web game on [CrazyGames](https://www.crazygames.com): the HTML5 SDK v3, the
platform requirements, the Developer Portal and the QA tool. One operation per skill (`<slug>/SKILL.md` with `name`
and `description` frontmatter), written for coding agents (Claude Code, GitHub Copilot, Codex and others) and readable
by people. Engine- and backend-neutral; where it helps, the text says "in case of Phaser …".

Start with [`cg-overview`](./cg-overview/SKILL.md): it asks what kind of game it is and lists the skills to apply.

## Layout

- `cg-*/SKILL.md`: the steps, rules, adaptation notes and checks of one operation. A documentation part that only this
  skill needs is written into it.
- `cg-*/references/`: the condensed CrazyGames documentation parts and the code examples the skill owns. Each shared
  file lives in exactly **one** skill; other skills link to it there (`../cg-sdk-init/references/…`), so keep the
  skill folders together. The central example is
  [`cg-sdk-init/references/crazygames-platform.js`](./cg-sdk-init/references/crazygames-platform.js), the platform
  module the other skills build on.
- Every reference and skill names its source on docs.crazygames.com and the date it reflects (2026-12-16).
- `tests/`: runnable tests of the code examples. `scripts/`: the consistency check and the installer.

## Use in a project

```sh
node scripts/install.mjs <your project>             # → .claude/skills/ and .github/skills/
node scripts/install.mjs <your project> --claude    # only Claude Code
```

The installer copies all `cg-*` folders (they link to each other) and replaces older `cg-*` copies there.

## Maintenance

```sh
npm run check   # frontmatter, links, one copy per shared file, sources, README and overview index
npm test        # the code examples: token check, profanity filter, zip, play again, platform module…
```

Both run in CI (`.github/workflows/check.yml`). When CrazyGames changes its documentation, update the reference that
owns the part, its "> Source:" date, and the skills whose steps change. Node.js ≥ 22.2.

## Skills

### Start here

| # | Skill | What it covers |
|---|---|---|
| 1 | [`cg-overview`](./cg-overview/SKILL.md) | Entry point for putting a web (HTML5) game on CrazyGames. Asks what kind of game it is and which launch phase it targets, then lists which cg-* skills to apply and in which order. |

### Build and SDK basics

| # | Skill | What it covers |
|---|---|---|
| 2 | [`cg-build-target`](./cg-build-target/SKILL.md) | Set up a separate CrazyGames build of a web game from the same code (build mode, build-time flags, relative paths, size limits, zip of the contents). |
| 3 | [`cg-sdk-init`](./cg-sdk-init/SKILL.md) | Load and initialize the CrazyGames HTML5 SDK v3 safely (script injection, init timeout, disabled environment, loading events) behind one platform module. |
| 4 | [`cg-gameplay-events`](./cg-gameplay-events/SKILL.md) | Send CrazyGames gameplayStart / gameplayStop at the right moments. |
| 5 | [`cg-locale-and-device`](./cg-locale-and-device/SKILL.md) | Pick the language from CrazyGames systemInfo.locale and decide mobile/desktop from systemInfo.device.type. |
| 6 | [`cg-audio-mute`](./cg-audio-mute/SKILL.md) | Follow CrazyGames' muteAudio setting, keep the in-game sound switch subordinate to it, mute during ads, and recover audio after mobile interruptions. |
| 7 | [`cg-data-module-saves`](./cg-data-module-saves/SKILL.md) | Store saves and settings in the CrazyGames Data module (account-bound progress). |

### Accounts and identity

| # | Skill | What it covers |
|---|---|---|
| 8 | [`cg-account-login`](./cg-account-login/SKILL.md) | Sign players in with their CrazyGames account (server-verified user token), let guests play, link existing in-game accounts, and remove external logins. |
| 9 | [`cg-avatar`](./cg-avatar/SKILL.md) | Show the CrazyGames profile picture as the player's avatar, safely and with a fallback. |
| 10 | [`cg-privacy-notice`](./cg-privacy-notice/SKILL.md) | Add the privacy policy / terms mention CrazyGames asks for when personal data (names, avatars, chat, server saves) is stored. |

### Multiplayer

| # | Skill | What it covers |
|---|---|---|
| 11 | [`cg-multiplayer-rooms`](./cg-multiplayer-rooms/SKILL.md) | Report rooms to CrazyGames (updateRoom / leftRoom), copy invite links, handle invite parameters and the join listener. |
| 12 | [`cg-instant-multiplayer`](./cg-instant-multiplayer/SKILL.md) | Support the CrazyGames isInstantMultiplayer flag (the party leader lands in a joinable private room at once). |
| 13 | [`cg-play-again-together`](./cg-play-again-together/SKILL.md) | Keep the group together after a match (PLAY AGAIN TOGETHER: the next lobby for everyone on the scoreboard). |
| 14 | [`cg-friends`](./cg-friends/SKILL.md) | Use the player's CrazyGames friends in the game (SDK listFriends) instead of an own friend system: their online state and invites without friend requests. |
| 15 | [`cg-chat-moderation`](./cg-chat-moderation/SKILL.md) | Honour CrazyGames' disableChat setting and filter profanity in chat and names (CrazyGames word list, whole words). |
| 16 | [`cg-room-capacity`](./cg-room-capacity/SKILL.md) | Size the multiplayer backend for CrazyGames traffic (room limit, server choice, per-address limits, lobby size, allowed origins). |

### Page, layout and protection

| # | Skill | What it covers |
|---|---|---|
| 17 | [`cg-page-fixes`](./cg-page-fixes/SKILL.md) | Apply CrazyGames' common HTML5 fixes: no own fullscreen button, no context menu, no text selection, no page scrolling by Space/arrows/wheel, pause on a key other than Esc. |
| 18 | [`cg-small-iframe-layout`](./cg-small-iframe-layout/SKILL.md) | Make the game readable and playable in the CrazyGames iframe sizes (down to 821×462, QA frame 821×418) at device pixel ratio 1. |
| 19 | [`cg-sitelock`](./cg-sitelock/SKILL.md) | Lock an HTML5 game to CrazyGames domains (sitelock) without breaking the website or the iOS and Android apps, protect an iframe game with a CSP header, and check the Origin on the backend. |

### Full Launch: gameplay and monetization

| # | Skill | What it covers |
|---|---|---|
| 20 | [`cg-land-in-gameplay`](./cg-land-in-gameplay/SKILL.md) | Make new players land directly in gameplay (or after at most one click), with onboarding inside play, as the CrazyGames Full Launch requires. |
| 21 | [`cg-video-ads`](./cg-video-ads/SKILL.md) | Integrate CrazyGames midgame and rewarded video ads by the rules (natural breaks, pause and mute, reward only on adFinished, off in Basic Launch). |
| 22 | [`cg-banner-ads`](./cg-banner-ads/SKILL.md) | Show CrazyGames in-game banners (fixed or responsive) on suitable screens by the rules, and clear them correctly. |
| 23 | [`cg-leaderboard`](./cg-leaderboard/SKILL.md) | Submit encrypted scores to a CrazyGames leaderboard. |
| 24 | [`cg-sdk-extras`](./cg-sdk-extras/SKILL.md) | Small CrazyGames SDK features: happytime, setGameContext / clearGameContext for feedback reports, isOfflineMode, reportGameCompletedPercentage. |

### Release

| # | Skill | What it covers |
|---|---|---|
| 25 | [`cg-ci-and-secrets`](./cg-ci-and-secrets/SKILL.md) | Build the CrazyGames package in CI and manage its GitHub environment variables and secrets with gh. |
| 26 | [`cg-portal-setup`](./cg-portal-setup/SKILL.md) | Fill in the CrazyGames Developer Portal game settings (game options, data module, multiplayer, lobby size, mobile, covers and preview video). |
| 27 | [`cg-qa-and-submission`](./cg-qa-and-submission/SKILL.md) | Run the CrazyGames Preview / QA tool, fill in the QA results form and submit. Use before a Basic or Full Launch submission, or when QA tool rows are not green. |

## Suggested order

1. Build and SDK basics → 2. Accounts → 3. Page and layout → 4. Multiplayer → 5. Release (Basic Launch) →
6. Full Launch: gameplay and monetization. `cg-overview` narrows this to the game at hand.
