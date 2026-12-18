---
name: cg-chat-moderation
description: Honour CrazyGames' disableChat setting and filter profanity in chat and names (CrazyGames word list, whole words). Use when a CrazyGames game has chat, player names or other user generated text.
---

# Chat: disableChat and profanity filter

## References
- [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md): "Chat and user generated content".
- [game-settings.md](../cg-audio-mute/references/game-settings.md): `disableChat`, the settings listener, `?disableChat=true`.
- Code: [profanity-filter.js](references/profanity-filter.js), [badWords.js](references/badWords.js) (a starter
  list), [import-word-list.mjs](references/import-word-list.mjs),
  [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`chatDisabled`).

## Steps
1. `SDK.game.settings.disableChat` (and its change listener): hide the chat completely, incoming messages too;
   system messages (votes, eliminations) stay.
2. Profanity filter for chat (star the words) and names (refuse): normalise (lower case, accents, leetspeak swaps,
   repeated letters), stems for the worst words with an allow list of ordinary words that contain them, and the
   CrazyGames list as **whole words** ("ass" yes, "assassin" no).
3. Importing the CrazyGames sheet (40 000+ entries; linked from their multiplayer requirements): export it as CSV,
   normalise, drop phrases and non-letter entries, drop words that are common in your languages (frequency lists),
   keep back clearly vulgar common ones; generate `badWords.js`. Run all of the game's own texts through the filter:
   no false positives.
4. Use the same filter in every build. Names from the backend are shown through the filter too (access rules cannot run it).
5. User generated images or drawings need moderation as well.

## Adapt
Add stems and allowed words for every language the game supports; the example lists English only.

## Verify
Local SDK `?disableChat=true` hides the chat; tests for caught words and for ordinary words left alone.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/multiplayer/, https://docs.crazygames.com/sdk/game/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
