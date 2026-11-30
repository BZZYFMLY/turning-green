import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// The GLB is imported from the repo's assets/models/uranium-enrichment-plant/ (outside this folder).
export default defineConfig({
  base: './',
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
});
