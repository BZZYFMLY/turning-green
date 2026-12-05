import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The shared ../assets folder lives outside game/, so the dev server must be allowed to read the repo root.
// base './' keeps the build working from a GitHub Pages project subpath; the deploy workflow also passes --base.
export default defineConfig({
  base: './',
  server: { fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  build: { chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
});
