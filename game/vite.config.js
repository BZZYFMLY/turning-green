import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { compressGlbPlugin } from './scripts/compressGlb.js';

// The shared ../assets folder lives outside game/, so the dev server must be allowed to read the repo root.
// It must also watch it: Vite only watches its own root, so a new icon or model added to ../assets would not reach
// the import.meta.glob lists (icons in BootScene, models in ModelLibrary) until the dev server was restarted.
// base './' keeps the build working from a GitHub Pages project subpath; the deploy workflow also passes --base.
export default defineConfig({
  base: './',
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  // The GLBs in dist/ are meshopt-compressed copies; the sources in assets/models/ stay as authored.
  plugins: [compressGlbPlugin(), watchSharedAssets()],
  build: {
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
});

/** Dev server: watch the shared ../assets folder too, so added or changed files update the glob imports at once. */
function watchSharedAssets() {
  return {
    name: 'watch-shared-assets',
    configureServer(server) { server.watcher.add(fileURLToPath(new URL('../assets', import.meta.url))); },
  };
}
