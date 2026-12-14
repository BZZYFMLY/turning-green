// @ts-check
// Tuning of the terrain generator (plans/map-generation-plan.md 3.2, 4.2, 4.5). Lengths in metres.
// Written by the SAVE button of study/terrain-gen/ together with its src/gen/config.js: tune it there, not here.
// Not used by the game yet: the terrain generator comes to game/src/sim/ in step 3 of the plan (8.).
export const MAPGEN = {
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
  "mountainNear": 6000
};
