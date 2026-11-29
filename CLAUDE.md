# Claude Code instructions

For all repository work, read and follow [`AGENTS.md`](./AGENTS.md), which contains the shared project instructions for every AI coding agent.

Use `study/` for prior experiments and technical studies, and develop the production game in `game/`. The GitHub Pages workflow builds `game/` on pushes to `main`, including merges. Keep the Vite build deployable from a GitHub Pages project subpath.

The root `spec/` directory is the source of truth for game behavior and acceptance criteria. Read the relevant specification before implementing game features. Keep project decisions in shared files rather than relying on Claude-only context so Codex, Copilot, OpenCode, Kilo Code, DeepSeek, and other agents can follow them too.

**Mandatory:** when creating or modifying models with Blender MCP, you must use the Blender skills (`blender-*`) located in `.github/skills/` (copies also exist in `.claude/skills/`). Start with `blender-core`, read the `SKILL.md` of every relevant skill, and run `blender-asset-qa` before finishing. See `AGENTS.md` for details.

Use the repository's available Phaser guidance under `.github/skills/` when relevant. Confirm which skills and tools are actually available in the current environment; Blender MCP configuration is local and may not be available to every agent.
