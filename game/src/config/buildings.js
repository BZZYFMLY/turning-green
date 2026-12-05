// @ts-check
// Every model of the game as data. Source of truth: spec/buildings-and-tech-tree.md
// (Épületek, Technológiafeloldási és építési költségek, Ágak közötti szakosodás).
// Rates are units per (real, running) minute; pollution is points per minute.
import footprints from './footprints.js';

/**
 * @typedef {object} BuildingDef
 * @property {string} slug
 * @property {string} name            English UI name
 * @property {'building'|'vehicle'|'decoration'} kind
 * @property {string} category        production class shown on the cards
 * @property {number} tier
 * @property {Record<string, number>} needs     inputs per minute (energy included)
 * @property {Record<string, number>} produces  outputs per minute
 * @property {number} pollution
 * @property {number} unlock          one-time tech price ($); 0 = free
 * @property {number} build           price per placed instance ($)
 * @property {string[]} prereq        slugs, or the tokens 'anyEnergy' / 'anyPolluting'
 * @property {'fossil'|'clean'|'nuclear'|null} branch
 * @property {number} [storage]       warehouse capacity
 * @property {number} [scrub]         scrubber reduction of neighbours (0..1)
 * @property {boolean} [transformer]
 * @property {boolean} [excavator]
 * @property {string} effect          short text for cards and the wiki
 * @property {number} w               footprint in cells (x)
 * @property {number} d               footprint in cells (z)
 * @property {number} h               model height (m)
 */

const B = (slug, o) => ({
  slug, kind: 'building', needs: {}, produces: {}, pollution: 0, unlock: 0, build: 0, prereq: [], branch: null, effect: '', ...o,
  ...footprints.models[slug],
});

/** @type {BuildingDef[]} */
export const BUILDINGS = [
  // Tier 0
  B('coal-mine', { name: 'Coal Mine', category: 'Extraction', tier: 0, needs: { energy: 5 }, produces: { coal: 10 }, pollution: 3, build: 500, branch: 'fossil' }),
  B('oil-pumpjack', { name: 'Oil Pumpjack', category: 'Extraction', tier: 0, needs: { energy: 3 }, produces: { oil: 8 }, pollution: 3, build: 650, branch: 'fossil' }),
  B('warehouse', { name: 'Warehouse', category: 'Storage', tier: 0, needs: { energy: 2 }, storage: 500, build: 200, effect: '+500 storage' }),
  // Tier 1
  B('wind-turbine', { name: 'Wind Turbine', category: 'Energy', tier: 1, produces: { energy: 12 }, build: 900, branch: 'clean' }),
  B('solar-park', { name: 'Solar Park', category: 'Energy', tier: 1, produces: { energy: 15 }, build: 1000, branch: 'clean' }),
  B('powerplant', { name: 'Power Plant', category: 'Energy', tier: 1, needs: { coal: 10 }, produces: { energy: 40 }, pollution: 6, unlock: 300, build: 1200, prereq: ['coal-mine'], branch: 'fossil' }),
  B('transformer-station', { name: 'Transformer', category: 'Infrastructure', tier: 1, transformer: true, unlock: 250, build: 800, prereq: ['anyEnergy'], effect: 'Removes the 10% energy loss' }),
  B('gas-drilling-rig', { name: 'Gas Drilling Rig', category: 'Extraction', tier: 1, needs: { energy: 6 }, produces: { gas: 12 }, pollution: 2, unlock: 400, build: 1400, prereq: ['oil-pumpjack', 'anyEnergy'], branch: 'fossil' }),
  B('loading-warehouse', { name: 'Loading Warehouse', category: 'Storage', tier: 1, needs: { energy: 2 }, storage: 1000, unlock: 200, build: 500, prereq: ['warehouse'], effect: '+1000 storage' }),
  // Tier 2
  B('solar-farm', { name: 'Solar Farm', category: 'Energy', tier: 2, produces: { energy: 30 }, unlock: 900, build: 2000, prereq: ['solar-park', 'transformer-station'], branch: 'clean' }),
  B('power-station', { name: 'Thermal Power Station', category: 'Energy', tier: 2, needs: { coal: 40 }, produces: { energy: 200 }, pollution: 10, unlock: 900, build: 3200, prereq: ['coal-mine', 'powerplant'], branch: 'fossil' }),
  B('oil-drilling-rig', { name: 'Oil Drilling Rig', category: 'Extraction', tier: 2, needs: { energy: 15 }, produces: { oil: 40 }, pollution: 5, unlock: 1000, build: 3000, prereq: ['oil-pumpjack', 'transformer-station'], branch: 'fossil' }),
  B('oil-refinery', { name: 'Oil Refinery', category: 'Processing', tier: 2, needs: { energy: 20, oil: 30 }, produces: { fuel: 25 }, pollution: 9, unlock: 1000, build: 2800, prereq: ['oil-drilling-rig', 'transformer-station'], branch: 'fossil' }),
  B('excavator', { name: 'Excavator', category: 'Extraction', tier: 2, excavator: true, pollution: 2, unlock: 300, build: 700, prereq: ['coal-mine'], effect: 'Stands on a coal or uranium mine: +50% output (1 per mine)' }),
  B('scrubbers', { name: 'Wet Scrubber', category: 'Environment', tier: 2, needs: { energy: 12 }, scrub: 0.8, unlock: 700, build: 1500, prereq: ['anyPolluting'], effect: '-80% pollution of neighbours' }),
  B('scrubber-dry', { name: 'Dry Scrubber', category: 'Environment', tier: 2, needs: { energy: 6 }, scrub: 0.5, unlock: 700, build: 1500, prereq: ['anyPolluting'], effect: '-50% pollution of neighbours' }),
  B('uranium-mine', { name: 'Uranium Mine', category: 'Extraction', tier: 2, needs: { energy: 10 }, produces: { uraniumOre: 8 }, pollution: 4, unlock: 1800, build: 4800, prereq: ['coal-mine', 'transformer-station'], branch: 'nuclear' }),
  B('truck', { name: 'Truck', kind: 'vehicle', category: 'Vehicle', tier: 2, unlock: 250, build: 750, prereq: ['oil-refinery', 'warehouse'], effect: 'Stands at a warehouse: +1% sell price (max +10% for all vehicles)' }),
  B('tanker-truck', { name: 'Tanker Truck', kind: 'vehicle', category: 'Vehicle', tier: 2, unlock: 400, build: 1000, prereq: ['oil-refinery', 'loading-warehouse'], effect: 'Stands at a warehouse: +1% sell price (max +10% for all vehicles)' }),
  B('semi-truck', { name: 'Semi Truck', kind: 'vehicle', category: 'Vehicle', tier: 2, unlock: 600, build: 1600, prereq: ['oil-refinery', 'loading-warehouse'], effect: 'Backs into the open bay of a loading warehouse: +1% sell price (max +10%)' }),
  // Tier 3
  B('factory', { name: 'Factory', category: 'Processing', tier: 3, needs: { energy: 20, coal: 10 }, produces: { goods: 6 }, pollution: 7, unlock: 1500, build: 4200, prereq: ['powerplant', 'coal-mine', 'oil-refinery'] }),
  B('uranium-enrichment-plant', { name: 'Uranium Enrichment Plant', category: 'Processing', tier: 3, needs: { energy: 20, uraniumOre: 8 }, produces: { reactorFuel: 1 }, pollution: 1, unlock: 4000, build: 10000, prereq: ['uranium-mine', 'transformer-station'], branch: 'nuclear' }),
  // Tier 4
  B('nuclear-plant', { name: 'Nuclear Power Plant', category: 'Energy', tier: 4, needs: { reactorFuel: 1 }, produces: { energy: 200, spentFuel: 1 }, pollution: 0.2, unlock: 8000, build: 20000, prereq: ['uranium-enrichment-plant', 'transformer-station'], branch: 'nuclear' }),
  // Decorations: random map elements, not technologies.
  B('forest', { name: 'Forest', kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('lake', { name: 'Lake', kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('tree-field', { name: 'Tree Field', kind: 'decoration', category: 'Decoration', tier: 0 }),
  B('bush-field', { name: 'Bush Field', kind: 'decoration', category: 'Decoration', tier: 0 }),
];

export const DEF = Object.fromEntries(BUILDINGS.map((b) => [b.slug, b]));
export const TECHS = BUILDINGS.filter((b) => b.kind !== 'decoration');
export const DECORATIONS = BUILDINGS.filter((b) => b.kind === 'decoration');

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
