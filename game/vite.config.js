import { defineConfig, loadEnv } from 'vite';
import { appVersion } from './scripts/appVersion.mjs';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { compressGlbPlugin } from './scripts/compressGlb.js';

// The shared ../assets folder lives outside game/, so the dev server must be allowed to read the repo root.
// It must also watch it: Vite only watches its own root, so a new icon or model added to ../assets would not reach
// the import.meta.glob lists (icons in BootScene, models in ModelLibrary) until the dev server was restarted.
// base './' keeps the build working from a GitHub Pages project subpath; the deploy workflow also passes --base.
// Mode "cloudflare" (`npm run dev:cf`, `npm run build:cf`) is the Cloudflare build (plans/dual-deploy-plan.md): the
// Cloudflare plugin adds the server (server/worker.js, cloudflare.config.ts) and VITE_NET_BACKEND picks the
// client's transport. Mode "crazygames" (`npm run build:cg`) is the same client for upload to CrazyGames: static
// files only (dist-crazygames/ and a zip), talking to the deployed Cloudflare server at VITE_CF_SERVER.
// Every other mode is the Firebase build for GitHub Pages.
/**
 * The CrazyGames package's page: window.__TG_CG tells index.html's inline script (which runs before the game code and
 * has no import.meta.env) that this is the CrazyGames package: no full screen offer, the mobile notice from the SDK.
 */
function crazyGamesPage() {
  return {
    name: 'crazygames-page',
    transformIndexHtml: (html) => html.replace('<head>', '<head>\n  <script>window.__TG_CG = true;</script>'),
  };
}

export default defineConfig(({ mode, command }) => {
  const crazyGames = mode === 'crazygames';
  // The deployed Cloudflare Worker is a backend only; the local dev server serves the game too (cloudflare.config.ts).
  if (mode === 'cloudflare' && command === 'serve') process.env.CF_SERVE_GAME = '1';
  // The CrazyGames package talks to the Cloudflare server only: the Firebase settings of a developer's .env.local
  // (read in every mode) must not end up in it. Variables already in the environment win over the .env files, so
  // empty ones blank them out. The emulator switch is off too (src/net/config.js useEmulator).
  if (crazyGames) {
    for (const key of Object.keys(loadEnv(mode, process.cwd(), 'VITE_FIREBASE_'))) process.env[key] = '';
  }
  // https, or a local server for testing the package against `npm run dev:cf`. The deployed Worker's URL is in
  // .env.crazygames, so a local `npm run build:cg` needs nothing else; an environment variable overrides it (CI).
  const cfServer = process.env.VITE_CF_SERVER ?? loadEnv(mode, process.cwd(), 'VITE_').VITE_CF_SERVER;
  if (crazyGames && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(cfServer ?? '')) {
    throw new Error('The CrazyGames build needs VITE_CF_SERVER: the https URL of the deployed Cloudflare Worker.');
  }
  return {
  base: './',
  define: {
    'import.meta.env.VITE_NET_BACKEND': JSON.stringify(mode === 'cloudflare' || crazyGames ? 'cloudflare' : 'firebase'),
    // The CrazyGames SDK (src/platform/crazyGames.js) is used only in the CrazyGames package.
    'import.meta.env.VITE_PLATFORM': JSON.stringify(crazyGames ? 'crazygames' : 'web'),
    // The version on the main menu (scripts/appVersion.mjs): the main deploy sets VITE_APP_VERSION, else "<package>-dev".
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.VITE_APP_VERSION || appVersion()),
  },
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  // The GLBs in dist/ are meshopt-compressed copies; the sources in assets/models/ stay as authored.
  plugins: [compressGlbPlugin(), watchSharedAssets(), ...(mode === 'cloudflare' ? [cloudflare()] : []), ...(crazyGames ? [crazyGamesPage()] : [])],
  build: {
    ...(crazyGames ? { outDir: 'dist-crazygames' } : {}),
    assetsInlineLimit: 0,
    // The two engines change rarely, the game code often: separate chunks keep the browser cache useful.
    // Phaser alone is ~1.2 MB minified, hence the raised warning limit.
    chunkSizeWarningLimit: 1400,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ },
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
          ],
        },
      },
    },
  },
  };
});

/** Dev server: watch the shared ../assets folder too, so added or changed files update the glob imports at once. */
function watchSharedAssets() {
  return {
    name: 'watch-shared-assets',
    configureServer(server) { server.watcher.add(fileURLToPath(new URL('../assets', import.meta.url))); },
  };
}
