import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Models are read from the repo's assets/models/ (outside this folder).
export default defineConfig({
  base: './',
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
});
