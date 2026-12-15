import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

const CONFIG_FILE = fileURLToPath(new URL('./src/gen/config.js', import.meta.url));
// the game's copy of the same tuning, so the game can be tuned from here in one go (plans/map-generation-plan.md 3.2)
const GAME_CONFIG_FILE = fileURLToPath(new URL('../../game/src/config/mapgen.js', import.meta.url));
const GAME_HEAD = `// @ts-check
// Tuning of the terrain generator (plans/map-generation-plan.md 3.2, 4.2, 4.5). Lengths in metres.
// Written by the SAVE button of study/terrain-gen/ together with its src/gen/config.js: tune it there, not here.
// Not used by the game yet: the terrain generator comes to game/src/sim/ in step 3 of the plan (8.).
`;

/**
 * The SAVE button (plans/map-generation-plan.md 3.2): POST /__save-config with the tuning as JSON rewrites
 * src/gen/config.js and game/src/config/mapgen.js. Only keys that are already in the file are taken: finite numbers, and
 * words where the file has a word (vegQuality).
 */
function saveConfig() {
  return {
    name: 'terrain-gen-save-config',
    configureServer(server) {
      server.middlewares.use('/__save-config', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (c) => { body += c; if (body.length > 20000) req.destroy(); });
        req.on('end', () => {
          try {
            const next = JSON.parse(body);
            const text = readFileSync(CONFIG_FILE, 'utf8');
            const head = text.slice(0, text.indexOf('export const CONFIG'));
            // the keys and their kinds as in the file: numbers (finite), or a word (the vegetation quality)
            const keys = [...text.matchAll(/"(\w+)": ("?)/g)].map((m) => [m[1], m[2] === '"']);
            const out = {};
            for (const [k, word] of keys) {
              const v = next[k];
              if (word ? typeof v !== 'string' || !/^\w+$/.test(v) : typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`bad value for ${k}`);
              out[k] = v;
            }
            const json = JSON.stringify(out, null, 2);
            writeFileSync(CONFIG_FILE, `${head}export const CONFIG = ${json};\n`);
            writeFileSync(GAME_CONFIG_FILE, `${GAME_HEAD}export const MAPGEN = ${json};\n`);
            res.end('ok');
          } catch (e) {
            res.statusCode = 400;
            res.end(String(e.message));
          }
        });
      });
    },
  };
}

// cross-origin isolation: the page and its workers share the level blocks in a SharedArrayBuffer (src/gen/sharedLevels.js)
const ISOLATION = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export default defineConfig({
  base: './',
  plugins: [saveConfig()],
  // the models come from the repo's assets/models/ (outside this folder)
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] }, headers: ISOLATION },
  preview: { headers: ISOLATION },
});
