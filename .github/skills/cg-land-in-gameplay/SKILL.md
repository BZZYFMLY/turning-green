---
name: cg-land-in-gameplay
description: Make new players land directly in gameplay (or after at most one click), with onboarding inside play, as the CrazyGames Full Launch requires. Use when preparing a Full Launch, or when a game opens on a menu, a name prompt, a long intro or a tutorial wall.
---

# Land new players in gameplay

## References
- [gameplay-requirements.md](../cg-qa-and-submission/references/gameplay-requirements.md): "Full Launch".
- [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md): Basic vs Full.
- Code: [first-run.js](references/first-run.js) (`firstScreen`), [game-screen-usage.js](../cg-gameplay-events/references/game-screen-usage.js).

## The rule
Full Launch: a **new** player is in gameplay right after loading, or after at most **one click**. Basic Launch does
not require it, but it improves the conversion CrazyGames measures in Basic. Returning players may see the menu.

## Steps
1. Decide the first screen after loading: an invite → that room; instant multiplayer → a new private room; a new
   player → a playable game with default settings; a returning player → the menu (or "continue").
2. Remove everything between loading and play for a new player: no name prompt (use the CrazyGames username or a
   generated guest name), no settings screen, no long intro, no "press to start" unless it is the one allowed click
   (e.g. needed to unlock audio).
3. Onboarding happens inside gameplay: short hints at the moment they matter, visual rather than text, skippable;
   explain only the core loop and the controls (a keyboard overlay or gesture hint).
4. Pick defaults a beginner can win with: an easy difficulty, a small map, a forgiving start.
5. The first `gameplayStart` fires when this first game is playable (see `cg-gameplay-events`); it also ends the
   initial download measurement, so the first game must not wait for optional assets.
6. Keep the menu reachable from the game (pause → main menu), and make sure single player is as visible as
   multiplayer if both exist.
7. "New" is stored in the Data module, so a player who signs in on another device is still recognised.

## Verify
- Clear the site data, open the Preview: gameplay within one click, with the hints.
- Reload: the menu (or continue) appears for the returning player.
- The QA tool's "First gameplay start" fires on the first screen of play, not in a menu.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/gameplay/, https://docs.crazygames.com/requirements/quality/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
