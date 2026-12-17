---
name: cg-leaderboard
description: Submit encrypted scores to a CrazyGames leaderboard. Use when a game (invited to leaderboards) wants a CG leaderboard.
---

# Leaderboard

## Sources
- [Leaderboard intro](../../crazy-games/sdk/08-leaderboard-intor.md), [Leaderboard SDK](../../crazy-games/sdk/09-leaderboard-sdk.md), [API](../../crazy-games/sdk/10-leaderboard-api.md).
- Turnin' Green: [spec](../../../spec/crazygames.md).

## Steps
1. Only for invited games, one leaderboard per game, weekly seasons. Configure it on the portal's Leaderboard tab
   (Turnin' Green: POINTS, incremental, DESC, min 0, max 1, cooldown 60 s, guide "Win multiplayer matches").
2. Copy the Encryption Key into the build secret (`VITE_CG_LEADERBOARD_KEY`); empty key = no submissions.
3. Encrypt with AES-GCM: random 12-byte IV, `iv + ciphertext` base64; `SDK.user.submitScore({ encryptedScore, score })`.
4. Submit only for signed-in users (`getUser()` non-null), and only for results the player really earned (not a
   spectator, not during a replay/catch-up).

## Reference implementation (Turnin' Green)
`game/src/platform/crazyGames.js` `encryptScore`, `submitWin`; `game/src/session/GameSession.js` (gameover).
