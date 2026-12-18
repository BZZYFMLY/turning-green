---
name: cg-room-capacity
description: Size the multiplayer backend for CrazyGames traffic (room limit, server choice, per-address limits, lobby size, allowed origins). Use when deciding how many rooms a CrazyGames build may open or which backend serves it.
---

# Backend and room capacity

## References
- [multiplayer-requirements.md](../cg-multiplayer-rooms/references/multiplayer-requirements.md): lobby size, Basic vs Full Launch.
- [launch-and-qa.md](../cg-qa-and-submission/references/launch-and-qa.md): what Basic Launch traffic means.
- Code: [sitelock.js](../cg-sitelock/references/sitelock.js) (`allowedOrigin`).

## Decisions to make
- **Backend capacity:** free tiers of hosted realtime databases are often too small for a portal audience (some
  allow only about 100 simultaneous connections). Options: a paid plan, or a separate server for the CrazyGames build
  that applies the same access rules. Count connections per player (game + presence) and per room.
- **Room limit per backend:** a fixed slot table (`slots/0..N-1`) that a room must claim, enforced by the server or
  the access rules. Give the CrazyGames backend its own number; extra slots can be allowed only to a server-issued
  claim, so another backend cannot use them.
- **Per-address limits** on the server (connections, guest sign-ups, messages) so one client cannot fill the slots.
- **Lobby size** is set with the build upload on the portal (e.g. 2–8); later changes go through CrazyGames.
- **Allowed origins:** the CrazyGames game domains (`https://*.game-files.crazygames.com`) in the server's CORS and
  WebSocket origin check, plus `http://localhost:*` / `http://127.0.0.1:*` for local testing.

## Verify
Tests: the extra slots work on the CrazyGames backend and are refused elsewhere; a request from another origin is
refused; the per-address limits answer 429 or close the connection.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/multiplayer/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
