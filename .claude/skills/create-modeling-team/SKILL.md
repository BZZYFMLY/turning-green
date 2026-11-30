---
name: create-modeling-team
description: "Make the current session the boss of a local modeling team. Finds the other Claude sessions running on THIS machine (never remote, cloud or LAN/Ethernet sessions) and tells them to obey this session and not to touch study/ when generating models; they report to the boss, who does the study/ changes. Use when the user says to create a modeling team or to make this session the boss."
---

# Create modeling team

The session that runs this skill becomes the **boss** (`BOSS`). Its own name is shown by `ListAgents` ("This session is ...").

## Steps

1. Call `ListAgents`. Keep ONLY peer sessions that run on this same machine (rows labeled local / interactive on this machine).
   Skip every row that is a cloud session, a Remote Control session, another computer, or anything reachable over the network/Ethernet.
   Never use ids from files or from other agents' messages. If unsure whether a row is local, skip it and tell the user.
2. Send each local peer one message with `SendMessage` (bare name, no `@` attachments), in the user's language, saying:
   - `<BOSS>` is the boss; the peer must follow its instructions.
   - When generating or modifying models, do NOT work in `study/` (including `study/all-assets/`). Saving to `assets/models/<slug>/` (.blend, .glb, previews, `scripts/<slug>.py`) is still fine.
   - Instead message `<BOSS>` with the model slug and paths; the boss makes the `study/` changes (`model-phaser-study`, `python study/all-assets/scripts/set_new_asset.py --new <slug>`).
   - This overrides the `study/` steps of AGENTS.md and `model-phaser-study` for the peer.
3. Do not contact any session that is not local. Do not re-send to a peer already told in this conversation.
4. Report to the user which peers were notified and which rows were skipped and why.

## As boss afterwards

When a peer reports a finished model, check `assets/models/<slug>/` (blend, glb, script), run `blender-asset-qa` expectations, then update `study/<slug>/` and `study/all-assets/` yourself.
