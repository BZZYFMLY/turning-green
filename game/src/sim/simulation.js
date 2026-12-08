// @ts-check
// Renderer-independent game logic. No Phaser or Three.js imports: runs in Node too (scripts/simulate.js).
// Rules: spec/game-dilemma.md, spec/buildings-and-tech-tree.md, spec/economy.md, spec/dashboard.md (Eladás).
import { BUILDINGS, DEF, TECHS, ENERGY_PRODUCERS, POLLUTERS, validateBuildings, footprintOf } from '../config/buildings.js';
import { PRODUCTS, PRODUCT, SELLABLE, spaceOf } from '../config/products.js';
import { BALANCE } from '../config/balance.js';
import { DecorMap } from './decor.js';
import { SettlementMap } from './settlements.js';
import { IndustryRoads } from './industry.js';
import { HOST_SLOTS, ATTACH_KIND, isAttachment } from '../config/attachments.js';
import { Emitter } from './events.js';
import { weatherAt } from './weather.js';

export const SAVE_VERSION = 1;

/**
 * Events of the Simulation (subscribe with `sim.on(name, fn)`):
 *   build    { unit, removedDecorations }   a building or attachment was placed
 *   destroy  { unit, refund }               a unit was removed
 *   unlock   { slug }                       a technology was unlocked
 *   sell     { product, sold, income }      (sellAll sends one per product sold)
 *   dispose  { product, removed, cost }     spent fuel taken away for a fee
 *   toggle   { unit }                       a building's production was switched off or on
 *   shutdown { units }                      the stored energy ran out: these consumers were switched off (energy rule)
 *   debug    {}                             values were set directly (debug panel, rule checks)
 *   gameover { day, co2 }                   lethal CO2 was reached (once)
 */
export const SIM_EVENTS = /** @type {const} */ (['build', 'destroy', 'unlock', 'sell', 'dispose', 'toggle', 'shutdown', 'debug', 'gameover']);
/** CO2 points that end the game (the carbon budget). */
export const CO2_BUDGET = BALANCE.co2Full * BALANCE.co2Lethal / 100;
/** @typedef {(typeof SIM_EVENTS)[number]} SimEvent */

/**
 * @typedef {{ id: number, slug: string, i: number, j: number, r?: number, off?: boolean, offBy?: 'energy', paid: number, starter?: boolean, host?: number, slot?: string }} PlacedBuilding
 *   off: production switched off (no input, output, energy use or emission); missing = on
 *   offBy: 'energy' when the energy rule switched it off (the stored energy ran out), missing when the player did
 *   host/slot: attachments (excavator, vehicles) stand on a place of their host building and take no cells
 *   r: quarter turns 1..3 (missing = 0, not turned); an odd r swaps the footprint's width and depth
 * @typedef {object} GameState
 * @property {number} version
 * @property {number} seed
 * @property {number} money
 * @property {Record<string, number>} stock
 * @property {number} co2
 * @property {number} elapsed            running game time (s)
 * @property {string[]} unlocked
 * @property {PlacedBuilding[]} buildings
 * @property {string[]} cleared          ids of decorations built over
 * @property {Record<string, number>} reserves  operating reserve per product (minutes)
 * @property {number[]} fogBuckets
 * @property {number} fogIndex
 * @property {number} fogAcc
 * @property {number} nextId
 * @property {Record<string, number>} market   recently sold amount per product (saturation, decays over time)
 * @property {number} cleanBuilt         clean buildings ever built (their price falls with it)
 * @property {number} carbonFees         $ paid in carbon fees so far
 */

/** @returns {GameState} */
export function newGameState(seed = (Math.random() * 2 ** 31) | 0) {
  const stock = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
  Object.assign(stock, BALANCE.startStock);
  return {
    version: SAVE_VERSION,
    seed,
    money: BALANCE.startMoney,
    stock,
    co2: 0,
    elapsed: 0,
    // Techs without an unlock price and without prerequisites are available from the start.
    unlocked: TECHS.filter((t) => t.unlock === 0 && t.prereq.length === 0).map((t) => t.slug),
    // A new save starts with an oil pumpjack and a small warehouse (spec/buildings-and-tech-tree.md#kezdőállapot).
    buildings: [
      { id: 1, slug: 'oil-pumpjack', i: 0, j: -1, paid: 0, starter: true },
      { id: 2, slug: 'warehouse', i: 3, j: -3, paid: 0, starter: true },
    ],
    cleared: [],
    reserves: Object.fromEntries(PRODUCTS.filter((p) => p.sellable).map((p) => [p.key, BALANCE.reserveMinutesDefault])),
    fogBuckets: new Array(BALANCE.fogWindowBuckets).fill(0),
    fogIndex: 0,
    fogAcc: 0,
    nextId: 3,
    market: Object.fromEntries(PRODUCTS.map((p) => [p.key, 0])),
    cleanBuilt: 0,
    carbonFees: 0,
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);

/**
 * Checks and upgrades a save (from localStorage or an older version). Works on a copy; the input is not changed.
 * Throws on a save that cannot be used (not an object, newer version, broken core fields); drops broken entries.
 * @returns {GameState}
 */
export function migrateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('invalid save');
  if (isNum(input.version) && input.version > SAVE_VERSION) throw new Error(`save version ${input.version} is newer than the game`);
  const s = structuredClone(input);
  const fresh = newGameState(isInt(s.seed) ? s.seed : undefined);
  for (const k of Object.keys(fresh)) if (s[k] === undefined) s[k] = fresh[k];
  for (const k of ['money', 'co2', 'elapsed', 'fogAcc']) if (!isNum(s[k]) || s[k] < 0) throw new Error(`invalid save: ${k}`);
  if (!Array.isArray(s.buildings)) throw new Error('invalid save: buildings');

  if (!s.stock || typeof s.stock !== 'object') s.stock = fresh.stock;
  for (const p of PRODUCTS) if (!isNum(s.stock[p.key]) || s.stock[p.key] < 0) s.stock[p.key] = 0;
  if (!s.market || typeof s.market !== 'object') s.market = fresh.market;
  for (const p of PRODUCTS) if (!isNum(s.market[p.key]) || s.market[p.key] < 0) s.market[p.key] = 0;
  if (!isNum(s.cleanBuilt) || s.cleanBuilt < 0) s.cleanBuilt = 0;
  if (!isNum(s.carbonFees) || s.carbonFees < 0) s.carbonFees = 0;
  if (!s.reserves || typeof s.reserves !== 'object') s.reserves = fresh.reserves;
  for (const [k, v] of Object.entries(fresh.reserves)) if (!isNum(s.reserves[k])) s.reserves[k] = v;
  s.unlocked = Array.isArray(s.unlocked) ? [...new Set(s.unlocked.filter((x) => typeof x === 'string' && DEF[x]))] : fresh.unlocked;
  s.cleared = Array.isArray(s.cleared) ? s.cleared.filter((x) => typeof x === 'string') : [];
  if (!Array.isArray(s.fogBuckets) || s.fogBuckets.length !== BALANCE.fogWindowBuckets || !s.fogBuckets.every(isNum)) {
    s.fogBuckets = fresh.fogBuckets;
  }
  if (!isInt(s.fogIndex) || s.fogIndex < 0 || s.fogIndex >= BALANCE.fogWindowBuckets) s.fogIndex = 0;

  // Buildings: a known slug, whole-cell position, a unique id.
  const seen = new Set();
  s.buildings = s.buildings.filter((b) => b && typeof b === 'object' && DEF[b.slug] && isInt(b.id) && b.id > 0 && !seen.has(b.id) &&
    isInt(b.i) && isInt(b.j) && (seen.add(b.id), true));
  for (const b of s.buildings) {
    if (!isNum(b.paid) || b.paid < 0) b.paid = 0;
    // Rotation: 1..3 quarter turns on buildings only; anything else is not turned (and not stored).
    if (!([1, 2, 3].includes(b.r)) || isAttachment(b.slug)) delete b.r;
    if (b.off !== true) delete b.off;
    if (!b.off || b.offBy !== 'energy') delete b.offBy;
  }
  // Excavators and vehicles stand on a host now: older free-standing ones are removed with a full refund.
  const ids = new Set(s.buildings.map((b) => b.id));
  s.buildings = s.buildings.filter((b) => {
    if (!isAttachment(b.slug) || (b.host && ids.has(b.host))) return true;
    s.money += b.paid;
    return false;
  });
  const maxId = s.buildings.reduce((m, b) => Math.max(m, b.id), 0);
  if (!isInt(s.nextId) || s.nextId <= maxId) s.nextId = maxId + 1;
  s.version = SAVE_VERSION;
  return s;
}

const rectsOverlap = (a, b) => a.i < b.i + b.w && b.i < a.i + a.w && a.j < b.j + b.d && b.j < a.j + a.d;
/** Free cells between two rectangles, counted like a king's move (a corner-to-corner gap counts too); 0 = touching. */
const rectsGap = (a, b) => Math.max(0, b.i - (a.i + a.w), a.i - (b.i + b.w), b.j - (a.j + a.d), a.j - (b.j + b.d));

/** Runtime view of a placed building (not saved). Outside the Simulation it is read-only. */
export class Unit {
  /** @param {PlacedBuilding} p */
  constructor(p) {
    this.p = p;
    this.def = DEF[p.slug];
    this.ratio = 1;          // 0..1 share of full production this step
    this.status = 'ok';      // ok | noInput | lowInput | noMine | spentFull | off | energyOff | rain | snow
    this.scrub = 0;          // CO2 reduction from neighbouring scrubbers (0..cap)
    this.smogScrub = 0;      // smog (fog, smoke) reduction from neighbouring scrubbers (0..cap)
    this.scrubbers = [];     // neighbouring scrubber units
    this.mine = null;        // excavator: the mine it stands on
    this.excavator = null;   // mine: the excavator standing on it
    this.host = null;        // attachment: the building it stands on
    this.attachments = [];   // host: units standing on it
    this.emission = 0;       // pollution points per minute after reductions
  }
  get id() { return this.p.id; }
  get slug() { return this.p.slug; }
  get attached() { return isAttachment(this.p.slug); }
  /** Production switched off by the player. */
  get off() { return this.p.off === true; }
  /** Can the player switch it off? Everything but vehicles (they produce nothing). */
  get switchable() { return this.def.kind === 'building'; }
  /** Quarter turns (0..3); attachments follow their host's place. */
  get rot() { return this.p.r ?? 0; }
  /** Footprint size in cells after the rotation (attachments: the model's own size, for effects). */
  get size() { return footprintOf(this.p.slug, this.rot); }
  /** Grid cells taken; attachments take none. */
  get rect() { const s = this.size; return { i: this.p.i, j: this.p.j, w: this.attached ? 0 : s.w, d: this.attached ? 0 : s.d }; }
  get center() { const s = this.size; return { x: this.p.i + s.w / 2, z: this.p.j + s.d / 2 }; }
}

/**
 * The rules engine. Ownership: `state` is the saved data and is changed only by the methods of this class
 * (game actions, `step`, and `debugSet` for the local debug panel); the UI reads it through the queries below.
 * Runtime-only values (`units`, `rates`, timers) are rebuilt from `state` on load.
 */
export class Simulation {
  /** @param {GameState} state */
  constructor(state) {
    validateBuildings();
    this.state = migrateState(state);
    // Settlements and roads come from the seed; one never spawns on a building of an older save, and the map's
    // decorations leave their cells free (spec/buildings-and-tech-tree.md#települések-és-utak).
    this.settlements = new SettlementMap(this.state.seed, (i, j, w, d) => this.state.buildings.some((p) => {
      if (isAttachment(p.slug)) return false;
      const s = footprintOf(p.slug, p.r);
      return i < p.i + s.w && p.i < i + w && j < p.j + s.d && p.j < j + d;
    }));
    this.decor = new DecorMap(this.state.seed, (i, j, w, d) => this.settlements.decorBlocked(i, j, w, d));
    this.cleared = new Set(this.state.cleared);
    // Decorations under a building (the map's decorations changed with the game version) are cleared free of charge.
    for (const p of this.state.buildings) {
      if (isAttachment(p.slug)) continue;
      const s = footprintOf(p.slug, p.r);
      for (const o of this.decorationsIn(p.i, p.j, s.w, s.d)) { this.cleared.add(o.id); this.state.cleared.push(o.id); }
    }
    /** @type {Unit[]} */
    this.units = this.state.buildings.map((p) => new Unit(p));
    /** @type {Map<number, Unit>} */
    this.byId = new Map(this.units.map((u) => [u.id, u]));
    // Industrial roads from the placed buildings (spec/buildings-and-tech-tree.md#települések-és-utak, "Ipari utak").
    // The terrain cost uses every decoration of the seed's map, built over or not, so earlier roads never move.
    this.industry = new IndustryRoads(this.settlements, (i, j, w, d) => {
      const out = [];
      for (const o of this.decor.inRect(i, j, w, d)) {
        for (let x = Math.max(i, o.i); x < Math.min(i + w, o.i + o.w); x++) {
          for (let z = Math.max(j, o.j); z < Math.min(j + d, o.j + o.d); z++) out.push((x - i) * d + (z - j));
        }
      }
      return out;
    });
    this.industry.rebuild(this.state.buildings);
    /** Paused by the player (pause/play button). */
    this.playerPaused = false;
    /** Game speed (1, 2 or 5); runtime only. */
    this.speed = 1;
    /** The game is over (lethal CO2). Set once; a loaded save that is already over starts ended. */
    this.ended = this.gameOver;
    this.acc = 0;
    /** Fog bucket of the current game time; derived from the saved time, so it survives a load. */
    this.lastBucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    /** @type {Emitter<SimEvent>} */
    this.events = new Emitter(SIM_EVENTS);
    /** per-minute rates of the last step: { produced, consumed, demand } per product */
    this.rates = this.emptyRates();
    /** Debug panel only: rain, snow or a clear sky (kind null) until the game time `until` (runtime only). */
    this.weatherOverride = null;
    /** Weather of the current step (calendar or override): what falls, its strength, the snow cover. */
    this.weatherNow = this.weatherAt(this.state.elapsed);
    this.relink();
  }

  emptyRates() {
    const z = () => Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
    return { produced: z(), consumed: z(), demand: z(), energyLoss: 0, emission: 0, carbonFee: 0 };
  }

  /**
   * Subscribes to one or more events (see SIM_EVENTS). @returns {() => void} unsubscribe
   * @param {SimEvent | SimEvent[]} types @param {(e: { type: SimEvent, [k: string]: any }) => void} fn
   */
  on(types, fn) { return this.events.on(types, fn); }
  /** @param {SimEvent} type @param {object} [data] */
  emit(type, data) { this.events.emit(type, data); }

  // ---------- pause ----------
  /** The logic stands still: paused by the player or the game is over. */
  get paused() { return this.playerPaused || this.ended; }
  setPaused(v) { if (!this.ended) this.playerPaused = !!v; }
  togglePause() { this.setPaused(!this.playerPaused); }

  // ---------- queries ----------
  get money() { return this.state.money; }
  /** Amount of a product in the central stock. */
  stock(key) { return this.state.stock[key] ?? 0; }
  /** Operating reserve of a product (minutes). */
  reserve(key) { return this.state.reserves[key] ?? 0; }
  get day() { return Math.floor(this.state.elapsed / BALANCE.secondsPerDay); }
  /** The single CO2 score shown on the HUD, in percent; at BALANCE.co2Lethal the game is over. */
  get co2Percent() { return (this.state.co2 / BALANCE.co2Full) * 100; }
  setCo2Percent(pct) { this.state.co2 = Math.max(0, pct) / 100 * BALANCE.co2Full; }
  get gameOver() { return this.co2Percent >= BALANCE.co2Lethal; }
  unit(id) { return this.byId.get(id) ?? null; }
  /** Placed units of a type. */
  unitsOf(slug) { return this.units.filter((u) => u.slug === slug); }
  count(slug) { return this.unitsOf(slug).length; }
  hasTransformer() { return this.links.transformer; }
  /** Unlocked technologies (a copy). */
  unlockedList() { return [...this.state.unlocked]; }

  capacity() { return this.links.capacity; }
  /** Storage places taken (spent fuel takes several places per unit). */
  used() { return PRODUCTS.reduce((s, p) => s + this.state.stock[p.key] * spaceOf(p.key), 0); }

  vehicleBonus() {
    const n = this.units.filter((u) => u.def.kind === 'vehicle').length;
    return Math.min(BALANCE.vehicleBonusMax, n * BALANCE.vehicleBonusEach);
  }
  /** Units of a product whose sale within the recovery time halves its price (J2). */
  marketDepth(product) { return BALANCE.marketDepth * (BALANCE.marketDepthMul[product] ?? 1) / Math.max(1, PRODUCT[product].price); }
  /** How much of the full price a product sells for now (1 = full, 0.5 = half), after recent sales (J2). */
  priceFactor(product) { return 1 / (1 + (this.state.market[product] ?? 0) / this.marketDepth(product)); }
  /** Price of the next unit now (vehicle bonus and market saturation included). */
  sellPrice(product) { return PRODUCT[product].price * (1 + this.vehicleBonus()) * this.priceFactor(product); }
  /**
   * Income of selling n units now: every unit sold pushes the price down a little, so it is the integral of the
   * price over the sale (selling in several small parts gives the same as at once).
   */
  saleIncome(product, n) {
    const K = this.marketDepth(product), m = this.state.market[product] ?? 0;
    return PRODUCT[product].price * (1 + this.vehicleBonus()) * K * Math.log((K + m + n) / (K + m));
  }
  /** Carbon fee per CO2 point now ($), growing every game day (J6). */
  get carbonFee() { return Math.min(BALANCE.carbonFeeMax, BALANCE.carbonFeePerDay * this.state.elapsed / BALANCE.secondsPerDay); }
  /** Price factor of clean buildings: cheaper with every game day and every clean building built (J4). */
  get greenFactor() {
    const days = this.state.elapsed / BALANCE.secondsPerDay;
    return Math.max(BALANCE.greenFloor, BALANCE.greenPerDay ** days * BALANCE.greenPerBuild ** this.state.cleanBuilt);
  }
  /** CO2 points left before the game ends. */
  get co2Left() { return Math.max(0, CO2_BUDGET - this.state.co2); }
  /** Game days until the CO2 reaches the lethal level at the current emission (Infinity without emission) (J1). */
  daysToLethal(emissionPerMin = this.rates.emission) {
    return emissionPerMin > 1e-9 ? this.co2Left / emissionPerMin / (BALANCE.secondsPerDay / 60) : Infinity;
  }

  /** The branch with strictly the most branch buildings (the starting buildings excluded), or null on a tie. */
  specialization() {
    const n = { fossil: 0, clean: 0, nuclear: 0 };
    for (const u of this.units) if (u.def.branch && !u.p.starter) n[u.def.branch]++;
    const sorted = Object.entries(n).sort((a, b) => b[1] - a[1]);
    return sorted[0][1] > 0 && sorted[0][1] > sorted[1][1] ? sorted[0][0] : null;
  }
  buildPrice(slug) {
    const def = DEF[slug];
    const discount = def.branch && def.branch === this.specialization() ? BALANCE.specializationDiscount : 0;
    const green = def.branch === 'clean' ? this.greenFactor : 1;
    return Math.round(def.build * (1 - discount) * green);
  }

  isUnlocked(slug) { return this.state.unlocked.includes(slug); }
  prereqMet(slug) {
    return DEF[slug].prereq.every((p) =>
      p === 'anyEnergy' ? ENERGY_PRODUCERS.some((s) => this.isUnlocked(s))
        : p === 'anyPolluting' ? POLLUTERS.some((s) => this.isUnlocked(s))
          : this.isUnlocked(p));
  }
  canUnlock(slug) {
    if (this.isUnlocked(slug)) return { ok: false, reason: 'alreadyUnlocked' };
    if (!this.prereqMet(slug)) return { ok: false, reason: 'prereq' };
    if (this.state.money < DEF[slug].unlock) return { ok: false, reason: 'noMoney' };
    return { ok: true };
  }

  /** Full demand per minute of a product (all buildings at 100%). */
  demandPerMinute(product) { return this.links.demand[product] ?? 0; }
  reserveAmount(product) { return (this.state.reserves[product] ?? 0) * this.demandPerMinute(product); }
  sellable(product) { return Math.max(0, Math.floor(this.state.stock[product] - this.reserveAmount(product))); }

  /** Pollution points of the last 5 game days, normalised to 0..1 (fog level). */
  fogLevel() {
    const e5 = this.state.fogBuckets.reduce((a, b) => a + b, 0) + this.state.fogAcc;
    return Math.min(1, e5 / BALANCE.fogReference);
  }

  /** Energy balance per minute: production after loss minus full demand. */
  energyBalance() { return this.rates.produced.energy - this.rates.demand.energy; }

  // ---------- placement ----------
  occupiedBy(i, j, w = 1, d = 1) {
    const r = { i, j, w, d };
    return this.units.filter((u) => rectsOverlap(u.rect, r));
  }
  /** Buildings closer than the required gap to a rectangle (attachments take no cells and never count). */
  tooCloseTo(i, j, w, d) {
    const r = { i, j, w, d };
    return this.units.filter((u) => !u.attached && rectsGap(u.rect, r) < BALANCE.buildingGap);
  }
  decorationsIn(i, j, w, d) {
    return this.decor.inRect(i, j, w, d).filter((o) => !this.cleared.has(o.id));
  }

  /** Cells of the rectangle covered by a not-yet-cleared decoration. */
  decoratedCells(i, j, w, d) {
    let n = 0;
    for (const o of this.decorationsIn(i, j, w, d)) {
      const x0 = Math.max(i, o.i), x1 = Math.min(i + w, o.i + o.w);
      const z0 = Math.max(j, o.j), z1 = Math.min(j + d, o.j + o.d);
      n += Math.max(0, x1 - x0) * Math.max(0, z1 - z0);
    }
    return n;
  }

  /** reason and warning are codes (texts in src/i18n/texts.js under reasons). r: quarter turns (0..3).
   * @returns {{ ok: boolean, reason?: string, price: number, fine: number, total: number, warning?: string }} */
  canPlace(slug, i, j, r = 0) {
    const size = footprintOf(slug, r);
    if (isAttachment(slug)) return { ok: false, reason: 'needsHost', price: this.buildPrice(slug), fine: 0, total: this.buildPrice(slug) };
    const price = this.buildPrice(slug);
    const fine = this.decoratedCells(i, j, size.w, size.d) * BALANCE.decorationFine;
    const total = price + fine;
    const res = { ok: true, price, fine, total };
    if (!this.isUnlocked(slug)) return { ...res, ok: false, reason: 'notUnlocked' };
    if (this.occupiedBy(i, j, size.w, size.d).length) return { ...res, ok: false, reason: 'occupied' };
    if (this.settlements.blockedRect(i, j, size.w, size.d) || this.industry.blockedRect(i, j, size.w, size.d)) return { ...res, ok: false, reason: 'settlement' };
    if (this.tooCloseTo(i, j, size.w, size.d).length) return { ...res, ok: false, reason: 'tooClose' };
    if (this.state.money < total) return { ...res, ok: false, reason: 'noMoney' };
    return res;
  }

  /** First free place for an attachment on a host, or null. */
  freeSlot(host, slug) {
    const kind = ATTACH_KIND[slug];
    const used = new Set(host.attachments.map((a) => a.p.slot));
    return (HOST_SLOTS[host.p.slug] ?? []).find((s) => s.kind === kind && !used.has(s.id)) ?? null;
  }

  /**
   * Can an attachment (excavator, vehicle) be put on this host? reason is a code (see canPlace).
   * @returns {{ ok: boolean, reason?: string, price: number, fine: number, total: number, host?: Unit, slot?: (typeof HOST_SLOTS)[string][number] }}
   */
  canAttach(slug, hostId) {
    const price = this.buildPrice(slug);
    const res = { ok: true, price, fine: 0, total: price };
    const host = hostId ? this.unit(hostId) : null;
    if (!this.isUnlocked(slug)) return { ...res, ok: false, reason: 'notUnlocked' };
    if (!host || host.attached || !(HOST_SLOTS[host.p.slug] ?? []).some((s) => s.kind === ATTACH_KIND[slug])) return { ...res, ok: false, reason: 'needsHost' };
    const slot = this.freeSlot(host, slug);
    if (!slot) return { ...res, ok: false, reason: 'slotTaken' };
    if (this.state.money < price) return { ...res, ok: false, reason: 'noMoney' };
    return { ...res, host, slot };
  }

  /** @param {{ host?: number, r?: number }} [opts] attachments need the host id; r: quarter turns of a building (0..3) */
  build(slug, i, j, opts = {}) {
    if (isAttachment(slug)) {
      const chk = this.canAttach(slug, opts.host);
      if (!chk.ok) return { ok: false, reason: chk.reason };
      this.state.money -= chk.total;
      const p = { id: this.state.nextId++, slug, i: chk.host.p.i, j: chk.host.p.j, paid: chk.total, host: chk.host.id, slot: chk.slot.id };
      const u = this.addUnit(p);
      this.emit('build', { unit: u, removedDecorations: [] });
      return { ok: true, unit: u };
    }
    const r = [1, 2, 3].includes(opts.r) ? opts.r : 0;
    const def = DEF[slug];
    const chk = this.canPlace(slug, i, j, r);
    if (!chk.ok) return { ok: false, reason: chk.reason };
    const size = footprintOf(slug, r);
    const removed = this.decorationsIn(i, j, size.w, size.d);
    for (const o of removed) { this.cleared.add(o.id); this.state.cleared.push(o.id); }
    this.state.money -= chk.total;
    /** @type {PlacedBuilding} */
    const p = { id: this.state.nextId++, slug, i, j, paid: chk.total };
    if (r) p.r = r;   // not turned: no field, so older saves and new ones look the same
    if (def.branch === 'clean') this.state.cleanBuilt++;
    const u = this.addUnit(p);
    this.industry.append(p);   // the newest building: only its own roads are routed
    this.emit('build', { unit: u, removedDecorations: removed });
    return { ok: true, unit: u };
  }

  /** @param {PlacedBuilding} p */
  addUnit(p) {
    this.state.buildings.push(p);
    const u = new Unit(p);
    this.units.push(u);
    this.byId.set(u.id, u);
    this.relink();
    return u;
  }

  /**
   * Stock above the capacity is lost (e.g. a warehouse was destroyed): every product loses the same share.
   * The spent fuel is the exception: it stays as it is (it is only taken away by hand), the rest gives way to it.
   */
  trimStock() {
    const used = this.used(), cap = this.capacity();
    if (used <= cap) return;
    const spent = this.state.stock.spentFuel * spaceOf('spentFuel');
    const others = used - spent;
    const k = others > 0 ? Math.max(0, cap - spent) / others : 1;
    for (const p of PRODUCTS) if (p.key !== 'spentFuel') this.state.stock[p.key] *= k;
  }

  destroy(id) {
    const u = this.unit(id);
    if (!u) return { ok: false };
    // What stands on it goes with it (each refunds half of its price, too).
    let extra = 0;
    for (const a of [...u.attachments]) extra += this.destroy(a.id).refund ?? 0;
    const refund = Math.floor(u.p.paid * BALANCE.destroyRefund);
    this.state.money += refund;
    this.units = this.units.filter((x) => x !== u);
    this.byId.delete(u.id);
    this.state.buildings = this.state.buildings.filter((p) => p !== u.p);
    if (!u.attached) this.industry.rebuild(this.state.buildings);
    this.relink();
    this.trimStock();
    this.emit('destroy', { unit: u, refund });
    return { ok: true, refund, refundAttached: extra };
  }

  unlock(slug) {
    const chk = this.canUnlock(slug);
    if (!chk.ok) return chk;
    this.state.money -= DEF[slug].unlock;
    this.state.unlocked.push(slug);
    this.emit('unlock', { slug });
    return { ok: true };
  }

  sell(product, amount) {
    const n = Math.min(Math.floor(amount), this.sellable(product));
    if (n <= 0) return { ok: false, sold: 0, income: 0 };
    const income = this.saleIncome(product, n);
    this.state.stock[product] -= n;
    this.state.market[product] = (this.state.market[product] ?? 0) + n;
    this.state.money += income;
    this.emit('sell', { product, sold: n, income });
    return { ok: true, sold: n, income };
  }

  /** Spent fuel the money is enough to have taken away. */
  disposable(product) {
    if (!PRODUCT[product]?.disposal) return 0;
    return Math.max(0, Math.min(Math.floor(this.state.stock[product]), Math.floor(this.state.money / BALANCE.spentFuelRemovalFee)));
  }

  /** Has spent fuel taken away by hand for BALANCE.spentFuelRemovalFee per unit (never automatic, never by SELL ALL). */
  dispose(product, amount) {
    const n = Math.min(Math.floor(amount), this.disposable(product));
    if (n <= 0) return { ok: false, removed: 0, cost: 0 };
    const cost = n * BALANCE.spentFuelRemovalFee;
    this.state.stock[product] -= n;
    this.state.money -= cost;
    this.emit('dispose', { product, removed: n, cost });
    return { ok: true, removed: n, cost };
  }

  /** Sells everything above the operating reserve of every product (spent fuel is not sold, it stays). */
  sellAll() {
    let sold = 0, income = 0;
    for (const p of SELLABLE) {
      const r = this.sell(p.key, Infinity);
      sold += r.sold; income += r.income;
    }
    return { ok: sold > 0, sold, income };
  }

  setReserve(product, minutes) {
    this.state.reserves[product] = Math.max(0, Math.min(60, Math.round(minutes)));
  }

  /** Switches a building's production off or on (info popup); an off building takes no input and emits nothing. */
  setOff(id, off) {
    const u = this.unit(id);
    if (!u || !u.switchable || u.off === !!off) return { ok: false };
    if (!off) {
      const chk = this.canSwitchOn(id);
      if (!chk.ok) return chk;
    }
    if (off) { u.p.off = true; delete u.p.offBy; } else { delete u.p.off; delete u.p.offBy; }
    this.relink();
    this.emit('toggle', { unit: u });
    return { ok: true };
  }

  /** Energy production per minute left over by the running consumers (after the loss, in the current weather). */
  get energySurplus() { return this.rates.produced.energy - this.links.demand.energy; }

  /**
   * Can a switched-off building be switched on? One the energy rule switched off only if it can be kept running:
   * the production surplus covers its need, or the stored energy covers the deficit for BALANCE.switchOnMinutes
   * (when the storage runs dry again, the energy rule switches it off again). One the player switched off can always
   * be switched on.
   * @returns {{ ok: boolean, reason?: string, need?: number, surplus?: number, deficit?: number, storedNeeded?: number }}
   */
  canSwitchOn(id) {
    const u = this.unit(id);
    if (!u || !u.off) return { ok: false };
    const need = u.def.needs.energy ?? 0;
    const surplus = this.energySurplus;
    const deficit = Math.max(0, need - Math.max(0, surplus));
    const storedNeeded = deficit * BALANCE.switchOnMinutes;
    if (u.p.offBy === 'energy' && deficit > 1e-9 && this.stock('energy') + 1e-9 < storedNeeded) {
      return { ok: false, reason: 'noEnergySurplus', need, surplus, deficit, storedNeeded };
    }
    return { ok: true, need, surplus, deficit, storedNeeded };
  }

  /**
   * Energy rule (approved 2026-12-06): when the stored energy runs out and the production cannot run every consumer,
   * as many consumers as possible stay on (the smallest needs first, older first on a tie) and the rest are switched
   * off. They stay off until the player switches them on again (see canSwitchOn). No production: every consumer stops.
   * @param {number} production energy per minute available (after the loss)
   * @returns {Unit[]} the consumers switched off
   */
  shutDownForEnergy(production) {
    const consumers = this.links.others.filter((u) => (u.def.needs.energy ?? 0) > 0)
      .sort((a, b) => a.def.needs.energy - b.def.needs.energy || a.id - b.id);
    let used = 0;
    const off = [];
    for (const u of consumers) {
      if (used + u.def.needs.energy <= production + 1e-9) used += u.def.needs.energy;
      else off.push(u);
    }
    for (const u of off) { u.p.off = true; u.p.offBy = 'energy'; }
    if (off.length) { this.relink(); this.emit('shutdown', { units: off }); }
    return off;
  }

  // ---------- weather (J10) ----------
  /** Weather at a game time: the calendar (sim/weather.js) unless the debug panel forces it. */
  weatherAt(t) {
    const cal = weatherAt(this.state.seed, t);
    const o = this.weatherOverride;
    if (!o || t >= o.until) return cal;
    return { kind: o.kind, strength: o.kind ? 1 : 0, snowCover: o.kind === 'snow' ? 1 : o.kind === 'rain' ? 0 : cal.snowCover, storm: o.storm };
  }
  /** Debug panel: rain, snow, a thunderstorm (rain with lightning) or a clear sky (null) for some seconds of game time. */
  forceWeather(kind, seconds = 120) {
    const storm = kind === 'storm';
    this.weatherOverride = { kind: storm ? 'rain' : kind, storm, until: this.state.elapsed + seconds };
    this.weatherNow = this.weatherAt(this.state.elapsed);
  }
  /** Share of its output a weather-dependent producer gives now (1 = all). */
  weatherFactor(def) {
    const w = this.weatherNow;
    if (def.stopsIn === 'rain') return 1 - (w.kind === 'rain' ? w.strength : 0);
    if (def.stopsIn === 'snow') return 1 - w.snowCover;
    return 1;
  }
  /**
   * The next change of the weather within `maxDays`: { kind, inDays } (kind null = it clears up).
   * Scans the calendar in quarter days, so it can be called once a second.
   */
  forecast(maxDays = 40) {
    const day = BALANCE.secondsPerDay, t0 = this.state.elapsed;
    const now = this.weatherAt(t0).kind;
    for (let t = t0 + day / 4; t < t0 + maxDays * day; t += day / 4) {
      const k = this.weatherAt(t).kind;
      if (k !== now) return { kind: k, inDays: (t - t0) / day };
    }
    return { kind: now, inDays: Infinity };
  }

  // ---------- emission forecast (J1) ----------
  /** CO2 reduction (0..cap) that a set of scrubbers gives a polluter's rectangle; `key` picks CO2 ('scrub') or 'smog'. */
  scrubOf(rect, scrubbers, key = 'scrub') {
    let remain = 1;
    for (const s of scrubbers) {
      if (!rectsOverlap(s.rect, rect) && rectsGap(s.rect, rect) <= BALANCE.scrubRange) remain *= 1 - s.def[key] * (s.ratio ?? 1);
    }
    return Math.min(BALANCE.scrubCap, 1 - remain);
  }
  /**
   * Change of the CO2 emission per minute if a building were placed here (placement hint): a polluter adds its
   * emission (after the scrubbers around it), a scrubber removes part of its neighbours' emission.
   */
  emissionDelta(slug, i, j, r = 0) {
    const def = DEF[slug];
    const size = footprintOf(slug, r);
    const rect = { i, j, w: size.w, d: size.d };
    const scrubbers = this.units.filter((u) => u.def.scrub && !u.off);
    let delta = 0;
    if (def.pollution > 0) delta += def.pollution * (1 - this.scrubOf(rect, scrubbers));
    if (def.scrub) {
      const extra = [...scrubbers, { rect, def, ratio: 1 }];
      for (const u of this.units) {
        if (u.def.pollution <= 0 || u.off) continue;
        const ur = (u.host ?? u).rect;
        delta -= u.def.pollution * u.ratio * (this.scrubOf(ur, extra) - this.scrubOf(ur, scrubbers));
      }
    }
    return delta;
  }

  /**
   * Local debug panel and the rule checks (scripts/simulate.js) only: sets values directly and tells the screens.
   * @param {{ money?: number, stock?: Record<string, number>, co2Percent?: number, unlocked?: string[] }} v
   */
  debugSet(v) {
    if (v.money !== undefined) this.state.money = Math.max(0, v.money);
    for (const [k, n] of Object.entries(v.stock ?? {})) if (PRODUCT[k]) this.state.stock[k] = Math.max(0, n);
    if (v.co2Percent !== undefined) this.setCo2Percent(v.co2Percent);
    if (v.unlocked) this.state.unlocked = [...new Set(v.unlocked.filter((s) => DEF[s]))];
    this.emit('debug');
  }

  /**
   * Recomputes links: attachments and their hosts, excavator–mine pairs, neighbouring scrubbers, and the
   * per-step groups and totals that only change when a unit is added or removed.
   */
  relink() {
    // Switched-off buildings take part in nothing (no demand, output, storage, transformer or scrubbing).
    const active = this.units.filter((u) => !u.off);
    const demand = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
    for (const u of active) for (const [p, q] of Object.entries(u.def.needs)) demand[p] += q;
    const producers = active.filter((u) => u.def.produces.energy);
    const others = active.filter((u) => !u.def.produces.energy);
    this.links = {
      producers,
      others,
      allocated: others.filter((u) => !u.def.excavator),
      excavators: active.filter((u) => u.def.excavator),
      off: this.units.filter((u) => u.off),
      demand,
      capacity: active.reduce((s, u) => s + (u.def.storage ?? 0), 0),
      transformer: active.some((u) => u.def.transformer),
    };
    for (const u of this.units) { u.scrubbers = []; u.mine = null; u.excavator = null; u.host = null; u.attachments = []; }
    for (const u of this.units) {
      if (!u.p.host) continue;
      const h = this.unit(u.p.host);
      if (!h) continue;
      u.host = h;
      h.attachments.push(u);
      // 1 excavator = 1 mine: the one it stands on (coal or uranium mine).
      if (u.def.excavator) { u.mine = h; h.excavator = u; }
    }
    // A scrubber cleans every polluter at most BALANCE.scrubRange free cells away (touching ones of old saves too).
    const scrubbers = active.filter((u) => u.def.scrub);
    for (const u of active) {
      if (u.def.pollution <= 0) continue;
      const r = (u.host ?? u).rect;   // an attachment is scrubbed like its host
      u.scrubbers = scrubbers.filter((s) => !rectsOverlap(s.rect, r) && rectsGap(s.rect, r) <= BALANCE.scrubRange);
    }
  }

  // ---------- time ----------
  /** @param {number} v one of BALANCE.speeds (runtime only, not saved) */
  setSpeed(v) { if (BALANCE.speeds.includes(v)) this.speed = v; }

  /** Advances by real seconds times the game speed; runs fixed logic steps. */
  advance(dtSec) {
    if (this.paused) return;
    this.acc += Math.min(dtSec, 1) * this.speed;
    const step = BALANCE.simStep;
    while (this.acc >= step) { this.acc -= step; this.step(step); }
  }

  /** One logic step of dt seconds. */
  step(dt) {
    const m = dt / 60;
    const S = this.state.stock;
    const rates = this.emptyRates();
    const produced = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
    const consumed = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));

    // Allocates non-energy inputs proportionally among a group of units. base: unit -> share before inputs.
    const allocate = (group, base) => {
      const demand = {};
      for (const u of group) for (const [p, q] of Object.entries(u.def.needs)) if (p !== 'energy') demand[p] = (demand[p] ?? 0) + q * m * base(u);
      const share = {};
      for (const [p, q] of Object.entries(demand)) share[p] = q > 0 ? Math.min(1, S[p] / q) : 1;
      for (const u of group) {
        let r = base(u), lack = null;
        for (const p of Object.keys(u.def.needs)) if (p !== 'energy' && share[p] < 1) { r = Math.min(r, base(u) * share[p]); lack = p; }
        if (lack) u.status = r <= 0 ? 'noInput' : 'lowInput';
        // Spent fuel needs free storage places; when they are the tighter limit, it is the status shown.
        if (u.def.produces.spentFuel) {
          const free = (this.capacity() - this.used()) / spaceOf('spentFuel');
          const want = u.def.produces.spentFuel * m * r;
          if (want > free && want > 0) { r *= Math.max(0, free) / want; u.status = 'spentFull'; }
        }
        u.ratio = r;
      }
      for (const u of group) for (const [p, q] of Object.entries(u.def.needs)) if (p !== 'energy') { S[p] -= q * m * u.ratio; consumed[p] += q * m * u.ratio; }
    };

    for (const u of this.units) u.status = 'ok';
    for (const u of this.links.off) { u.status = u.p.offBy === 'energy' ? 'energyOff' : 'off'; u.ratio = 0; }
    this.weatherNow = this.weatherAt(this.state.elapsed);

    // 1. Energy producers (they need fuel, never energy); wind stands in the rain, solar under snow (J10).
    const { producers } = this.links;
    allocate(producers, (u) => this.weatherFactor(u.def));
    for (const u of producers) {
      if (u.def.stopsIn && u.status === 'ok' && this.weatherFactor(u.def) < 1) u.status = u.def.stopsIn;
    }
    let energy = 0;
    for (const u of producers) energy += u.def.produces.energy * m * u.ratio;
    const loss = this.hasTransformer() ? 0 : energy * BALANCE.energyLoss;
    energy -= loss;
    rates.energyLoss = loss / m;

    // 2. Energy (rule of 2026-12-06): every running consumer gets its full need while the stored energy and the
    //    fresh production cover it. When the storage runs dry, as many consumers as the production can run stay on
    //    and the rest are switched off until the player switches them on again (shutDownForEnergy).
    let energyDemand = this.links.others.reduce((s, u) => s + (u.def.needs.energy ?? 0) * m, 0);
    if (S.energy + energy < energyDemand - 1e-9) {
      const off = this.shutDownForEnergy(energy / m);
      for (const u of off) { u.status = 'energyOff'; u.ratio = 0; }
      energyDemand = this.links.others.reduce((s, u) => s + (u.def.needs.energy ?? 0) * m, 0);
    }
    const { others, allocated, excavators } = this.links;
    // What is left may fall a hair short within one step (rounding); the storage never goes below zero.
    const eRatio = energyDemand > 0 ? Math.min(1, (S.energy + energy) / energyDemand) : 1;

    // 3. Other inputs, then production.
    allocate(allocated, (u) => (u.def.needs.energy ? eRatio : 1));
    for (const u of excavators) {
      u.ratio = u.mine ? u.mine.ratio : 0;
      if (!u.mine) u.status = 'noMine';
    }
    let energyUsed = 0;
    for (const u of others) energyUsed += (u.def.needs.energy ?? 0) * m * u.ratio;
    consumed.energy += energyUsed;
    produced.energy += energy;

    for (const u of this.units) {
      for (const [p, q] of Object.entries(u.def.produces)) {
        if (p === 'energy') continue;
        const boost = u.excavator ? 1 + BALANCE.excavatorBoost : 1;
        produced[p] += q * m * u.ratio * boost;
      }
    }

    // 4. Stock: consumption is covered from fresh production first; the rest goes to storage or is lost.
    S.energy -= Math.max(0, energyUsed - energy);
    const surplus = {};
    surplus.energy = Math.max(0, energy - energyUsed);
    for (const p of PRODUCTS) if (p.key !== 'energy') surplus[p.key] = produced[p.key];
    // Spent fuel was already limited to the free places by the reactors; it goes in first and is never lost.
    S.spentFuel += surplus.spentFuel; surplus.spentFuel = 0;
    const totalSurplus = PRODUCTS.reduce((s, p) => s + surplus[p.key] * spaceOf(p.key), 0);
    const free = Math.max(0, this.capacity() - this.used());
    const keep = totalSurplus > 0 ? Math.min(1, free / totalSurplus) : 1;
    for (const p of PRODUCTS) S[p.key] += surplus[p.key] * keep;
    for (const p of PRODUCTS) S[p.key] = Math.max(0, S[p.key]);

    // 5. Spent fuel stays until the player has it taken away (MARKET page, Simulation.dispose).

    // 6. Emission: scrubbers multiply, capped; energy-starved scrubbers clean less. They cut the CO2 a little
    //    and the smog (fog, smoke) a lot (J5); the fog follows the smog, the CO2 score the CO2.
    let emission = 0, smog = 0;
    for (const u of this.units) {
      let remain = 1, remainSmog = 1;
      for (const s of u.scrubbers) { remain *= 1 - s.def.scrub * s.ratio; remainSmog *= 1 - (s.def.smog ?? s.def.scrub) * s.ratio; }
      u.scrub = Math.min(BALANCE.scrubCap, 1 - remain);
      u.smogScrub = Math.min(BALANCE.scrubCap, 1 - remainSmog);
      u.emission = u.def.pollution * u.ratio * (1 - u.scrub);
      emission += u.emission * m;
      smog += u.def.pollution * u.ratio * (1 - u.smogScrub) * m;
    }
    this.state.co2 += emission;
    // Carbon fee for every point emitted, as far as the money goes (J6).
    const fee = Math.min(this.state.money, emission * this.carbonFee);
    this.state.money -= fee;
    this.state.carbonFees += fee;
    rates.carbonFee = fee / m;
    // Saturated markets recover: half of the recent sales are forgotten every BALANCE.marketHalfLife seconds (J2).
    const decay = 0.5 ** (dt / BALANCE.marketHalfLife);
    for (const p of PRODUCTS) this.state.market[p.key] *= decay;
    if (!this.ended && this.gameOver) {
      this.ended = true;
      this.emit('gameover', { day: this.day, co2: this.co2Percent });
    }
    this.state.fogAcc += smog;
    this.state.elapsed += dt;
    const bucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    if (bucket !== this.lastBucket) {
      this.state.fogIndex = (this.state.fogIndex + 1) % BALANCE.fogWindowBuckets;
      this.state.fogBuckets[this.state.fogIndex] = this.state.fogAcc;
      this.state.fogAcc = 0;
      this.lastBucket = bucket;
    }

    for (const p of PRODUCTS) { rates.produced[p.key] = produced[p.key] / m; rates.consumed[p.key] = consumed[p.key] / m; }
    Object.assign(rates.demand, this.links.demand);
    rates.produced.energy = energy / m;
    rates.emission = emission / m;
    this.rates = rates;
  }

  /** Serializable copy of the state. */
  snapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }
}

export { BUILDINGS };
