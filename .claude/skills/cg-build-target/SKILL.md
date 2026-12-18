---
name: cg-build-target
description: Set up a separate CrazyGames build of a web game from the same code (build mode, build-time flags, relative paths, size limits, zip of the contents). Use when preparing a web game for CrazyGames or when the CrazyGames package must differ from the web build.
---

# A separate CrazyGames build

The CrazyGames package is the same game code built in its own mode, so the web version keeps its own login, hosting
and features, and CrazyGames-only code (SDK, ads, CrazyGames login) is not shipped elsewhere.

## References
- [technical-requirements.md](references/technical-requirements.md): size and file limits, relative paths, browsers.
- [sdk-basics.md](../cg-sdk-init/references/sdk-basics.md): the SDK script URL and environments.
- [game-events.md](../cg-gameplay-events/references/game-events.md): how the initial download is measured.
- Code: [vite.config.js](references/vite.config.js), [zipDir.mjs](references/zipDir.mjs),
  [crazygames-platform.js](../cg-sdk-init/references/crazygames-platform.js) (`crazyGamesBuild`).

## Steps
1. Add a build mode (Vite: `vite build --mode crazygames`) with its own output folder (`dist-crazygames/`) and a zip step.
2. Expose the target at build time: `define: { 'import.meta.env.VITE_PLATFORM': '"crazygames"' }`, and one module
   flag (`crazyGamesBuild`) that every CrazyGames-only feature checks. Code that Node test scripts import must not
   crash without `import.meta.env` (wrap in `try`).
3. Inline scripts in `index.html` cannot read `import.meta.env`: inject a page flag in the CrazyGames mode only
   (`transformIndexHtml` → `<script>window.__CG_BUILD = true</script>`).
4. Use relative paths only (`base: './'`). Never absolute URLs to your own files.
5. Keep within the limits: initial download ≤ 50 MB (measured until the first `gameplayStart`), total ≤ 250 MB,
   ≤ 1500 files. Desktop-only games can ignore the 20 MB mobile limit.
6. Settings that only the web build may contain (another backend's keys that env files hold for every mode, e.g. in
   `.env.local`) must not end up in the package: blank them in the CrazyGames mode.
7. Build-time switches for features that must stay off until Full Launch (rewarded ads, leaderboard key) come from
   env files (`.env.crazygames`, secrets in `.env.crazygames.local`) locally and from CI variables in CI.
8. Upload: drag the **contents** of the zip (or the folder) to the Developer Portal; the zip itself is refused.

## Adapt
- Other bundlers: the same three things are needed: a build-time constant for the platform, a separate output
  folder, and relative asset URLs (webpack `publicPath: ''` / `DefinePlugin`; esbuild `--define`).
- `WEB_ONLY_PREFIXES` in the example: list the env variable prefixes of your web-only backend or services.

## Verify
- The web build contains no CrazyGames SDK URL or CrazyGames-only strings; the CrazyGames build does.
- The CrazyGames build contains no web-only settings (search the output for their keys).
- `dist-crazygames` opens from a sub-path (relative paths).

## Pitfalls
- A local build reads the env files, not CI variables: set both.
- Feature flags read at module load: the SDK may not be ready yet; read SDK state lazily.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/requirements/technical/. CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
