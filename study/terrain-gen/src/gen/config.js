// @ts-check
// Tuning of the terrain generator (plans/map-generation-plan.md 3.2, 4.2, 4.5). Lengths in metres.
// The study's SAVE button rewrites this file on the dev server (vite.config.js): every setting of its panel; keep them
// plain objects.
export const CONFIG = {
  "seaThreshold": 0.49,
  "contScale": 12000,
  "landBias": 0.2,
  "landBiasRadius": 20000,
  "coastHeight": 170,
  "seaDepth": 120,
  "hillScale": 6500,
  "hillStart": 0.5,
  "hillAmount": 195,
  "mountStart": 0.61,
  "groupHeight": 670,
  "chainRegion": 30000,
  "chainChance": 0.92,
  "chainMinLen": 30000,
  "chainMaxLen": 62000,
  "chainHalfWidth": 3000,
  "chainPeakMin": 520,
  "chainPeakMax": 760,
  "passDrop": 230,
  "maxPeak": 1200,
  "terraceStart": 0.85,
  "terraceStep": 18,
  "snowLine": 770,
  "homeZone": 600,
  "homeBand": 500,
  "mountainClear": 2200,
  "mountainNear": 6000,
  "cameraRange": 2500,
  "lakeChance": 0.35,
  "lakeMinSize": 120,
  "lakeMaxSize": 700,
  "canyonDepth": 70,
  "riverChance": 0.5,
  "riverSourceMin": 250,
  "fieldChance": 0.85,
  "tunnels": 1,
  "roadMaxGrade": 20,
  "vegQuality": "medium"
};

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
