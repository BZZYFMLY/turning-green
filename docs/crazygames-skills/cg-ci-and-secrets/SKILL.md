---
name: cg-ci-and-secrets
description: Build the CrazyGames package in CI and manage its GitHub environment variables and secrets with gh. Use when automating the CrazyGames build or changing its build flags.
---

# CI and variables

## References
- Code: [deploy-crazygames.yml](references/deploy-crazygames.yml) (the job, the variables, the gh commands),
  [vite.config.js](../cg-build-target/references/vite.config.js), [zipDir.mjs](../cg-build-target/references/zipDir.mjs).

## Steps
1. A CI job after the backend deploy: `npm run build:cg`, upload the output as an artifact. CrazyGames has no upload
   API: the upload to the portal is manual (the contents, not the zip).
2. Keep the variables in a GitHub environment: the game id the backend checks (`CG_GAME_ID`), the backend URL the
   package talks to, the backend deploy credentials and signing secret (secrets), and the Full Launch flags
   (`VITE_CG_REWARDED`, `VITE_CG_LEADERBOARD_KEY`).
3. Pass build flags to the build step explicitly (`env: VITE_CG_REWARDED: ${{ vars.VITE_CG_REWARDED }}`).
4. `gh variable set NAME --env ENV` may return 404 for environment variables; use the REST API instead:
   `gh api -X POST repos/OWNER/REPO/environments/ENV/variables -f name=NAME -f value=VALUE`
   (update: `-X PATCH .../variables/NAME`).
5. Mirror the flags in the local env files (`.env.crazygames`, secrets in the git-ignored `.env.crazygames.local`).
6. Stamp a version into the build (e.g. `VITE_APP_VERSION`) and show it in the menu, so a Preview build can be
   matched to a commit.

## Adapt
The example is a GitHub Actions job; other CI systems need the same three things: the build flags as environment
variables, the build command, and the output kept as an artifact.

## Sources
CrazyGames documentation, state of 2026-12-16: https://docs.crazygames.com/sdk/intro/ (build upload on the Developer Portal). CrazyGames changes its requirements and SDK; if a detail looks out of date (an SDK call fails, a QA row or a limit differs), read the live page first.
