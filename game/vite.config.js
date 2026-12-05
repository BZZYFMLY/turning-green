import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { compressGlbPlugin } from './scripts/compressGlb.js';

// The shared ../assets folder lives outside game/, so the dev server must be allowed to read the repo root.
// base './' keeps the build working from a GitHub Pages project subpath; the deploy workflow also passes --base.
export default defineConfig({
  base: './',
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  // The GLBs in dist/ are meshopt-compressed copies; the sources in assets/models/ stay as authored.
  plugins: [compressGlbPlugin()],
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
