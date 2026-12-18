---
name: cg-privacy-notice
description: Add the privacy policy / terms mention CrazyGames asks for when personal data (names, avatars, chat) is stored. Use when the QA form asks about "In-game mention of Terms & Conditions and/or Privacy Policy".
---

# Privacy notice

## Sources
- [Technical requirements, User consent](../../crazy-games/requirements/02-technical.md), [Account integration](../../crazy-games/requirements/05-account-integration.md).
- Turnin' Green: [plan §8](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7.2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. Ship a `privacy.html` in the package (relative link), opened in a new tab.
2. A non-blocking line on the main menu ("Privacy Policy"); no blocking consent wall.
3. List what is stored (CG username, avatar, chat, saves) and how to delete it (account deletion in game).

## Reference implementation (Turnin' Green)
`game/public/privacy.html`; the main menu footer.
