---
name: cg-room-capacity
description: Size the multiplayer backend for CrazyGames traffic (room limit, server choice, lobby size). Use when deciding how many rooms a CrazyGames build may open or which backend serves it.
---

# Backend and room capacity

## References
- [multiplayer-requirements.md](../references/multiplayer-requirements.md): lobby size, Basic vs Full Launch.
- [launch-and-qa.md](../references/launch-and-qa.md): what Basic Launch traffic means.

## Decisions to make
- **Backend capacity:** a free tier is often too small for a portal audience (e.g. the free Firebase Spark plan allows
  100 simultaneous connections). Options: a paid plan, or a separate server for the CrazyGames build (e.g. a
  Cloudflare Worker with a Durable Object that applies the same access rules). Count connections per player
  (game + presence) and per room.
- **Room limit per backend:** a fixed slot table (`slots/0..N-1`) that a room must claim, enforced by the rules or
  the server. Give the CrazyGames backend its own number; extra slots can be allowed only to a server-issued claim
  (e.g. `auth.token.server`), so the other backend cannot use them.
- **Per-address limits** on the server (connections, guest sign-ups, messages) so one client cannot fill the slots.
- **Lobby size** is set with the build upload on the portal (e.g. 2–8); later changes go through CrazyGames.
- **Allowed origins:** the CrazyGames game domains (`https://*.game-files.crazygames.com`) in the server's CORS and
  WebSocket origin check, plus `http://localhost:*` / `http://127.0.0.1:*` for local testing.

## Verify
Tests: the extra slots work on the CrazyGames backend and are refused on the other one; a request from another origin
is refused.
