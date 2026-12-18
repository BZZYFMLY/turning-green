---
name: cg-qa-and-submission
description: Run the CrazyGames Preview / QA tool, fill in the QA results form and submit. Use before a Basic or Full Launch submission, or when QA tool rows are not green.
---

# Preview, QA form and submission

## References
- [launch-and-qa.md](references/launch-and-qa.md): Basic vs Full requirements, the Preview tool.
- [technical-requirements.md](../cg-build-target/references/technical-requirements.md), [gameplay-requirements.md](references/gameplay-requirements.md),
  [account-requirements.md](../cg-account-login/references/account-requirements.md), [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md):
  what the answers are checked against.

## Before you submit
Loads and reaches gameplay in ≤ 20 s in desktop Chrome; desktop-only is marked on the portal if so; English by
default; a clear first minute; someone else has played it through; you own every asset; no external ads or links.

## Steps
1. Upload the build and open the Preview with the QA tool (`qaTool=true`).
2. Do the actions that turn the automatic rows green **in one run**, in order (the form sees only the last run):
   1. dismiss the notification prompt if it appears;
   2. create a private room (→ "Game updates multiplayer room");
   3. copy the invite link in the lobby (→ "InviteLink functionality used"), then leave;
   4. start a single player game and stay on the game screen without a menu (→ "First gameplay start");
   5. press **Continue** (it opens the QA results form on the Developer Portal).
3. A row "No" / "Not detected" → **Restart preview** and repeat the whole run.
4. Answer the manual rows truthfully:
   - Basic: initial download < 50 MB (automatic), first gameplay start implemented correctly, complies with the
     gameplay requirements, runs on all CrazyGames domains (no sitelock blocking them), browser checks, no external
     ads, no external login options, in-game mention of terms / privacy policy.
   - Multiplayer: room join listener, invite link, deprecated invite button (not used is fine: answer "Yes" to
     "used correctly"), instant multiplayer for the party leader, friend invitation flows, friends kept together at
     the end of a round, chat with filter/moderation, `disableChat` supported.
5. QA settings for the manual checks: switch on "Instant Multiplayer" or "Disable Chat setting" and Relaunch; "Invite
   parameters simulation" `{"room":"CODE"}` + "Call join listener".
6. Rows that stay grey in Basic Launch are fine: ads (midgame, rewarded, banner), features you do not use (account link
   prompt, Xsolla, leaderboard, game completion, Data module clear/remove), and events that only fire on their trigger
   (happytime, auth prompt, set item).
7. Tick the confirmation and Continue **only with the owner's approval**.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/intro/, https://docs.crazygames.com/requirements/gameplay/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
