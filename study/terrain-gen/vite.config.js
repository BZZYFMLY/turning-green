import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

// the study's own start settings (STUDY)
const STUDY_FILE = fileURLToPath(new URL('./src/config.js', import.meta.url));
// the generator's tuning (CONFIG): the game's file, read by game/src/sim/terrain/v2/ (plans/done/map-generation-plan.md 3.2)
const GAME_CONFIG_FILE = fileURLToPath(new URL('../../game/src/config/mapgen.js', import.meta.url));
const GAME_HEAD = `// @ts-check
// Tuning of the terrain generator (plans/done/map-generation-plan.md 3.2, 4.2, 4.5). Lengths in metres.
// Written by the SAVE button of study/terrain-gen/: tune it there, not here. Read by game/src/sim/terrain/v2/.
`;

/**
 * The SAVE button (plans/done/map-generation-plan.md 3.2): POST /__save-config with { cfg, study } as JSON rewrites
 * game/src/config/mapgen.js (MAPGEN: every setting of the generator) and src/config.js (STUDY: the study's own view
 * and graphics settings). Every key the panel sends is written (the file's keys in their order, new ones after them);
 * a value must be a finite number or a word.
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
            // the keys in the file's order, then the new ones; every value a finite number or a word
            const ordered = (section, values) => {
              const keys = [...section.matchAll(/"(\w+)":/g)].map((m) => m[1]);
              for (const k of Object.keys(values)) if (!keys.includes(k)) keys.push(k);
              const out = {};
              for (const k of keys) {
                const v = values[k];
                if (v === undefined) continue;
                if (!/^\w+$/.test(k) || !(typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string' && /^\w+$/.test(v))) throw new Error(`bad value for ${k}`);
                out[k] = v;
              }
              return out;
            };
            const cfg = ordered(readFileSync(GAME_CONFIG_FILE, 'utf8'), next.cfg ?? next);
            let study = null;
            if (next.study) {
              const text = readFileSync(STUDY_FILE, 'utf8'), at = text.indexOf('export const STUDY');
              study = `${text.slice(0, at)}export const STUDY = ${JSON.stringify(ordered(text.slice(at), next.study), null, 2)};\n`;
            }
            writeFileSync(GAME_CONFIG_FILE, `${GAME_HEAD}export const MAPGEN = ${JSON.stringify(cfg, null, 2)};\n`);
            if (study) writeFileSync(STUDY_FILE, study);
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
  // one three.js: the study's own, also for the game modules it imports (game/src/world/terrain/: they would get
  // game/node_modules/three, a second copy, whose objects the study's renderer does not fully recognise)
  resolve: { dedupe: ['three'] },
  // the models come from the repo's assets/models/ (outside this folder)
  server: { fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] }, headers: ISOLATION },
  preview: { headers: ISOLATION },
});
