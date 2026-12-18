import { bindings, defineConfig, exports } from 'cf/config';

// The Cloudflare build of the game (plans/dual-deploy-plan.md): `npm run build:cf` / `npm run deploy:cf`.
// server/worker.js answers /api/* and /db, and the World Durable Object (server/world.js) keeps the data tree. The
// main branch deploys it (.github/workflows/deploy-cloudflare.yml); the develop branch deploys the Firebase build to
// GitHub Pages.
// Deployed, it is a backend only (plans/dual-deploy-plan.md): the game itself is played from the CrazyGames package
// (npm run build:cg), so every request goes to the Worker and anything but /api/* and /db is 404. Only the local dev
// server (npm run dev:cf: vite.config.js sets CF_SERVE_GAME) serves the game as well, to play and test it locally.
export default defineConfig({
  worker: {
    name: process.env.CF_WORKER_NAME ?? 'turning-green',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['enable_ctx_exports'],
    entrypoint: './server/worker.js',
    exports: {
      World: exports.durableObject({ storage: 'sqlite' }),
    },
    assets: process.env.CF_SERVE_GAME === '1'
      ? { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*', '/db'] }
      : { runWorkerFirst: true },
    env: {
      // Browser origins allowed besides the Worker's own (`*` = host labels or a port): the CrazyGames game frame
      // (plan 6.3/B) and local development.
      ALLOWED_ORIGINS: bindings.text(
        // localhost stays allowed on the deployed Worker too: the CrazyGames package is tested from a local server
        // against it (decision 2026-12-18, plans/done/backend-security-fix-plan.md 10.). The origin is no protection
        // by itself (a script sends any); every request still needs a valid token.
        process.env.ALLOWED_ORIGINS ?? 'https://*.game-files.crazygames.com,http://localhost:*,http://127.0.0.1:*',
      ),
      // The CrazyGames game id: a CrazyGames user token must be for this game (docs/crazy-games/sdk/05-user.md).
      CG_GAME_ID: bindings.text(process.env.CG_GAME_ID ?? ''),
      // Test accounts (not guests) for the multiplayer tests: only on the local dev server (npm run dev:cf, CI), never
      // deployed (server/auth.js newTestAccount).
      TEST_ACCOUNTS: bindings.text(process.env.CF_SERVE_GAME === '1' ? '1' : ''),
      // Signs the guest tokens. A secret: `cf workers secrets update AUTH_SECRET`; locally in .dev.vars.
      AUTH_SECRET: bindings.secret(),
      // New connections per address and minute (approximate; plans/cloudflare-vs-firebase-test-results.md, 7.).
      CONNECT_LIMITER: bindings.rateLimit({
        namespace: '2001',
        simple: { limit: Number(process.env.CONNECT_LIMIT ?? (process.env.CF_SERVE_GAME === '1' ? 600 : 20)), period: 60 },
      }),
      // Open connections per address and new guest identities per address and hour (server/world.js): the local dev
      // server's tests open many from one address.
      CONNS_PER_IP: bindings.text(process.env.CONNS_PER_IP ?? (process.env.CF_SERVE_GAME === '1' ? '200' : '16')),
      GUESTS_PER_HOUR: bindings.text(process.env.GUESTS_PER_HOUR ?? (process.env.CF_SERVE_GAME === '1' ? '100000' : '10')),
    },
    observability: { enabled: true },
  },
});
