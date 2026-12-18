---
name: cg-build-target
description: Set up a separate CrazyGames build of a web game from the same code (build mode, build-time flags, relative paths, size limits, zip of the contents). Use when a game is first prepared for CrazyGames or the CrazyGames package is built.
---

# A separate CrazyGames build

The CrazyGames (CG) package is the same game code built in its own mode, so the web version keeps its own login,
hosting and features, and CG-only code (SDK, ads, CG login) is not shipped elsewhere.

## Sources
- [Technical requirements](../../crazy-games/requirements/02-technical.md): file size and count limits, relative paths, browsers.
- [SDK intro](../../crazy-games/sdk/01-intro.md): the SDK script URL and environments.
- Turnin' Green: [plan §2](../../../plans/done/crazygames-multiplayer-plan.md), [checklist §2](../../../plans/crazygames-submission-checklist.md).

## Steps
1. Add a build mode (Vite: `vite build --mode crazygames`) with its own output dir (`dist-crazygames/`) and a zip step.
2. Expose the target at build time: `define: { 'import.meta.env.VITE_PLATFORM': '"crazygames"' }`, and one module
   flag (`crazyGamesBuild`) that every CG-only feature checks. Code that Node test scripts import must not crash
   without `import.meta.env` (wrap in `try`).
3. Inline scripts in `index.html` cannot read `import.meta.env`: inject a page flag in the CG mode only
   (`transformIndexHtml` → `<script>window.__TG_CG = true</script>`).
4. Use relative paths only (`base: './'`). Never absolute URLs to your own files.
5. Keep within the limits: initial download ≤ 50 MB (measured until the first `gameplayStart`), total ≤ 250 MB,
   ≤ 1500 files. Desktop-only games can ignore the 20 MB mobile limit.
6. Build-time switches for features that must stay off until Full Launch (rewarded ads, leaderboard key) come from
   env files (`.env.crazygames`, secrets in `.env.crazygames.local`) locally and from CI variables in CI.
7. Upload: drag the **contents** of the zip (or the folder) to the Developer Portal; the zip itself is refused.

## Verify
- The web build contains no CG SDK URL or CG-only strings; the CG build does.
- `dist-crazygames` opens from a sub-path (relative paths).

## Pitfalls
- A local `npm run build:cg` reads the env files, not CI variables: set both.
- Feature flags read at module load: the SDK may not be ready yet; read SDK state lazily.

## Reference implementation (Turnin' Green)
`game/vite.config.js` (mode `crazygames`, `crazyGamesPage`), `game/package.json` `build:cg`, `game/.env.crazygames`.
