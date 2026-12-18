---
name: cg-privacy-notice
description: Add the privacy policy / terms mention CrazyGames asks for when personal data (names, avatars, chat) is stored. Use when the QA form asks about "In-game mention of Terms & Conditions and/or Privacy Policy".
---

# Privacy notice

## References
- [account-requirements.md](../references/account-requirements.md) and
  [technical-requirements.md](../references/technical-requirements.md): "User consent".
- Code: [privacy.html](../references/code/privacy.html) (a page template).

## Steps
1. Ship a `privacy.html` in the package (relative link), opened in a new tab.
2. A non-blocking line on the main menu ("Privacy Policy"); no blocking consent wall.
3. List what is stored (CrazyGames username, avatar, chat, saves) and how to delete it (account deletion in the game).
4. It is the allowed exception to the "no external links" rule; keep it small, not a main call to action.
