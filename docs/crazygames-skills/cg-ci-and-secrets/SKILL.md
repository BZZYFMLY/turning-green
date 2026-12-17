---
name: cg-ci-and-secrets
description: Build the CrazyGames package in CI and manage its GitHub environment variables and secrets with gh. Use when CI must produce the CG zip or a CG build flag/secret must be set.
---

# CI and variables

## Sources
- Turnin' Green: [checklist §2](../../../plans/crazygames-submission-checklist.md), `.github/workflows/deploy-cloudflare.yml`.

## Steps
1. A CI job after the backend deploy: `npm run build:cg`, upload the zip as an artifact (manual upload to the portal).
2. Environment variables/secrets (Turnin' Green, environment `cloudflare`): `CG_GAME_ID`, `CF_SERVER_URL`,
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CF_AUTH_SECRET`, `VITE_CG_REWARDED`, `VITE_CG_LEADERBOARD_KEY`.
3. Pass build flags to the build step explicitly (`env: VITE_CG_REWARDED: ${{ vars.VITE_CG_REWARDED }}`).
4. `gh variable set NAME --env ENV` may return 404 for environment variables; use the REST API instead:
   `gh api -X POST repos/OWNER/REPO/environments/ENV/variables -f name=NAME -f value=VALUE`
   (update: `-X PATCH .../variables/NAME`).
5. Mirror the flags in the local env file for local builds.

## Reference implementation (Turnin' Green)
`.github/workflows/deploy-cloudflare.yml`, `game/.env.crazygames`.
