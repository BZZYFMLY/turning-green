import { bindings, defineConfig, exports } from 'cf/config';

// Typed Cloudflare config read by `cf` and @cloudflare/vite-plugin 2.x (no wrangler.jsonc).
export default defineConfig({
  worker: {
    name: 'tg-cf-room-spike',
    compatibilityDate: '2026-12-08',
    compatibilityFlags: ['enable_ctx_exports'],
    entrypoint: './worker/index.js',
    // The Room class gets SQLite storage (the only kind on the free plan); the Worker reaches it
    // through ctx.exports.Room, so there is no separate binding and no migrations list.
    exports: {
      Room: exports.durableObject({ storage: 'sqlite' }),
      // Plan 6.3/B: the CrazyGames probe results (worker/index.js ProbeLog).
      ProbeLog: exports.durableObject({ storage: 'sqlite' }),
    },
    // The page (index.html + src/) is served as static assets; /ws and /api/* reach the Worker.
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/ws', '/api/*'],
    },
    env: {
      // Plan 6.3/B and D: browser origins allowed to open a room (`*` = host labels or a port; the
      // Worker's own page is always allowed). The CG game frame measured in 6.3/B is
      // https://<game>.game-files.crazygames.com. Drop localhost for production.
      ALLOWED_ORIGINS: bindings.text(
        process.env.ALLOWED_ORIGINS ?? 'https://*.game-files.crazygames.com,http://localhost:*,http://127.0.0.1:*',
      ),
      // Plan 6.3/D: new WebSocket connections per client address (each may create a room object).
      // Approximate: counted per location and per instance, so a sudden burst gets through about
      // twice the limit; it cannot limit commands across rooms (see the test results, 7. fejezet).
      CONNECT_LIMITER: bindings.rateLimit({
        namespace: '1001',
        simple: { limit: Number(process.env.CONNECT_LIMIT ?? 30), period: 60 },
      }),
    },
    observability: { enabled: true },
  },
});
