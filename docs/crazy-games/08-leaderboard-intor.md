# Leaderboards

Leaderboards allow players to compete globally, track their progress, and earn seasonal awards. Games with leaderboards enabled get additional visibility through a dedicated page in the sidebar, homepage carousels and widgets.

> [!WARNING]
> The leaderboard feature is only available for **invited games**.

> [!WARNING]
> Only **one leaderboard per game** is supported.

**Key features:**

- **Weekly seasons** – seasons run Monday to Monday, ending at 9:00 AM UTC with an automatic score reset.
- **Multi-tiered rankings** – players can view their rank globally, by country, and among friends.
- **Seasonal awards** – trophies for top positions (1st, 2nd, 3rd) and top percentiles (1%, 5%, 10%).
- **Flexible configuration** – choose the score type (points, time, XP, KDA), the sorting direction, and whether scores are incremental.
- **Platform integration** – leaderboard widgets appear on game pages and user profiles.

## Platform visibility

The leaderboard system integrates into the CrazyGames platform through:

- the leaderboard drawer,
- the game page widget,
- user profile awards.

## Score submission approaches

There are two ways to submit scores to a CrazyGames leaderboard:

- **Client-side via the SDK** – scores are submitted directly from the game client. No backend is required, but scores can be manipulated, since the client is not a trusted environment. See [Leaderboards SDK](09-leaderboard-sdk.md).
- **Server-side via the API** – scores are submitted from your backend server. Recommended if you have a server, as validation happens server-side and cannot be bypassed by the client. See [Leaderboards API](10-leaderboard-api.md).

The configuration below reflects both approaches: the **Encryption Key** is used for client-side submissions, while the **API Key** is used for server-side submissions.

## Leaderboard configuration

These are the settings for the leaderboard in your game.

> [!WARNING]
> At least one of **Encryption Key** and **API Key** is required in your configuration. The Encryption Key is used for submitting scores via the SDK, the API Key for submitting scores via the API.

Parameters:

- **Leaderboard Guide** (required) – a short text shown to players explaining how to get ranked. Max length: 50 characters.
  - Indicates which mode, level, or game type the leaderboard refers to.
  - Explains what players need to do to compete or achieve a higher score.
  - Examples: `"Endless Mode - Survive as long as possible"`, `"Finish the race as fast as possible"`.
- **Encryption Key** (optional) – 32-byte base64-encoded string chosen by the developer.
  - Used for client-side score encryption.
  - Same key across all environments.
  - Can be generated automatically on the Developer Portal via the button next to its input field.
  - Example: `"dGhpcyBpcyBhIDMyLWJ5dGUga2V5IGZvciB0ZXN0aW4="`
- **API Key** (optional) – 32-byte base64-encoded string chosen by the developer.
  - Required only for server-side score submission via the Leaderboard API.
  - Can be generated automatically on the Developer Portal via the button next to its input field.
  - Example: `"dGhpcyBpcyBhIDMyLWJ5dGUga2V5IGZvciB0ZXN0aW4="`
- **Metric Type** – defines what the score represents in the UI.
  - Options: `'XP' | 'KDA' | 'POINTS' | 'MINUTES'`
  - Determines leaderboard labeling.
- **Incremental Scoring** – boolean indicating whether scores accumulate over time.
  - `true` – for incremental games where scores continuously grow.
  - `false` – for games with distinct play sessions.
- **Score Sorting** – how scores are ranked.
  - `"ASC"` – lower scores are better (e.g. best time).
  - `"DESC"` – higher scores are better (e.g. points).
- **Min Allowed Score** – minimum valid score value (float).
  - Scores below this threshold are rejected.
  - Example: `0.0` for games where negative scores aren't possible.
  - Can be at least `-999999999999999`.
- **Max Allowed Score** – maximum valid score value (float).
  - Scores above this threshold are rejected.
  - Example: `999999.0` for reasonable score caps.
  - Can be at most `999999999999999`.
- **Cooldown interval** – minimum number of seconds between score submissions for a user (int).
  - Scores submitted within the threshold are rejected.
  - Applies only to client-side submissions via the SDK, not to backend submissions via the Leaderboard API.
  - Example: `10` for reasonable score pacing.

Example:

```json
{
    "encryptionKey": "dGhpcyBpcyBhIDMyLWJ5dGUga2V5IGZvciB0ZXN0aW4=",
    "apiKey": "sGrZXWMMtYZBoGHjD+YKJLg/9tlAso7R5iT3A2MOA24=",
    "scoreLabel": "POINTS",
    "scoreSorting": "DESC",
    "minValue": 0.0,
    "maxValue": 500000.0,
    "cooldownSeconds": 10,
    "isIncremental": false
}
```

> [!NOTE]
> The Leaderboard Guide is configured separately from the JSON above.

## Score moderation

CrazyGames can flag suspicious scores on the current season's leaderboard (for example unusual score patterns). On the Developer Portal, open your game and go to **Leaderboard → Moderation** to review them.

Moderation settings (per game, opt-in):

- **Enable leaderboard score flagging and notification emails** – when on, the platform flags suspicious scores and you can receive a daily recap email about newly flagged entries (unless you opted out of feedback emails).
- **Automatically delete flagged scores** – off by default. When on together with flagging, flagged scores stay on the board for the rest of the current season so you can review them. You can delete or approve entries at any time. When the season ends, still-flagged scores are removed before seasonal trophies are calculated, unless you approved them. Approved scores are kept and can receive awards like any other valid score.

Manual deletion of a score takes effect immediately and does not require flagging.
