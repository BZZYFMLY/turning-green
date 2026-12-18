---
name: cg-chat-moderation
description: Honour CrazyGames' disableChat setting and filter profanity in chat and names (CrazyGames word list, whole words). Use when a multiplayer game has chat or user-chosen names.
---

# Chat: disableChat and profanity filter

## Sources
- [Multiplayer requirements, Chat and UGC](../../crazy-games/requirements/06-multiplayer.md) (the linked word sheet; whole-word matching),
  [Game module, settings](../../crazy-games/sdk/04-game.md).
- Turnin' Green: [plan §6.5](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §7.2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. `SDK.game.settings.disableChat` (and its change listener): hide the chat completely, incoming messages too;
   system messages (votes, eliminations) stay.
2. Profanity filter for chat (star the words) and names (refuse): normalise (lower case, accents, leetspeak swaps,
   repeated letters), stems for the worst words, and the CG list as **whole words** ("ass" yes, "assassin" no).
3. Importing the CG sheet (40 000+ entries): export CSV, normalise, drop phrases and non-letter entries, drop the
   words that are common in your languages (frequency lists), keep back clearly vulgar common ones; ship the rest as
   a set. Run all of the game's own texts through the filter: no false positives.
4. Use the same filter in every build.

## Verify
Local SDK `?disableChat=true` hides the chat; tests for caught words and for ordinary words left alone.

## Reference implementation (Turnin' Green)
`game/src/net/profanity.js`, `game/src/net/badWords.js`; `game/src/platform/crazyGames.js` `chatDisabled`.
