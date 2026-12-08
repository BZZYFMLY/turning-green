import { defineConfig } from 'vite';

// The study imports the production simulation from ../../game/src/sim (one simulation, no copy),
// so the dev server may serve files from the repository root.
export default defineConfig({
  base: './',
  server: { port: 5190, fs: { allow: ['../..'] } },
  worker: { format: 'es' },
});
