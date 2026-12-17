// @ts-check
// The generator's tuning (CONFIG) is the game's game/src/config/mapgen.js; this file keeps the study's own start
// settings. The SAVE button (vite.config.js) writes both.
export { MAPGEN as CONFIG } from '../../../game/src/config/mapgen.js';

// The study's own settings (its view and graphics, not the generator's; not copied to the game): its start values,
// unless the browser has its own. The SAVE button writes them too.
export const STUDY = {
  "seed": 184604,
  "size": "large",
  "winter": 0,
  "viewDist": 5180,
  "fov": 62,
  "particles": "MEDIUM",
  "shadows": "LOW",
  "gameRenderer": 1
};
