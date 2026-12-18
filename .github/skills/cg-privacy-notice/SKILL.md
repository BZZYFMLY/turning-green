---
name: cg-privacy-notice
description: Add the privacy policy / terms mention CrazyGames asks for when personal data (names, avatars, chat, server saves) is stored. Use when the QA form asks about "In-game mention of Terms & Conditions and/or Privacy Policy" or the game starts storing player data.
---

# Privacy notice

## References
- [account-requirements.md](../cg-account-login/references/account-requirements.md) and
  [technical-requirements.md](../cg-build-target/references/technical-requirements.md): "User consent".
- Code: [privacy.html](references/privacy.html) (a page template).

## When it is needed
Whenever the game stores personal data beyond the SDK's own events: CrazyGames usernames and pictures on your
server, guest ids, chat messages, server-side saves, analytics with player ids. A purely local single player game
without a backend does not need it.

## Steps
1. Write the policy: what is stored, why (only to run the game), where (backend provider, region), how long, who
   sees it (other players see names and avatars), and how to delete it. Use the template; keep it short and true.
2. Ship it as `privacy.html` in the package (relative link) and open it in a new tab (`target="_blank"`), so the game
   keeps running.
3. Mention it in the game without blocking: a small "Privacy Policy" link on the main menu (and in the settings).
   No consent wall or pop-up before play; CrazyGames recommends a simple notice.
4. Offer deletion in the game (e.g. Account → Delete account) that removes the profile, friends lists and server
   saves; say so in the policy.
5. It is the allowed exception to "no external links": keep it small, not a main call to action. Terms & Conditions
   work the same way if you have them.
6. Update the "Last updated" date whenever what you store changes.

## Verify
- The link works from the uploaded package (relative path) and opens in a new tab.
- QA form "In-game mention of Terms & Conditions and/or Privacy Policy": Yes.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/technical/, https://docs.crazygames.com/requirements/account-integration/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
