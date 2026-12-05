// @ts-check
// Particle extras beyond the mandatory smoke and steam (spec/lighting-shadows-particles.md#részecskék-kötelező):
// flame, sparks, dust, steam on the wet scrubber, leaves, pollen, mist, construction dust and weather.
// They are pure visuals and appear only from the HIGH particle level (approved for dust; the same rule is used
// for all extras so MEDIUM and below cost nothing).
import * as THREE from 'three';

/** Particle levels that show the extras. */
export const EXTRAS_LEVELS = ['HIGH', 'ULTRA'];

/**
 * Share of the PARTICLE QUALITY cap per system when extras are on (javaslat). Smoke keeps the largest share
 * and never gets less than at MEDIUM (1500).
 */
export const CAP_SHARES = { smoke: 0.55, dust: 0.2, glow: 0.1, weather: 0.15 };

const C = (hex) => new THREE.Color(hex);

/** Parameter presets (sizes in metres, rates per second). */
export const FX = {
  // Gas flare: flame on top of the dark flare smoke (Smoke_Flare marker of the oil refinery).
  flame: { rate: 26, radius: 0.22, speed: 2.4, life: 0.7, grow: 1.6, color: C('#ffe08a'), colorEnd: C('#ff4a12'), spread: 0.35, decay: 0.2, wind: 0.6, fadeIn: 0.05, peak: 0.9 },
  // Transformer: rare short bursts of sparks.
  sparks: { rate: 0, radius: 0.2, speed: 3, life: 0.7, grow: 0.3, color: C('#fff6c8'), colorEnd: C('#ffb020'), spread: 6, gravity: -9, decay: 0, wind: 0, fadeIn: 0.02, peak: 1 },
  // Extraction dust (coal / uranium mine, excavator): low, brownish, short.
  dust: { rate: 7, radius: 0.9, speed: 0.9, life: 3.6, grow: 3, color: C('#a08a6a'), spread: 1.4, decay: 0.7, wind: 0.8, fadeIn: 0.1, peak: 0.5 },
  // Dry scrubber: hardly visible short dust puff.
  puff: { rate: 0, radius: 0.5, speed: 0.8, life: 2.2, grow: 3, color: C('#b7ad9c'), spread: 1, decay: 0.7, fadeIn: 0.1, peak: 0.22 },
  // Wet scrubber: faint white steam.
  steam: { rate: 3, radius: 0.5, speed: 1.1, life: 4, grow: 3, color: C('#f2f5f7'), spread: 0.2, fadeIn: 0.1, peak: 0.28 },
  // Forest and tree field: a few leaves falling from the canopy.
  leaves: { rate: 0.6, radius: 0.12, speed: -0.6, life: 7, grow: 1, color: C('#d9893b'), spread: 0.6, decay: 0, wind: 1.6, fadeIn: 0.05, peak: 0.95 },
  // Bush field: pollen floating up slowly.
  pollen: { rate: 0.8, radius: 0.07, speed: 0.25, life: 6, grow: 1, color: C('#fff2a0'), spread: 0.4, decay: 0, wind: 1.2, fadeIn: 0.2, peak: 0.85 },
  // Lake: low, wide, faint mist.
  mist: { rate: 0.7, radius: 1.6, speed: 0.06, life: 9, grow: 2.2, color: C('#eef4f8'), spread: 0.25, decay: 0, wind: 0.5, fadeIn: 0.25, peak: 0.25 },
  // Building placed or destroyed: short dust cloud around the footprint.
  construction: { rate: 0, radius: 1.1, speed: 1.2, life: 3, grow: 3.2, color: C('#a8957a'), spread: 3.5, decay: 0.8, wind: 0.6, fadeIn: 0.05, peak: 0.6 },
  // Weather (one system following the camera).
  rain: { rate: 0, radius: 0.55, speed: -16, life: 2.2, grow: 1, color: C('#e2ecf7'), spread: 0.3, decay: 0, wind: 2, fadeIn: 0.05, peak: 0.75 },
  snow: { rate: 0, radius: 0.22, speed: -1.6, life: 18, grow: 1, color: C('#ffffff'), spread: 0.8, decay: 0, wind: 1.5, fadeIn: 0.05, peak: 0.9 },
};

/**
 * Extras attached to buildings, by slug (all only while the building works, scaled by its production share).
 * `at`: where on the model, relative to the footprint centre; `area` makes a box emitter over part of the footprint.
 * @type {Record<string, {fx: keyof FX, at: (def: any) => {x:number,y:number,z:number}, area?: (def: any) => {x:number,y:number,z:number}, pulse?: {every:number,count:number}, always?: boolean}[]>}
 */
export const BUILDING_EXTRAS = {
  // Mines: a dust haze above the yard, hill and trees of the model (lower, it is hidden inside the model).
  'coal-mine': [{ fx: 'dust', at: (d) => ({ x: 0, y: d.h * 0.4, z: 0 }), area: (d) => ({ x: d.w * 1.6, y: 2, z: d.d * 1.6 }) }],
  'uranium-mine': [{ fx: 'dust', at: (d) => ({ x: 0, y: d.h * 0.4, z: 0 }), area: (d) => ({ x: d.w * 1.6, y: 2, z: d.d * 1.6 }) }],
  excavator: [{ fx: 'dust', at: () => ({ x: 0, y: 0.8, z: 0 }), area: () => ({ x: 2, y: 0.3, z: 3 }) }],
  'transformer-station': [{ fx: 'sparks', at: (d) => ({ x: 0, y: d.h * 0.72, z: 0 }), pulse: { every: 7, count: 14 }, always: true }],
  'scrubber-dry': [{ fx: 'puff', at: () => ({ x: 0, y: 0.6, z: 0 }), area: (d) => ({ x: d.w * 1.6, y: 0.2, z: d.d * 1.6 }), pulse: { every: 9, count: 10 } }],
  scrubbers: [
    { fx: 'steam', at: (d) => ({ x: 0, y: d.h * 0.98, z: -d.d * 1.2 }) },
    { fx: 'steam', at: (d) => ({ x: 0, y: d.h * 0.98, z: d.d * 1.2 }) },
  ],
};

/** Extras on decorations near the camera. */
export const DECOR_EXTRAS = {
  forest: { fx: 'leaves', y: (h) => h * 0.75, area: 0.4 },
  'tree-field': { fx: 'leaves', y: (h) => h * 0.7, area: 0.4 },
  'bush-field': { fx: 'pollen', y: () => 0.6, area: 0.4 },
  lake: { fx: 'mist', y: () => 0.35, area: 0.3 },
};

/** Weather timing (javaslat): a rare shower or snowfall, never while the player asked for reduced motion. */
export const WEATHER = {
  checkEvery: 90,            // seconds between chances
  chance: 0.3,               // chance at each check
  duration: [60, 140],       // seconds
  snowShare: 0.25,           // share of snowfalls among the events
  box: { x: 55, y: 20, z: 55 },
  height: 24,                // centre of the spawn box above the ground
  towardCamera: 0.45,        // the box sits this far from the camera target towards the camera, so drops are close
  darken: 0.22,              // sun and sky darkening while it rains
};
