# Multiplayer requirements ("Online with Friends")

> Source: https://docs.crazygames.com/requirements/multiplayer/ (state of 2026-12-16). CrazyGames changes its requirements and SDK; if something here looks out of date (an SDK call fails, a QA row or limit differs), read the live page first.

Condensed from the CrazyGames multiplayer requirements. The SDK calls: [multiplayer-sdk.md](./multiplayer-sdk.md).

## How Play with Friends works

Players need a CrazyGames account to have friends. When a player is in a joinable place in a game, friends can join
them, and they can invite friends (an online friend gets a notification). Games that support this are listed on the
CrazyGames Multiplayer landing page.

## Required for a Full Launch with online multiplayer

- **Share the room and status** through the SDK (room data: `roomId`, `isJoinable`, `inviteParams`), so the CrazyGames
  Join / Invite UI works. A player who joins this way must not land in an onboarding scene (or it is skippable).
- **Invite link** (if the game lets players copy invite links): use the SDK's invite link.
- **Instant multiplayer:** when `isInstantMultiplayer` is true, the first player of a party is placed directly into a
  **new private room with default settings**.
  - A short configuration screen (mode, player count) in between is acceptable.
  - Games with 20+ players may put the player into public gameplay instead.
  - In every case the player must be **joinable immediately**, so friends can follow.
- **Round-based games:** after a match the group can keep playing together without going back through the CrazyGames
  UI: the next match in the same room, or everyone sent to the same new room.
- **Lobby size** is given with the build upload on the Developer Portal (changes later: contact CrazyGames).
- **CrazyGames usernames** are shown in the game, so friends recognize each other.
- The **disableChat** setting is honoured (see Chat below).

## Guidelines (strongly recommended)

- Players can join an existing room at any time; during a running round as a **spectator**, or else the game says the
  room is not available.
- Use the **room join listener**: players often already have the game open when they join or invite each other, so
  joining should work without a page reload.
- Use the player's CrazyGames **friends list** (User module) for joining, notifications and matchmaking.

## Basic Launch

Multiplayer games that need a large audience may go straight to Full Launch (and then must meet the Full
requirements). A multiplayer game with a single player part that does not need a big test audience goes through a
Basic Launch first. The CrazyGames QA team decides which applies. The Full features above are optional in Basic.

## Chat and user generated content (Basic and Full)

If the game has chat:

- Disable it when the game settings say `disableChat`.
- Moderate it. The minimum is a **profanity filter**; CrazyGames provides a (non-exhaustive) word list as a Google
  Sheet linked from its multiplayer requirements page. AI moderation (their partner Lasso Moderation) is an option,
  not recommended for Basic Launch.
- User generated content (uploaded images, drawings) needs moderation too.
