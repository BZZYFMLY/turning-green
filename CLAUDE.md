# Claude Code instructions

Turnin' Green is an industrial tycoon game built around environmental protection: economic growth versus the load on nature.

For all repository work, read and follow [`AGENTS.md`](./AGENTS.md), which contains the shared project instructions for every AI coding agent.

Use `study/` for prior experiments and technical studies, and develop the production game in `game/`. Pushes to `develop`, including merges, deploy the Firebase build to GitHub Pages. Pushes to `main` deploy the Cloudflare build (see `AGENTS.md`). Keep the Vite build deployable from a GitHub Pages project subpath.

The root `spec/` directory is the source of truth for game behavior and acceptance criteria. Read the relevant specification before implementing game features. Keep project decisions in shared files rather than relying on Claude-only context so Codex, Copilot, OpenCode, Kilo Code, DeepSeek, and other agents can follow them too.

**Models are built with Sculta or Blender** (decision, 2026-12-17; see `AGENTS.md`, "Which modelling tool"). Use **Sculta** (the `sculta` MCP server and the `sculta` skill) for new static models. Use **Blender** for models with an armature, animation, marker empties with glTF extras (`RoadPort_*`, `Smoke_*`, `Streets`, `Beacon_Light`…) or painted textures, and for every change to an existing Blender-built model.

**Mandatory:** when creating or modifying models with Blender MCP, you must use the Blender skills (`blender-*`) located in `.github/skills/` (copies also exist in `.claude/skills/`). Start with `blender-core`, read the `SKILL.md` of every relevant skill, and run `blender-asset-qa` before finishing. When modelling with Sculta, read `.claude/skills/sculta/SKILL.md` and run `npm --prefix game run qa:model -- <model-slug>` before finishing. See `AGENTS.md` for details.

Use the repository's available Phaser guidance under `.github/skills/` when relevant. Confirm which skills and tools are actually available in the current environment; Blender MCP configuration is local and may not be available to every agent.

**Mandatory:** whenever I ask for a model (create or modify), you must use the `model-script-and-scale-sheet` skill (`.github/skills/`, copy in `.claude/skills/`): save the code that built the model to `assets/models/<model-slug>/scripts/` (`<model-slug>.py` for Blender, `<model-slug>.sculta` for Sculta), save the GLB as `assets/models/<model-slug>/<model-slug>.glb` and, for a Blender model, the Blender file as `<model-slug>.blend` (one folder per model in `assets/models/`), and update the `study/all-assets/` Vite project (`python study/all-assets/scripts/set_new_asset.py --new <model-slug>`) so all assets' scale can be compared. See `AGENTS.md`.
