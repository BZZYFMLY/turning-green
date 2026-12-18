---
name: cg-data-module-saves
description: Store saves and settings in the CrazyGames Data module (account-bound progress). Use when a CrazyGames game saves progress or settings.
---

# Saves in the Data module

## References
- [account-requirements.md](../cg-account-login/references/account-requirements.md): "Progress save" (why and the alternatives).
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`storage`).

## The Data module
- The `localStorage` API: `getItem(key)`, `setItem(key, value)`, `removeItem(key)`, `clear()`; values are strings
  (`JSON.stringify` / `JSON.parse`).
- Signed-in players: stored on their CrazyGames account, synced across devices. Guests: stored in `localStorage`; when
  the guest signs in, the SDK loads the account's data, or moves the guest data to the account if it has none. On sign
  out it goes back to the guest data. Nothing to do in the game.
- The SDK preloads the data during `init()`: initialize on the loading screen, before reading saves.
- Writes are debounced by 1 s (up to 30 s).
- Limit **1 MB** (as JSON). Errors: `dataLimitExcedeed` (sic), `dataModuleDisabled` (the portal option is not set),
  `other`. Console warnings appear when approaching the limit.
- Locally the module always works: test the real behaviour in the Preview.

## Steps
1. Pick the store once, `storage = SDK.data ?? localStorage`, and route every save/settings access through it. Rely on
   it fully on CrazyGames (also for guests), not on a separate local save.
2. Read before you write, so earlier progress is not overwritten.
3. `setItem` throws when full or disabled: treat it as a refused save, tell the player, never crash.
4. Already published game: copy the existing `localStorage` keys into the module once, so players keep their progress.
5. Cloud saves of another login are not offered in the CrazyGames build.
6. Portal: "Does your game save progress?" → **Yes, using the Data Module from the CrazyGames SDK**; otherwise the
   module throws `dataModuleDisabled`.

## Verify
Save, reload the Preview: the save is there. QA tool: "Set Item" turns green after saving.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/data/, https://docs.crazygames.com/requirements/account-integration/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
