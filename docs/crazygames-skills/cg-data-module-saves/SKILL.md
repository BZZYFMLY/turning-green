---
name: cg-data-module-saves
description: Store saves and settings in the CrazyGames Data module (account-bound progress). Use when a CrazyGames build saves progress, or the portal asks "Does your game save progress?".
---

# Saves in the Data module

## Sources
- [Data module](../../crazy-games/sdk/06-data.md), [Account integration, Progress save](../../crazy-games/requirements/05-account-integration.md).
- Turnin' Green: [plan §7](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. `SDK.data` has the `localStorage` API (`getItem`, `setItem`, `removeItem`): pick the store once,
   `storage = SDK.data ?? localStorage`, and route every save/settings access through it.
2. It is bound to the CG account when signed in and moves guest data to the account when the guest signs in.
3. Limit: 1 MB. `setItem` throws when full or disabled: treat as a refused save, tell the player, never crash.
4. Cloud saves of another login (e.g. Google) are not offered in the CG build.
5. Portal: "Does your game save progress?" → **Yes, using the Data Module from the CrazyGames SDK**; otherwise the
   module throws `dataModuleDisabled`.

## Verify
Save, reload the Preview: the save is there. QA tool: "Set Item" turns green after saving.

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `storage`; `game/src/state/saveStore.js`, `game/src/state/settingsStore.js`.
