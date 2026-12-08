// @ts-check
// Every model of the game as data (no player-facing text: names and effects are in src/i18n/texts.js). Source of truth: spec/buildings-and-tech-tree.md
// (Épületek, Technológiafeloldási és építési költségek, Ágak közötti szakosodás).
// Rates are units per (real, running) minute; pollution is points per minute.
import footprints from './footprints.js';

/**
 * @typedef {object} BuildingDef
 * @property {string} slug
 * @property {'building'|'vehicle'|'decoration'|'settlement'|'road'} kind
 * @property {string} category        production class shown on the cards
 * @property {number} tier
 * @property {Record<string, number>} needs     inputs per minute (energy included)
 * @property {Record<string, number>} produces  outputs per minute
 * @property {number} pollution
 * @property {number} unlock          one-time tech price ($); 0 = free
 * @property {number} build           price per placed instance ($)
 * @property {string[]} prereq        slugs, or the tokens 'anyEnergy' / 'anyPolluting'
 * @property {'fossil'|'clean'|'nuclear'|null} branch
 * @property {Chain} [chain]          product chain on the RANKING page (spec/dashboard.md#termékláncok-jóváhagyva-2026-12-08); none on attachments
 * @property {number} [storage]       warehouse capacity
 * @property {number} [scrub]         scrubber CO2 reduction of neighbours (0..1)
 * @property {number} [smog]          scrubber smog (fog and smoke) reduction of neighbours (0..1)
 * @property {'rain'|'snow'} [stopsIn] weather in which it does not produce (J10)
 * @property {boolean} [transformer]
 * @property {boolean} [excavator]
 * @property {number} w               footprint in cells (x)
 * @property {number} d               footprint in cells (z)
 * @property {number} h               model height (m)
 */

/** @typedef {'coal'|'oil'|'gas'|'uranium'|'renewable'|'goods'|'other'} Chain */
/** Product chains in the order of the RANKING page's columns. */
export const CHAINS = /** @type {Chain[]} */ (['coal', 'oil', 'gas', 'uranium', 'renewable', 'goods', 'other']);

const B = (slug, o) => ({
  slug, kind: 'building', needs: {}, produces: {}, pollution: 0, unlock: 0, build: 0, prereq: [], branch: null, ...o,
  ...footprints.models[slug],
});

/** @type {BuildingDef[]} */
export const BUILDINGS = [
  // Tier 0
  B('coal-mine', { chain: 'coal', category: 'Extraction', tier: 0, needs: { energy: 5 }, produces: { coal: 10 }, pollution: 3, build: 500, branch: 'fossil' }),
  B('oil-pumpjack', { chain: 'oil', category: 'Extraction', tier: 0, needs: { energy: 3 }, produces: { oil: 8 }, pollution: 3, build: 650, branch: 'fossil' }),
  B('warehouse', { chain: 'other', category: 'Storage', tier: 0, needs: { energy: 2 }, storage: 500, pollution: 1, build: 200 }),
  // Tier 1
  B('wind-turbine', { chain: 'renewable', category: 'Energy', tier: 1, produces: { energy: 10 }, build: 900, branch: 'clean', stopsIn: 'rain' }),
  B('solar-park', { chain: 'renewable', category: 'Energy', tier: 1, produces: { energy: 12 }, build: 1000, branch: 'clean', stopsIn: 'snow' }),
  B('powerplant', { chain: 'coal', category: 'Energy', tier: 1, needs: { coal: 6 }, produces: { energy: 40 }, pollution: 6, unlock: 300, build: 1200, prereq: ['coal-mine'], branch: 'fossil' }),
  B('transformer-station', { chain: 'other', category: 'Infrastructure', tier: 1, transformer: true, unlock: 250, build: 800, prereq: ['anyEnergy'] }),
  B('gas-drilling-rig', { chain: 'gas', category: 'Extraction', tier: 1, needs: { energy: 6 }, produces: { gas: 12 }, pollution: 2, unlock: 400, build: 1400, prereq: ['oil-pumpjack', 'anyEnergy'], branch: 'fossil' }),
  B('loading-warehouse', { chain: 'other', category: 'Storage', tier: 1, needs: { energy: 2 }, storage: 1000, pollution: 2, unlock: 200, build: 500, prereq: ['warehouse'] }),
  // Tier 2
  B('solar-farm', { chain: 'renewable', category: 'Energy', tier: 2, produces: { energy: 26 }, unlock: 900, build: 2000, prereq: ['solar-park', 'transformer-station'], branch: 'clean', stopsIn: 'snow' }),
  B('power-station', { chain: 'coal', category: 'Energy', tier: 2, needs: { coal: 40 }, produces: { energy: 200 }, pollution: 10, unlock: 900, build: 3200, prereq: ['coal-mine', 'powerplant'], branch: 'fossil' }),
  B('oil-drilling-rig', { chain: 'oil', category: 'Extraction', tier: 2, needs: { energy: 15 }, produces: { oil: 40 }, pollution: 5, unlock: 1000, build: 3000, prereq: ['oil-pumpjack', 'transformer-station'], branch: 'fossil' }),
  B('oil-refinery', { chain: 'oil', category: 'Processing', tier: 2, needs: { energy: 20, oil: 30 }, produces: { fuel: 25 }, pollution: 9, unlock: 1000, build: 2800, prereq: ['oil-drilling-rig', 'transformer-station'], branch: 'fossil' }),
  B('excavator', { category: 'Extraction', tier: 2, excavator: true, pollution: 2, unlock: 300, build: 700, prereq: ['coal-mine'] }),
  B('scrubbers', { chain: 'other', category: 'Environment', tier: 2, needs: { energy: 12 }, scrub: 0.4, smog: 0.8, unlock: 700, build: 1500, prereq: ['anyPolluting'] }),
  B('scrubber-dry', { chain: 'other', category: 'Environment', tier: 2, needs: { energy: 6 }, scrub: 0.2, smog: 0.5, unlock: 300, build: 800, prereq: ['anyPolluting'] }),
  B('uranium-mine', { chain: 'uranium', category: 'Extraction', tier: 2, needs: { energy: 10 }, produces: { uraniumOre: 8 }, pollution: 1.5, unlock: 1200, build: 3200, prereq: ['coal-mine', 'transformer-station'], branch: 'nuclear' }),
  B('truck', { kind: 'vehicle', category: 'Vehicle', tier: 2, pollution: 2, unlock: 250, build: 750, prereq: ['oil-refinery', 'warehouse'] }),
  B('tanker-truck', { kind: 'vehicle', category: 'Vehicle', tier: 2, pollution: 2, unlock: 400, build: 1000, prereq: ['oil-refinery', 'loading-warehouse'] }),
  B('semi-truck', { kind: 'vehicle', category: 'Vehicle', tier: 2, pollution: 2, unlock: 600, build: 1600, prereq: ['oil-refinery', 'loading-warehouse'] }),
  // Tier 3
  B('factory', { chain: 'goods', category: 'Processing', tier: 3, needs: { energy: 20, coal: 10 }, produces: { goods: 6 }, pollution: 7, unlock: 1500, build: 4200, prereq: ['powerplant', 'coal-mine', 'oil-refinery'] }),
  B('uranium-enrichment-plant', { chain: 'uranium', category: 'Processing', tier: 3, needs: { energy: 20, uraniumOre: 8 }, produces: { reactorFuel: 1 }, pollution: 1, unlock: 2500, build: 4000, prereq: ['uranium-mine', 'transformer-station'], branch: 'nuclear' }),
  // Tier 4
  B('nuclear-plant', { chain: 'uranium', category: 'Energy', tier: 4, needs: { reactorFuel: 1 }, produces: { energy: 240, spentFuel: 1 }, pollution: 0.2, unlock: 5000, build: 8000, prereq: ['uranium-enrichment-plant', 'transformer-station'], branch: 'nuclear' }),
  // Decorations: random map elements, not technologies.
  B('forest', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('lake', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('tree-field', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('bush-field', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  // Big forests (100 / 200 m) and road traffic: decorations too, placed and moved by the settlement map
  // (spec/buildings-and-tech-tree.md#települések-és-utak), not scattered by the DecorMap.
  B('forest-100', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('forest-200', { kind: 'decoration', category: 'Decoration', tier: 0 }),
  // Hills (500 m) and mountains (1 000 m): placed by the settlement map too, one per 2 000 m block.
  ...['hill-500-a', 'hill-500-b', 'mountain-1000-a', 'mountain-1000-b']
    .map((slug) => B(slug, { kind: 'decoration', category: 'Decoration', tier: 0 })),
  ...['car-sedan', 'car-hatchback', 'car-suv', 'car-pickup', 'car-van', 'bus-city', 'bus-coach',
    'plane-small', 'plane-medium', 'plane-large']
    .map((slug) => B(slug, { kind: 'decoration', category: 'Decoration', tier: 0 })),
  // Settlements and roads (spec/buildings-and-tech-tree.md#települések-és-utak): map elements spawned from the seed,
  // never built, sold or unlocked by the player.
  ...['village', 'town'].flatMap((k) => [50, 100].flatMap((s) => ['a', 'b'].map((v) =>
    B(`${k}-${s}-${v}`, { kind: 'settlement', category: 'Settlement', tier: 0 })))),
  B('city-300-a', { kind: 'settlement', category: 'Settlement', tier: 0 }),
  B('city-300-b', { kind: 'settlement', category: 'Settlement', tier: 0 }),
  ...['road-straight', 'road-curve', 'road-t', 'road-cross', 'road-end'].map((slug) => B(slug, { kind: 'road', category: 'Road', tier: 0 })),
];

export const DEF = Object.fromEntries(BUILDINGS.map((b) => [b.slug, b]));
export const TECHS = BUILDINGS.filter((b) => b.kind === 'building' || b.kind === 'vehicle');
export const DECORATIONS = BUILDINGS.filter((b) => b.kind === 'decoration');

/**
 * Footprint of a building turned r quarter turns (approved 2026-12-06): an odd r swaps width and depth.
 * @param {string} slug @param {number} [r] 0..3 @returns {{ w: number, d: number }}
 */
export const footprintOf = (slug, r = 0) => (r % 2 ? { w: DEF[slug].d, d: DEF[slug].w } : { w: DEF[slug].w, d: DEF[slug].d });
/** Yaw of r quarter turns (radians, around the vertical axis; a positive r turns clockwise seen from above). */
export const yawOf = (r = 0) => -r * Math.PI / 2;

/** Buildings that turn on the 'anyEnergy' prerequisite. */
export const ENERGY_PRODUCERS = TECHS.filter((b) => b.produces.energy).map((b) => b.slug);
/** Buildings that turn on the 'anyPolluting' prerequisite. */
export const POLLUTERS = TECHS.filter((b) => b.pollution > 0).map((b) => b.slug);

/** Checks the table at start-up so a typo fails loudly. */
export function validateBuildings() {
  for (const b of BUILDINGS) {
    if (!b.w || !b.d) throw new Error(`footprint missing for ${b.slug}`);
    for (const p of b.prereq) {
      if (p !== 'anyEnergy' && p !== 'anyPolluting' && !DEF[p]) throw new Error(`${b.slug}: unknown prerequisite ${p}`);
    }
  }
}
