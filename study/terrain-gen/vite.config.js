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
 * The SAVE button (plans/map-generation-plan.md 3.2): POST /__save-config with { cfg, study } as JSON rewrites
 * src/gen/config.js (CONFIG: every setting of the generator, STUDY: the study's own view and graphics settings) and
 * game/src/config/mapgen.js (CONFIG only). Every key the panel sends is written (the file's keys in their order, new ones
 * after them); a value must be a finite number or a word.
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
            const at = text.indexOf('export const CONFIG'), atStudy = text.indexOf('\n// The study\'s own settings');
            const head = text.slice(0, at);
            const studyPart = atStudy > at ? text.slice(atStudy) : '';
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
            const cfg = ordered(text.slice(at, atStudy > at ? atStudy : undefined), next.cfg ?? next);
            const json = JSON.stringify(cfg, null, 2);
            let study = studyPart;
            if (next.study) {
              const comment = studyPart ? studyPart.slice(0, studyPart.indexOf('export const STUDY')) : "\n// The study's own settings (its view and graphics, not the generator's; not copied to the game): its start values,\n// unless the browser has its own. The SAVE button writes them too.\n";
              study = `${comment}export const STUDY = ${JSON.stringify(ordered(studyPart, next.study), null, 2)};\n`;
            }
            writeFileSync(CONFIG_FILE, `${head}export const CONFIG = ${json};\n${study}`);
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
