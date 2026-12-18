---
name: cg-chat-moderation
description: Honour CrazyGames' disableChat setting and filter profanity in chat and names (CrazyGames word list, whole words). Use when a CrazyGames game has chat, player names or other user generated text.
---

# Chat: disableChat and profanity filter

## References
- [multiplayer-requirements.md](../references/multiplayer-requirements.md): "Chat and user generated content".
- [game-settings.md](../references/game-settings.md): `disableChat`, the settings listener, `?disableChat=true`.
- Code: [profanity-filter.js](../references/code/profanity-filter.js), [import-word-list.mjs](../references/code/import-word-list.mjs),
  [crazygames-platform.js](../references/code/crazygames-platform.js) (`chatDisabled`).

## Steps
1. `SDK.game.settings.disableChat` (and its change listener): hide the chat completely, incoming messages too;
   system messages (votes, eliminations) stay.
2. Profanity filter for chat (star the words) and names (refuse): normalise (lower case, accents, leetspeak swaps,
   repeated letters), stems for the worst words with an allow list of ordinary words that contain them, and the
   CrazyGames list as **whole words** ("ass" yes, "assassin" no).
3. Importing the CrazyGames sheet (40 000+ entries; linked from their multiplayer requirements): export it as CSV,
   normalise, drop phrases and non-letter entries, drop words that are common in your languages (frequency lists),
   keep back clearly vulgar common ones; ship the rest as a set. Run all of the game's own texts through the filter:
   no false positives.
4. Use the same filter in every build. Names from the database are shown through the filter too (rules cannot run it).
5. User generated images or drawings need moderation as well.

## Verify
Local SDK `?disableChat=true` hides the chat; tests for caught words and for ordinary words left alone.
