---
name: cg-leaderboard
description: Submit encrypted scores to a CrazyGames leaderboard. Use when a game (invited to leaderboards) wants a CrazyGames leaderboard.
---

# Leaderboard

## References
- [user-module.md](../cg-account-login/references/user-module.md): `getUser` (only signed-in players).
- Code: [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`encryptScore`, `submitScore`).

## What CrazyGames offers
- **Invited games only**, **one leaderboard per game**. Weekly seasons (Monday to Monday, reset at 09:00 UTC);
  global, country and friends ranks; trophies for the top 3 and the top 1 / 5 / 10 %. Shown in a sidebar drawer, on
  the game page and on profiles.
- Two ways to submit: from the client through the SDK (encrypted with the **Encryption Key**; can still be
  manipulated) or from your server through the Leaderboard API (with the **API Key**; recommended if you have a server).

## Configuration (Developer Portal → Leaderboard)

| Setting | Meaning |
|---|---|
| Leaderboard Guide | Required, ≤ 50 characters: which mode it is about and how to rank higher (e.g. "Win multiplayer matches"). |
| Encryption Key | 32-byte base64; for SDK submissions; the portal can generate it. |
| API Key | 32-byte base64; for API submissions only. At least one of the two keys is required. |
| Metric Type | `POINTS`, `XP`, `KDA` or `MINUTES` (the label). |
| Incremental Scoring | `true`: submissions add up (e.g. +1 per win); `false`: separate sessions. |
| Score Sorting | `DESC` higher is better, `ASC` lower is better (times). |
| Min / Max Allowed Score | Scores outside are rejected (±999 999 999 999 999). |
| Cooldown interval | Seconds between a user's SDK submissions; earlier ones are rejected. |

Moderation (Leaderboard → Moderation, opt-in): CrazyGames flags suspicious scores; optionally flagged scores are
deleted at season end unless approved.

## Steps
1. Configure the leaderboard on the portal.
2. Put the Encryption Key into a build secret (`VITE_CG_LEADERBOARD_KEY`); an empty key = no submissions.
3. Encrypt with AES-GCM: random 12-byte IV, base64 of `iv + ciphertext`; then
   `SDK.user.submitScore({ encryptedScore, score })` (both the encrypted and the plain score).
4. Submit only for signed-in users (`getUser()` non-null), and only for results the player really earned (not a
   spectator, not during a replay or catch-up).

## Verify
Preview → Leaderboard QA tool: a `submitScore` message appears in the logs and the console. The response is always
successful (validation happens at CrazyGames), so check the configuration limits yourself.

## Adapt
With a game server, prefer the Leaderboard API from the server (the API Key stays secret there); the client-side
example is for games without a trusted server.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/leaderboards/, https://docs.crazygames.com/sdk/leaderboards-client/, https://docs.crazygames.com/sdk/leaderboards-api/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
