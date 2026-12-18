# Repository instructions for AI agents

## Project overview

Turnin' Green is an **industrial tycoon game built around environmental protection**: the player builds and upgrades industrial production chains and balances economic growth against CO₂ emissions and damage to nature (see [`spec/game-dilemma.md`](./spec/game-dilemma.md)).

This repository will contain this browser game, implemented with Phaser, Three.js, and Vite, then deployed to GitHub Pages. The game specification belongs in the root `spec/` directory and is the source of truth for gameplay, story, content, controls, and acceptance criteria. Read the relevant specification before implementing or changing game behavior. If a needed decision is not covered, make a small, reversible choice consistent with the existing project and document it; ask the user when it would materially change the intended game.

- Treat `study/` as the home for experiments, prototypes, and technical investigations. **Every study lives in its own `study/<slug>/` folder and is a small standalone Vite project** (own `package.json`, `vite.config.js`, `index.html`, `src/`, `README.md`); no loose files directly in `study/`. Read relevant studies for useful prior work, but do not assume they are the production game or overwrite them as part of game implementation.
- When a request creates or modifies a 3D model, follow `.github/skills/model-phaser-study/SKILL.md` and create or update a matching interactive Phaser study under `study/<model-slug>/`, unless the user explicitly opts out.
- **Boss/team rule:** when the user designates a session as the boss (see `.github/skills/create-modeling-team/SKILL.md`), the other local sessions must obey it. Non-boss sessions do NOT create or edit anything under `study/` when generating models; they save to `assets/models/<model-slug>/` and report the slug and paths to the boss, who makes the `study/` changes. This overrides the `study/` step above.
- Build the production game in the root `game/` directory. Keep its install/build setup there and ensure its Vite build produces `game/dist/` for deployment.
- Two protected branches, two builds of the same game (plans/done/dual-deploy-plan.md). Both take changes only through pull requests.
  - `.github/workflows/deploy-pages.yml`: a push to `develop` (including a merge) deploys the Firebase build. It deploys `database.rules.json` to Firebase, then the game from `game/` to GitHub Pages. Keep the build output and Vite base path compatible with a repository subpath.
  - `.github/workflows/deploy-cloudflare.yml`: a push to `main` deploys the Cloudflare build (`npx cf deploy --mode cloudflare` in `game/`). This build has no Firebase. Deployed, the Worker (`game/server/`, `game/cloudflare.config.ts`) is a backend only (`/api/*`, `/db`): the game itself is played from the CrazyGames package. Players are CrazyGames accounts or guests.
  - The same deploy also builds the CrazyGames package (`npm run build:cg`, mode `crazygames`). It is the Cloudflare client as static files (`game/dist-crazygames/` and `turning-green-crazygames.zip`) that talk to the deployed Worker at `VITE_CF_SERVER`. CI keeps it as the run's artifact. CrazyGames does not accept a zip upload, so the files are dragged into the Developer Portal. A local `npm run build:cg` builds the same package against the deployed Worker (`game/.env.crazygames`; `VITE_CF_SERVER` overrides it) into `game/dist-crazygames/`. `npm run download:cg` (in `game/`) downloads the latest main deploy's package into the git-ignored `build-crazy-games/` at the repository root; never run `gh run download` without `-D`, it unpacks into the current folder.
  - The CrazyGames SDK is used only in that package (`game/src/platform/crazyGames.js`, `import.meta.env.VITE_PLATFORM`). It provides the data module for the saves and settings (through `storage()`, never `localStorage` directly), gameplay and loading events, the `muteAudio` setting, and a midgame ad only at the end of a game. Keep ads off active gameplay and navigation buttons (`docs/crazy-games/requirements/04-ads.md`).
  - Every CrazyGames integration operation is written up as a skill in `docs/crazygames-skills/` (one `<slug>/SKILL.md` per operation, listed in its `README.md`; start with `cg-overview`). The set is engine- and backend-neutral and has no links to `docs/crazy-games/` or to this game; each shared documentation part or code example lives in one skill's `references/` and the others link to it. It will become its own repository. Run `npm run check && npm test` in that folder after editing (CI runs them too). To make agents find the skills in a project: `node docs/crazygames-skills/scripts/install.mjs <project>` (copies them to `.claude/skills/` and `.github/skills/`). When a CrazyGames integration step is added or changed, update its skill too.
  - `.github/workflows/ci.yml`: tests every pull request and branch push against both backends. Both deploy workflows run it first.

The planned experience includes a menu scene, game scene, pause menu, and settings menu, with music and sound effects. Treat these as planned requirements; follow the specification for details as it grows.

## Cross-agent working rules

- Keep instructions and project decisions in ordinary Markdown and standard project files so they work across Codex, Claude, Copilot, OpenCode, Kilo Code, DeepSeek, and other agents. Do not make a provider-specific file the only place a project decision is recorded.
- Read `CLAUDE.md` only for Claude-specific entry guidance; this file is the shared baseline for repository work.
- Inspect the current code and package scripts before making changes. Do not assume a scaffold, framework version, or command exists until verified.
- Prefer focused, maintainable changes that fit the existing structure. Keep game logic, presentation, audio, and 3D integration understandable and reasonably separated.
- **Two separate forks (decision 2026-12-17):**
  - This working copy is `BZZYFMLY/turning-green`, the `origin` remote. `Mathias-Rex/turning-green`, the `upstream` remote, is a separate fork; for now the two live separate lives.
  - **Never push, merge, commit or open a pull request from BZZYFMLY into the Mathias-Rex upstream:**
    - no `git push upstream`;
    - no pull request with a `Mathias-Rex` repository as its base;
    - no change made in the Mathias-Rex repository through `gh` or the GitHub API.
  - Pushes and pull requests go to `origin` only. Fetching from `upstream` to read it is allowed.
  - Only the user can lift this rule.
- Preserve existing user work. Do not overwrite assets or scripts without inspecting them first.
- Do not add dependencies, generated files, or configuration that is not needed for the requested change.
- When changing gameplay or shared architecture, keep the spec and implementation aligned. Update documentation when a lasting project convention changes.

## Runtime and architecture

- Use Vite as the build and local development bundler, Phaser for the game framework, and Three.js for 3D rendering as required by the project. Check the actual installed versions and APIs before relying on them.
- Keep Phaser scenes responsible for their own lifecycle. The intended scene flow includes menu, gameplay, pause, and settings; use scene keys and transitions consistently once established.
- Integrate Three.js deliberately with Phaser: define clear ownership of renderer, canvas/DOM elements, resize handling, animation loops, and cleanup. Multiple canvases are allowed when each is intentional and has a clear owner (for example the Three.js world, the Phaser UI, and the live 3D models on the build cards, which must also render to canvas). Do not create one WebGL context per card; share a renderer and draw only visible cards. Avoid competing render loops and accidental duplicate canvases. Follow the current implementation if an integration pattern is already established.
- Design for a static GitHub Pages deployment. Avoid server-only features beyond the multiplayer data, which both backends must provide the same way. Account for a repository subpath when configuring Vite's `base` and asset URLs; do not assume the site is hosted at the domain root.
- Keep user-facing strings and controls easy to revise as the specification evolves.

## Assets, Blender, Sculta, and audio

- Store game assets under `assets/`. 3D models go in `assets/models/<model-slug>/` (one folder per model with its `.blend`, `.glb`, previews and `scripts/`); other assets, textures, and animation deliverables belong there in a sensible subdirectory once the project layout is established.
- **Which modelling tool (decision, 2026-12-17).** Models are built with **Sculta** (`sculta` MCP server in `.mcp.json`, CLI `sculta`, skill `.github/skills/sculta/`) or **Blender** (Blender MCP and the `blender-*` skills):
  - **Sculta** for new **static** models: vegetation, rocks, road and bridge pieces, boats, shore and harbour props, simple buildings without markers.
  - **Blender** for anything Sculta cannot export (checked against Sculta 0.4.7): an **armature or animation** (pumpjack, wind turbine, excavator, planes…); **marker empties with glTF extras** the game reads (`RoadPort_<n>` with `road_port`/`dir`/`width`, `Smoke_*` emitters, `Streets`, `Beacon_Light`, LOD/snow markers): Sculta writes no node extras and no empty leaf nodes; **painted or baked textures**; and **every change to an existing Blender-built model** (Sculta cannot read `.blend`, and loading a `.glb` flattens its node tree).
  - If a model needs both (a static body from Sculta, markers from Blender), build it in Blender; the Sculta GLB may be imported there as a starting mesh.
  - Sculta and Blender share the conventions: Z up, 1 unit = 1 m, the model stands on z = 0 centred on the origin, its front is −Y (it becomes +z in the glTF; checked with a probe, 2026-12-17).
  - Sculta is GPL-3.0: use it as a tool only. Its code and its WASM build must not go into the game.
- **Sculta workflow.** Read `.github/skills/sculta/SKILL.md` (start with `sculta spec`; topics: `sculta spec --topic scene|uv|deform|curves|remesh`). Build with the strict (default) manifold check and `--critique`, export all parts with `--scene`, keep parts named (`mat(...)` names become the glTF material names):
  `sculta eval --scene --pivot base --critique --out assets/models/<slug>/<slug>.glb --render assets/models/<slug>/<slug>-preview.png assets/models/<slug>/scripts/<slug>.sculta`
  Then run the QA (`npm --prefix game run qa:model -- <slug> --max-tris <budget>`: triangles, size, footprint in 5 m cells, standing on y = 0; exit code 1 on a warning) and look at the preview PNG yourself before calling the model done.
- Store scripts used with Blender MCP or Sculta in the model's own folder, `assets/models/<model-slug>/scripts/`. Keep scripts reproducible and document required inputs, outputs, and Blender/MCP assumptions when they are not obvious.
- **Mandatory:** whenever the user asks for a 3D model (new or revised, Sculta or Blender), you must also use `.github/skills/model-script-and-scale-sheet/SKILL.md`: save the final code that built it to `assets/models/<model-slug>/scripts/` (`<model-slug>.py` with the bpy code for Blender, `<model-slug>.sculta` with the Sculta-Pipe source for Sculta); for a Blender model, save the Blender source file as `assets/models/<model-slug>/<model-slug>.blend` next to the exported `<model-slug>.glb` (a Sculta model has no `.blend`: its `.sculta` rebuilds the GLB; every model has its own folder), and run `python study/all-assets/scripts/set_new_asset.py --new <model-slug>` to update the `study/all-assets/` Vite project, which renders all models in `assets/models/*/` next to the new one so proportions can be checked.
- **Mandatory:** when creating or modifying models with Blender MCP, you must use the Blender skills (`blender-*`) installed in `.github/skills/`. Start with `.github/skills/blender-core/SKILL.md`, which routes to the specialized skills, and read the `SKILL.md` of every skill relevant to the task (for example `blender-hardsurface-modeling`, `blender-pbr-materials`, `blender-export-pipelines`). Run `blender-asset-qa` before calling any modeling or export task done.
- Treat Blender MCP and Sculta as asset-production tools. Do not make the deployed browser game depend on a running Blender process, Sculta or an MCP server.
- Prefer browser-ready exported formats for runtime assets (for example, glTF/GLB for 3D content). Keep source files when useful and practical; avoid committing temporary exports or caches.
- Keep music and sound effects in the asset tree, load them through the game rather than hard-coding machine-specific paths, and respect browser audio activation restrictions. Provide distinct controls for music and effects if the specification calls for them.
- Do not invent or replace authored art, animation, music, or sound effects without a request. Use placeholders only when clearly identified and appropriate to the task.

## Skills and repository guidance

- Phaser skill materials currently live under `.github/skills/`. Discover relevant installed skills and read their `SKILL.md` before substantial work in the matching area; follow useful referenced workflows and checklists.
- Skill availability can differ by agent. Treat skills as optional implementation guidance, not as a dependency or as a substitute for this repository's source files and specification.
- At the time these instructions were written, the visible skill collection includes Phaser gameplay, scenes, UI, audio, QA/release, and other Phaser topics. Verify the actual available skills before assuming a Phaser 3D skill is present.
- `.mcp.json` configures a local Blender MCP command and the Sculta MCP server (`npx -y -p sculta-3d sculta-mcp`; the native CLI is installed by the user in `%LOCALAPPDATA%\sculta\bin`). MCP availability and its local executable are environment-specific; code and documentation must remain usable when Blender MCP is unavailable.

## Quality and delivery

- Follow existing formatting, naming, and module conventions. Keep TypeScript types useful and avoid unnecessary `any` values if TypeScript is in use.
- Check accessibility and usability for menus, settings, pause/resume, keyboard and pointer input, and responsive canvas sizing as appropriate to the task.
- For changes that affect loading or deployment, consider asset paths, loading/error states, and GitHub Pages base paths.
- When an AI agent needs a running game to test something, it starts it with `npm run dev:ai` (in `game/`), never `npm run dev`. `dev:ai` starts at port 5180 and moves to the next free port (5181, …), so several agent servers can run at once and none takes the user's own `npm run dev` port (5173). Stop every dev server you started (the `node … vite` process itself, not only its shell) before finishing, so a leftover server does not block the user's `npm run dev`.
- The Firebase emulators (multiplayer, plan C) start with `npm run emulators` in `game/` (Auth 9099, Realtime Database 9000, UI 4000; needs Java 25+: firebase-tools@latest refuses older ones, 2026-12-17). Stop them when done: the `node` CLI process and the `java` database emulator it starts, which can outlive the CLI. A background task stop only ends the top process, so check ports 9000, 9099, 4000, 4400 and 5180+ afterwards: the user's own `npm run emulators` cannot start while an agent's copy holds them. Never deploy database rules or anything else to the real project (`turning-green-game`) unless the user asked for it. With the emulators running, `npm run nettest` checks rooms, the command log, the rules and that two clients reach the same state hash; `npm run rulestest` checks the rules node by node (who may read and write each node) and the account deletion. Run both after changing `database.rules.json`. To play it by hand: `npm run dev` (also `npm run mp`: the emulators, then `npm run dev:game`, which is Vite with `--host` so other computers of the network can join; an agent runs `npm run mp -- --ai`, which uses `dev:ai` and stays local), then two browser tabs, each signed in with its own emulator test account (Google sign-in popup → Add new account; on the emulator the sign-in lasts for the tab): NEW GAME → MULTIPLAYER → choose a player name → CREATE ROOM in one, join with the room code in the other. `npm run nettest` signs in its clients with unsigned Google test tokens, which only the emulator accepts.
- The Cloudflare build stores the same data tree in one World Durable Object (`game/server/world.js`).
  - It checks every read and write against the same `database.rules.json`, using its own rules evaluator (`game/server/rules.js`).
  - The client (`game/src/net/cf/database.js`) implements the part of the `firebase/database` API the game uses, so the code in `game/src/net/` and `game/src/session/` is shared by both builds.
  - Keep it that way: use only the database functions that `net/cf/database.js` implements, and only rule expressions that `server/rules.js` understands. Run both test suites after changing either.
  - Running it locally:
    - `npm run dev:cf` starts Vite with the Worker in workerd. It needs `game/.dev.vars` with `AUTH_SECRET=<any string>`; that file is not committed.
    - With it running, `npm run nettest:cf` runs the multiplayer tests against it.
    - Stop the dev server by PID afterwards.
- Run only the checks relevant to the requested work and available project scripts. Report what was and was not verified; do not claim checks passed when they were not run.
- Do not add tests unless the user asks for tests or verification.
