# Gameplay requirements

> Source: https://docs.crazygames.com/requirements/gameplay/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames gameplay requirements.

## Basic Launch

- **Readable** with `devicePixelRatio` 1 in the common iframe sizes (16:9):
  - desktop, not fullscreen: **821×462**, 907×510, 1077×606, 1216×684;
  - desktop, fullscreen: 1280×720, 1366×768, 1536×864, 1920×1080;
  - mobile 800×450, tablet 1080×607 (if mobile is supported).
- Physics consistent at any refresh rate (144 Hz, 165 Hz…).
- **English** is required. Other languages must be good translations, chosen from the SDK's `systemInfo.locale`, with
  English as the fallback.
- Intuitive controls on every supported device (see the restricted keys in `cg-page-fixes`).
- Loads fast, no errors or crashes. Original name, assets and content.
- **No own fullscreen button**: CrazyGames provides fullscreen, and an own button interferes with its features.
- **No cross-promotion** of other games or platforms. Allowed: privacy policy and terms; on the menu only and not as the
  main call to action: community links (not to a playable web version), store links to the game (desktop, main menu or
  end of a demo), links back to CrazyGames, games of the same series. App store links never.
- Suitable for **PEGI 12** (audience 13+).

## Full Launch

New players land in gameplay immediately, or after at most **one click**.
