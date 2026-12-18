// A Vite config with a separate CrazyGames build mode: `vite build --mode crazygames`.
//   - The same client code; `import.meta.env.VITE_PLATFORM` tells it which build it is (crazygames-platform.js reads it).
//   - The CrazyGames output goes to its own folder and is zipped by a script (package.json below).
//   - Settings of the web build only (e.g. another backend's keys in .env.local, which Vite reads in every mode) are
//     blanked out, so the package does not carry them. Variables already in process.env win over the .env files, so
//     '' overrides them. List their prefixes in WEB_ONLY_PREFIXES.
//   - index.html's inline script runs before the game code and cannot read import.meta.env: the CrazyGames mode writes
//     a page flag (window.__CG_BUILD) into <head> instead.
//
// package.json:
//   "build:cg": "vite build --mode crazygames && node scripts/zipDir.mjs dist-crazygames game-crazygames.zip"
// .env.crazygames (committed, no secrets):        VITE_SERVER_URL=https://your-backend.example
// .env.crazygames.local (git-ignored, secrets):   VITE_CG_LEADERBOARD_KEY=...   VITE_CG_REWARDED=1

import { defineConfig, loadEnv } from 'vite';

/** Prefixes of settings that only the web build may contain (adapt: your web backend's variables). */
const WEB_ONLY_PREFIXES = ['VITE_WEB_'];

/** Writes the page flag into the CrazyGames build's index.html. */
function crazyGamesPage() {
  return {
    name: 'crazygames-page',
    transformIndexHtml: (html) => html.replace('<head>', '<head>\n  <script>window.__CG_BUILD = true;</script>'),
  };
}

export default defineConfig(({ mode }) => {
  const crazyGames = mode === 'crazygames';
  if (crazyGames) {
    for (const prefix of WEB_ONLY_PREFIXES) {
      for (const key of Object.keys(loadEnv(mode, process.cwd(), prefix))) process.env[key] = '';
    }
  }
  // Fail the build early when a required setting is missing (CI variable or .env.crazygames).
  const server = process.env.VITE_SERVER_URL ?? loadEnv(mode, process.cwd(), 'VITE_').VITE_SERVER_URL;
  if (crazyGames && !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(server ?? '')) {
    throw new Error('The CrazyGames build needs VITE_SERVER_URL (https).');
  }
  return {
    base: './',   // relative paths only: CrazyGames serves the files from its own sub-path
    define: {
      'import.meta.env.VITE_PLATFORM': JSON.stringify(crazyGames ? 'crazygames' : 'web'),
    },
    plugins: [...(crazyGames ? [crazyGamesPage()] : [])],
    build: {
      ...(crazyGames ? { outDir: 'dist-crazygames' } : {}),
    },
  };
});
