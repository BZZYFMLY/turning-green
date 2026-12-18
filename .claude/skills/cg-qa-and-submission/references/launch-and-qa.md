# Basic and Full Launch, the QA tool

> Source: https://docs.crazygames.com/requirements/intro/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames requirements introduction.

## Two launch steps

- **Basic Launch:** the game goes live without CrazyGames customization. The SDK is optional and **monetization is
  off** (no ads, no revenue). CrazyGames measures how the game performs.
- **Full Launch:** for games selected after Basic: all integration requirements apply, SDK included.

| Area | Basic | Full |
|---|---|---|
| Technical | initial download ≤ 50 MB, total ≤ 250 MB (≤ 50 MB without the SDK), ≤ 1500 files | SDK and `gameplayStart`, the `muteAudio` setting |
| Gameplay | basic visual QA, PEGI 12 | full visual QA, land directly in gameplay |
| Ads | CrazyGames monetization disabled, no external ads | ads only through the SDK, by the rules; works with an adblocker |
| Accounts (if any) | no external login | progress linked to the CrazyGames account, CrazyGames username and avatar, automatic login |
| Multiplayer (if any) | Full features optional | room info, invite link (if any), instant multiplayer, keep rooms across rounds, `disableChat` |
| In-game purchases | not available | invite only: CrazyGames' Xsolla account and `userId` |

A Full implementation includes everything of Basic. The submission also needs a description, the controls and the
game covers and preview video.

If the game collects personal data beyond the SDK's events, it needs a privacy policy / terms notice.

## Preview and QA tool

On the Developer Portal a game build can be previewed: it runs as on CrazyGames, checks the requirements and shows
which SDK features were detected (the QA tool, `qaTool=true`). It is the only place where tokens, the Data module and
the real environment behave as in production.
