import { defineConfig } from 'vite';

// The CrazyGames probe (plan 6.3/B): a plain static page, built with relative paths so the zip works
// from any CG subpath. Set the Worker address at build time:
//   PROBE_SERVER=https://tg-cf-room-spike.<account>.workers.dev npm run build:cg
export default defineConfig({
  root: 'cg-probe',
  base: './',
  define: { 'import.meta.env.VITE_PROBE_SERVER': JSON.stringify(process.env.PROBE_SERVER ?? '') },
  // CG wants the files dropped in directly (no zip), so keep them flat next to index.html.
  build: { outDir: '../dist-cg', emptyOutDir: true, assetsDir: '' },
  server: { port: 5192 },
});
