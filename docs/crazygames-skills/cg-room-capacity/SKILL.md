---
name: cg-room-capacity
description: Size the multiplayer backend for CrazyGames traffic (room limit, server choice, lobby size). Use when deciding how many rooms a CG build may open or which backend serves it.
---

# Backend and room capacity

## Sources
- [Multiplayer requirements](../../crazy-games/requirements/06-multiplayer.md) (Basic Launch with multiplayer).
- Turnin' Green: [plan §1, §8, §10](../../../plans/done/crazygames-multiplayer-plan.md), `plans/done/crazygames-cloudflare-alternative.md`.

## Decisions to make
- Backend: the free Firebase Spark plan allows 100 connections; Turnin' Green serves CG from a Cloudflare Worker +
  one Durable Object, with the same database rules interpreted on the server.
- Room limit per backend: a slot table (`slots/0..N-1`) enforced by the rules. Turnin' Green: Firebase 10, CrazyGames 20
  (decision 2026-12-17); the rules allow the extra slots only to a server-issued claim (`auth.token.server`).
- Lobby size on the portal: 2–8 players.
- Allowed origins: the CG game domains (`*.game-files.crazygames.com`) in the server's CORS/WebSocket origin check.

## Verify
Tests: the extra slots are readable on the CG server and refused on the other backend.

## Reference implementation (Turnin' Green)
`game/src/net/rooms.js` `MAX_ROOMS`, `game/server/world.js`, `game/server/worker.js` (`ALLOWED_ORIGINS`), `database.rules.json` `slots`.
