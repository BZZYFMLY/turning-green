---
name: cg-qa-and-submission
description: Run the CrazyGames Preview / QA tool, fill in the QA results form and submit. Use before a Basic or Full Launch submission, or when QA tool rows are not green.
---

# Preview, QA form and submission

## Sources
- [Requirements intro, QA tool](../../crazy-games/requirements/01-intro.md), all requirement pages.
- Turnin' Green: [checklist §1, §3–7](../../../plans/crazygames-submission-checklist.md) (exact form answers in §7.2, what stays grey in Basic in §7.3).

## Steps
1. "Before you submit": loads and plays in ≤ 20 s in desktop Chrome; desktop-only marked; English default; clear
   first minute; someone else played it through; all assets owned.
2. Preview with the QA tool (`qaTool=true`): one run, in order — dismiss the notification prompt, create a private
   room (updateRoom), COPY LINK (inviteLink), leave, start single player on the game screen (first gameplayStart),
   then **Continue**.
3. The form only sees events of the last Preview run: a "Not detected" row → Restart preview and repeat.
4. Answer the manual rows (see the checklist table); deprecated invite button: not used is fine.
5. QA settings for manual checks: Instant Multiplayer, Disable Chat, Invite parameters simulation `{"room":"CODE"}`.
6. Tick the confirmation and Continue **only with the owner's approval**.

## Reference implementation (Turnin' Green)
[checklist §7](../../../plans/crazygames-submission-checklist.md).
