// @ts-check
// Renderer-independent game logic. No Phaser or Three.js imports: runs in Node too (scripts/simulate.js).
// Rules: spec/game-dilemma.md, spec/buildings-and-tech-tree.md, spec/economy.md, spec/dashboard.md (Eladás),
// spec/multiplayer.md (several companies on one map).
// The Simulation is the shared world: map, time, weather, market saturation, unit ids, decorations built over, and
// every player's buildings. Each player's own data and rules live in a Company (sim/company.js).
import { BUILDINGS, DEF, TECHS, validateBuildings, footprintOf } from '../config/buildings.js';
import { PRODUCTS, PRODUCT } from '../config/products.js';
import { BALANCE } from '../config/balance.js';
import { IndustryRoads } from './industry.js';
import { terrainFor } from './terrain/provider.js';
import { MAP_VERSION } from './terrain/map.js';
import { Ground } from './terrain/ground.js';
import { roadMapOf } from './terrain/roadMap.js';
import { homesFor as homesOfSize, MAX_PLAYERS as HOME_SLOTS } from './terrain/v2/homes.js';
import { rng } from './terrain/v2/noise.js';
import { START_BUILDINGS } from './terrain/v2/settlements.js';
import { WORLD_SIZES, DEFAULT_WORLD_SIZE } from '../config/worldSizes.js';
import { isAttachment } from '../config/attachments.js';
import { Emitter } from './events.js';
import { weatherAt } from './weather.js';
import { dPow } from './detmath.js';
import { Company, CO2_BUDGET, rectsOverlap, rectsGap, scrubOf } from './company.js';

/**
 * 3: the terrain map (plans/done/terrain-integration-plan.md 3.5): mapVersion, worldSize, levelled pads, cleared cells.
 * Saves of the flat map (no mapVersion: version 1 and 2) cannot be loaded (spec "Determinizmus és pályaváltozat").
 */
export const SAVE_VERSION = 3;
export { MAP_VERSION };
/** The player id of single player (and of every converted version 1 save). */
export const SOLO_PLAYER = 'p1';
/** At most this many players share a map (spec/multiplayer.md). */
export const MAX_PLAYERS = 8;
/** Minimum distance between two players' homes, in cells (spec/multiplayer.md#kezdés-és-hely-a-pályán). */

/**
 * Events of the Simulation (subscribe with `sim.on(name, fn)`). Every player's actions are sent; the player id is
 * in `player` (the screens show the viewer's own and draw everyone's buildings).
 *   build    { unit, player }   a building or attachment was placed
 *   destroy  { unit, refund, player }               a unit was removed
 *   unlock   { slug, player }                       a technology was unlocked
 *   sell     { product, sold, income, player }      (sellAll sends one per product sold)
 *   dispose  { product, removed, cost, player }     spent fuel taken away for a fee
 *   toggle   { unit, player }                       a building's production was switched off or on
 *   shutdown { units, player }                      the stored energy ran out: these consumers were switched off (energy rule)
 *   debug    {}                                     values were set directly (debug panel, rule checks)
 *   liquidate { player, total }                    multiplayer: a company's units were sold (out or game end)
 *   out      { player, day, co2 }                   a player reached the lethal CO2 and is out (once per player)
 *   gameover { day, co2 }                           the game is over (once): single player out, or at most one player left
 */
export const SIM_EVENTS = /** @type {const} */ (['build', 'destroy', 'unlock', 'sell', 'dispose', 'toggle', 'shutdown', 'debug', 'liquidate', 'out', 'gameover', 'bonus', 'revive']);
export { CO2_BUDGET };
/** @typedef {(typeof SIM_EVENTS)[number]} SimEvent */

/**
 * @typedef {{ id: number, slug: string, i: number, j: number, r?: number, off?: boolean, offBy?: 'energy', paid: number, starter?: boolean, host?: number, slot?: string, owner: string, sold?: boolean }} PlacedBuilding
 *   owner: id of the player whose company it belongs to
 *   off: production switched off (no input, output, energy use or emission); missing = on
 *   offBy: 'energy' when the energy rule switched it off (the stored energy ran out), missing when the player did
 *   host/slot: attachments (excavator, vehicles) stand on a place of their host building and take no cells
 *   r: quarter turns 1..3 (missing = 0, not turned); an odd r swaps the footprint's width and depth
 * @typedef {object} PlayerState   one player's company (spec/multiplayer.md#mi-saját-és-mi-közös)
 * @property {string} id                 player id (single player: SOLO_PLAYER; multiplayer: the account's uid)
 * @property {{ i: number, j: number }} home   the start area (the starting buildings stand here)
 * @property {number} money
 * @property {Record<string, number>} stock
 * @property {number} co2
 * @property {string[]} unlocked
 * @property {Record<string, number>} reserves  operating reserve per product (minutes)
 * @property {number[]} fogBuckets
 * @property {number} fogIndex
 * @property {number} fogAcc
 * @property {number} cleanBuilt         own clean buildings ever built (their price falls with it)
 * @property {number} carbonFees         $ paid in carbon fees so far
 * @property {number} salesDay           $ sales income of the running game day
 * @property {number} salesPrev          $ sales income of the last whole game day
 * @property {number} salesDays          whole game days counted (0: no income per minute yet)
 * @property {number} [out]              game time (s) when the player went out; missing = still in the game
 * @property {true} [revived]            single player: the second chance at GAME OVER was used (CrazyGames rewarded ad)
 * @typedef {object} GameState
 * @property {number} version
 * @property {number} seed
 * @property {number} mapVersion         the map generation (sim/terrain/map.js MAP_VERSION)
 * @property {import('../config/worldSizes.js').WorldSize} worldSize
 * @property {number} elapsed            running game time (s), shared
 * @property {number} nextId             unit ids are shared by every player
 * @property {number[][]} cleared        rectangles [i, j, w, d] whose vegetation was built over (no second fine)
 * @property {number[][]} pads           levelled pads [i, j, w, d, level], in the order they were made (sim/terrain/ground.js)
 * @property {Record<string, number>} market   recently sold amount per product (saturation, shared, decays over time)
 * @property {PlayerState[]} players     in a fixed order (the room's creator first); the order is part of the rules
 * @property {PlacedBuilding[]} buildings every player's buildings, in build order
 */

/** Player fields that were top-level in version 1 saves. */
const PLAYER_KEYS = ['money', 'stock', 'co2', 'unlocked', 'reserves', 'fogBuckets', 'fogIndex', 'fogAcc', 'cleanBuilt', 'carbonFees'];

/**
 * Homes of the players on a 3 × 3 grid of the world size's spacing (config/worldSizes.js):
 * the first at the origin, players 2–3 on the first square's neighbouring corners, player 4 on the far corner (2, 2),
 * players 5–8 on the rest of the ring; the middle place (1, 1) stays empty (spec/multiplayer.md#kezdés-és-hely-a-pályán).
 * Each is moved by up to the size's jitter per axis from the seed. The map generator makes the same places
 * (sim/terrain/v2/homes.js; its guarantee zone is around them).
 * @param {number} seed @param {number} n number of players (1..MAX_PLAYERS)
 * @param {import('../config/worldSizes.js').WorldSize} [size]
 * @returns {{ i: number, j: number }[]}
 */
export function homesFor(seed, n, size = DEFAULT_WORLD_SIZE) {
  const ws = WORLD_SIZES[size] ?? WORLD_SIZES[DEFAULT_WORLD_SIZE];
  return homesOfSize(seed, n, ws.homeSpacing, ws.homeJitter);
}

/** Which of the map's starts (0..7) a single player gets on a seed. @param {number} seed */
export const soloStart = (seed) => Math.floor(rng(seed ^ 0x5010)() * HOME_SLOTS);

/**
 * A new company's saved data.
 * @param {string} id @param {{ i: number, j: number }} home
 * @returns {PlayerState}
 */
export function newPlayerState(id, home) {
  const stock = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
  Object.assign(stock, BALANCE.startStock);
  return {
    id,
    home: { i: home.i, j: home.j },
    money: BALANCE.startMoney,
    stock,
    co2: 0,
    // Techs without an unlock price and without prerequisites are available from the start.
    unlocked: TECHS.filter((t) => t.unlock === 0 && t.prereq.length === 0).map((t) => t.slug),
    reserves: Object.fromEntries(PRODUCTS.filter((p) => p.sellable).map((p) => [p.key, BALANCE.reserveMinutesDefault])),
    fogBuckets: new Array(BALANCE.fogWindowBuckets).fill(0),
    fogIndex: 0,
    fogAcc: 0,
    cleanBuilt: 0,
    carbonFees: 0,
    // Sales income of the running game day and of the last whole day (RANKING page: income per minute).
    salesDay: 0,
    salesPrev: 0,
    salesDays: 0,
  };
}

/**
 * A new game. Every player starts with an oil pumpjack and a small warehouse at the own home
 * (spec/buildings-and-tech-tree.md#kezdőállapot, spec/multiplayer.md#kezdés-és-hely-a-pályán), where the map
 * generator keeps their place (sim/terrain/v2/settlements.js START_BUILDINGS).
 * @param {number} [seed]
 * @param {string[]} [playerIds] in the room's order (the creator first); single player: [SOLO_PLAYER]
 * @param {import('../config/worldSizes.js').WorldSize} [worldSize]
 * @returns {GameState}
 */
// det-ok: only a new single-player game draws its seed; multiplayer passes the room's seed.
export function newGameState(seed = (Math.random() * 2147483648) | 0, playerIds = [SOLO_PLAYER], worldSize = DEFAULT_WORLD_SIZE) {
  if (!playerIds.length || playerIds.length > MAX_PLAYERS || new Set(playerIds).size !== playerIds.length) throw new Error('invalid players');
  if (!WORLD_SIZES[worldSize]) throw new Error('invalid world size');
  // single player starts on one of the map's 8 starts, chosen by the seed (approved 2026-12-18: a new game is a new
  // landscape from the first look; the same seed still gives the same game); several players take them in order
  const homes = playerIds.length === 1 ? [homesFor(seed, HOME_SLOTS, worldSize)[soloStart(seed)]] : homesFor(seed, playerIds.length, worldSize);
  const players = playerIds.map((id, k) => newPlayerState(id, homes[k]));
  const buildings = players.flatMap((p, k) => START_BUILDINGS.map((b, n) => (
    { id: START_BUILDINGS.length * k + n + 1, slug: b.slug, i: p.home.i + b.di, j: p.home.j + b.dj, paid: 0, starter: true, owner: p.id })));
  return {
    version: SAVE_VERSION,
    seed,
    mapVersion: MAP_VERSION,
    worldSize,
    elapsed: 0,
    nextId: START_BUILDINGS.length * players.length + 1,
    cleared: [],
    pads: [],
    market: Object.fromEntries(PRODUCTS.map((p) => [p.key, 0])),
    players,
    buildings,
  };
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);

/**
 * Checks one player's data; fills what is missing from a new company, throws on broken core fields.
 * @param {any} p @param {PlayerState} fresh
 */
function checkPlayer(p, fresh) {
  for (const k of Object.keys(fresh)) if (p[k] === undefined) p[k] = structuredClone(fresh[k]);
  for (const k of ['money', 'co2', 'fogAcc']) if (!isNum(p[k]) || p[k] < 0) throw new Error(`invalid save: ${k}`);
  if (!p.home || !isInt(p.home.i) || !isInt(p.home.j)) p.home = fresh.home;
  if (!p.stock || typeof p.stock !== 'object') p.stock = fresh.stock;
  for (const q of PRODUCTS) if (!isNum(p.stock[q.key]) || p.stock[q.key] < 0) p.stock[q.key] = 0;
  if (!isNum(p.cleanBuilt) || p.cleanBuilt < 0) p.cleanBuilt = 0;
  if (!isNum(p.carbonFees) || p.carbonFees < 0) p.carbonFees = 0;
  for (const k of ['salesDay', 'salesPrev']) if (!isNum(p[k]) || p[k] < 0) p[k] = 0;
  if (!isInt(p.salesDays) || p.salesDays < 0) p.salesDays = 0;
  if (!p.reserves || typeof p.reserves !== 'object') p.reserves = fresh.reserves;
  for (const [k, v] of Object.entries(fresh.reserves)) if (!isNum(p.reserves[k])) p.reserves[k] = v;
  p.unlocked = Array.isArray(p.unlocked) ? [...new Set(p.unlocked.filter((x) => typeof x === 'string' && DEF[x]))] : fresh.unlocked;
  if (!Array.isArray(p.fogBuckets) || p.fogBuckets.length !== BALANCE.fogWindowBuckets || !p.fogBuckets.every(isNum)) {
    p.fogBuckets = fresh.fogBuckets;
  }
  if (!isInt(p.fogIndex) || p.fogIndex < 0 || p.fogIndex >= BALANCE.fogWindowBuckets) p.fogIndex = 0;
  if (p.out !== undefined && (!isNum(p.out) || p.out < 0)) delete p.out;
  if (p.revived !== undefined && p.revived !== true) delete p.revived;
}

/**
 * Checks and upgrades a save (from localStorage, a checkpoint or an older version). Works on a copy; the input is
 * not changed. Throws on a save that cannot be used (not an object, newer version, broken core fields); drops
 * broken entries. A version 1 save becomes the company of SOLO_PLAYER.
 * @returns {GameState}
 */
export function migrateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('invalid save');
  if (isNum(input.version) && input.version > SAVE_VERSION) throw new Error(`save version ${input.version} is newer than the game`);
  // the flat map's saves (no mapVersion) cannot be loaded; a newer map generation needs a newer game
  if (input.mapVersion === undefined) throw Object.assign(new Error('a save of the old, flat map'), { code: 'oldMap' });
  if (input.mapVersion !== MAP_VERSION) throw new Error(`map version ${input.mapVersion} is not known to this game`);
  const s = structuredClone(input);
  if (!WORLD_SIZES[s.worldSize]) throw new Error('invalid save: worldSize');
  if (!isInt(s.seed)) s.seed = newGameState().seed;

  // Version 1: one company, its fields at the top level.
  if (!Array.isArray(s.players)) {
    const solo = { id: SOLO_PLAYER, home: { i: 0, j: 0 } };
    for (const k of PLAYER_KEYS) { if (s[k] !== undefined) solo[k] = s[k]; delete s[k]; }
    s.players = [solo];
    if (Array.isArray(s.buildings)) for (const b of s.buildings) if (b && typeof b === 'object') b.owner = SOLO_PLAYER;
  }

  if (!isNum(s.elapsed) || s.elapsed < 0) {
    if (s.elapsed === undefined) s.elapsed = 0; else throw new Error('invalid save: elapsed');
  }
  if (!Array.isArray(s.buildings)) throw new Error('invalid save: buildings');
  if (!s.players.length || s.players.length > MAX_PLAYERS) throw new Error('invalid save: players');
  const ids = new Set();
  const homes = homesFor(s.seed, s.players.length, s.worldSize);
  s.players.forEach((p, k) => {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id || ids.has(p.id)) throw new Error('invalid save: players');
    ids.add(p.id);
    checkPlayer(p, newPlayerState(p.id, homes[k]));
  });
  if (!s.market || typeof s.market !== 'object') s.market = {};
  for (const p of PRODUCTS) if (!isNum(s.market[p.key]) || s.market[p.key] < 0) s.market[p.key] = 0;
  const ints = (n) => (x) => Array.isArray(x) && x.length === n && x.every(isInt);
  s.cleared = Array.isArray(s.cleared) ? s.cleared.filter(ints(4)) : [];
  s.pads = Array.isArray(s.pads) ? s.pads.filter(ints(5)) : [];

  // Buildings: a known slug, whole-cell position, a unique id, an owner among the players.
  const seen = new Set();
  s.buildings = s.buildings.filter((b) => b && typeof b === 'object' && DEF[b.slug] && isInt(b.id) && b.id > 0 && !seen.has(b.id) &&
    isInt(b.i) && isInt(b.j) && ids.has(b.owner) && (seen.add(b.id), true));
  for (const b of s.buildings) {
    if (!isNum(b.paid) || b.paid < 0) b.paid = 0;
    // Rotation: 1..3 quarter turns on buildings only; anything else is not turned (and not stored).
    if (!([1, 2, 3].includes(b.r)) || isAttachment(b.slug)) delete b.r;
    if (b.off !== true) delete b.off;
    if (!b.off || b.offBy !== 'energy') delete b.offBy;
    if (b.sold !== true) delete b.sold;
  }
  // Excavators and vehicles stand on an own host: older free-standing ones are removed with a full refund.
  const byId = new Map(s.buildings.map((b) => [b.id, b]));
  s.buildings = s.buildings.filter((b) => {
    const host = b.host && byId.get(b.host);
    if (!isAttachment(b.slug) || (host && host.owner === b.owner)) return true;
    s.players.find((p) => p.id === b.owner).money += b.paid;
    return false;
  });
  const maxId = s.buildings.reduce((m, b) => Math.max(m, b.id), 0);
  if (!isInt(s.nextId) || s.nextId <= maxId) s.nextId = maxId + 1;
  // Only the known top-level fields stay (the hash of a checkpoint covers exactly these).
  /** @type {GameState} */
  const out = { version: SAVE_VERSION, seed: s.seed, mapVersion: s.mapVersion, worldSize: s.worldSize, elapsed: s.elapsed, nextId: s.nextId,
    cleared: s.cleared, pads: s.pads, market: s.market, players: s.players, buildings: s.buildings };
  return out;
}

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
  /** Id of the player whose company it belongs to. */
  get owner() { return this.p.owner; }
  get attached() { return isAttachment(this.p.slug); }
  /** Production switched off by the player. */
  get off() { return this.p.off === true; }
  /** Multiplayer: sold when its owner went out or the game ended; it stays on the map but never produces. */
  get sold() { return this.p.sold === true; }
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
 * The rules engine. Ownership: `state` is the saved data and is changed only by the methods of this class and of
 * its companies (game actions, `step`, and `debugSet` for the local debug panel); the UI reads it through the
 * queries below. Runtime-only values (`units`, `rates`, timers) are rebuilt from `state` on load.
 *
 * The screens act for one player, the viewer (single player: the only one). The company queries and actions
 * below (money, stock, build, sell, …) are the viewer's; another player's company is `sim.company(id)`.
 */
export class Simulation {
  /**
   * @param {GameState} state
   * @param {{ viewer?: string, terrain?: import('./terrain/provider.js').GameTerrain }} [opts] viewer: the player the screens
   *   show (default: the first); terrain: the game's map (default: the provider's, sim/terrain/provider.js)
   */
  constructor(state, opts = {}) {
    validateBuildings();
    this.state = migrateState(state);
    /** @type {import('./terrain/provider.js').GameTerrain} the map of the seed (prepared before the game) */
    this.terrain = opts.terrain ?? terrainFor(this.state.seed, this.state.worldSize);
    if (this.terrain.seed !== this.state.seed || this.terrain.size !== this.state.worldSize) throw new Error('the map is not the game\'s');
    /** the ground: the map's levels with the levelled pads (state.pads, the same array) */
    this.ground = new Ground(this.terrain, this.state.pads);
    // the start buildings stand on a pad of their own, free (made once: a loaded game has them already)
    for (const p of this.state.buildings) {
      if (!p.starter || isAttachment(p.slug)) continue;
      const s = footprintOf(p.slug, p.r);
      const pr = this.ground.probe(p.i, p.j, s.w, s.d);
      if (pr.units) this.ground.add([p.i, p.j, s.w, s.d, pr.base]);
    }
    /** Every player's companies, in the order of state.players. @type {Company[]} */
    this.companies = this.state.players.map((p) => new Company(this, p));
    /** @type {Map<string, Company>} */
    this.byPlayer = new Map(this.companies.map((c) => [c.id, c]));
    /** The player the screens act for. */
    this.viewer = opts.viewer && this.byPlayer.has(opts.viewer) ? opts.viewer : this.companies[0].id;
    /** Every player's units, in build order. @type {Unit[]} */
    this.units = this.state.buildings.map((p) => new Unit(p));
    /** @type {Map<number, Unit>} */
    this.byId = new Map(this.units.map((u) => [u.id, u]));
    for (const u of this.units) this.byPlayer.get(u.owner).units.push(u);
    // Industrial roads from the placed buildings (spec/buildings-and-tech-tree.md#települések-és-utak, "Ipari utak"),
    // over the map of the seed only (not the pads or the cleared cells), so earlier roads never move.
    this.industry = new IndustryRoads(roadMapOf(this.terrain));
    this.industry.rebuild(this.state.buildings);
    /** Paused by the player (pause/play button). */
    this.playerPaused = false;
    /** Game speed (1, 2 or 5); runtime only. */
    this.speed = 1;
    // A loaded save may hold a company over the limit that was not marked yet (older saves, the debug panel).
    for (const c of this.companies) if (!c.out && c.gameOver) c.p.out = this.state.elapsed;
    /** The game is over (see isOver). Set once; a loaded save that is already over starts ended. */
    this.ended = this.isOver();
    /**
     * Multiplayer: companies went out at this tick and at least two players are left. The game waits here for the
     * vote of the others (session/timeline.js); the driver clears it once the vote is in the room's data. Runtime only:
     * it changes no state, so a replay or a restored game stops at the same tick again.
     * @type {{ tick: number, players: string[] } | null}
     */
    this.halt = null;
    this.acc = 0;
    /** Fog bucket of the current game time; derived from the saved time, so it survives a load. */
    this.lastBucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    /** @type {Emitter<SimEvent>} */
    this.events = new Emitter(SIM_EVENTS);
    /** Debug panel only: rain, snow or a clear sky (kind null) until the game time `until` (runtime only). */
    this.weatherOverride = null;
    /** Weather of the current step (calendar or override): what falls, its strength, the snow cover. */
    this.weatherNow = this.weatherAt(this.state.elapsed);
    for (const c of this.companies) c.relink();
  }

  /**
   * Subscribes to one or more events (see SIM_EVENTS). @returns {() => void} unsubscribe
   * @param {SimEvent | SimEvent[]} types @param {(e: { type: SimEvent, [k: string]: any }) => void} fn
   */
  on(types, fn) { return this.events.on(types, fn); }
  /** @param {SimEvent} type @param {object} [data] */
  emit(type, data) { this.events.emit(type, data); }

  // ---------- players ----------
  /** A player's company, or null. @param {string} id */
  company(id) { return this.byPlayer.get(id) ?? null; }
  /** The viewer's company (single player: the only one). */
  get me() { return /** @type {Company} */ (this.byPlayer.get(this.viewer)); }
  /** Players still in the game. */
  get activeCompanies() { return this.companies.filter((c) => !c.out); }
  /**
   * The game is over: single player when the player is out; with several players when at most one is left
   * (spec/multiplayer.md#kiesés-és-a-játék-vége; the vote after each elimination comes with the votes).
   */
  isOver() {
    const left = this.activeCompanies.length;
    return this.companies.length === 1 ? left === 0 : left <= 1;
  }

  /** The players voted to END the game after an elimination (multiplayer): it is over for everyone. */
  endByVote() {
    if (this.ended) return;
    this.ended = true;
    this.halt = null;
    this.liquidateActive();
    this.emit('gameover', { day: this.day, co2: this.me.co2Percent, vote: true });
  }

  // ---------- CrazyGames rewarded ads (single player only; spec/crazygames.md#reklám) ----------
  /** The money bonus of a rewarded ad: the last whole day's sales, at least BALANCE.rewardBonusMin. */
  get rewardBonus() { return Math.max(BALANCE.rewardBonusMin, Math.round(this.me.p.salesPrev)); }

  /** Single player, a rewarded ad watched: the money bonus. @returns {number} the money added (0: not now) */
  grantBonus() {
    if (this.companies.length !== 1 || this.ended) return 0;
    const amount = this.rewardBonus;
    this.me.p.money += amount;
    this.emit('bonus', { amount, player: this.viewer });
    return amount;
  }

  /** The second chance at GAME OVER can be offered: single player, the game is over, not used in this game yet. */
  get canRevive() { return this.companies.length === 1 && this.ended && !this.me.p.revived; }

  /**
   * Single player, a rewarded ad watched at GAME OVER: the CO2 falls back to BALANCE.secondChanceCo2 and the game goes
   * on (once per game: `revived` is saved). @returns {boolean} done
   */
  revive() {
    if (!this.canRevive) return false;
    const p = this.me.p;
    p.revived = true;
    delete p.out;
    this.me.setCo2Percent(BALANCE.secondChanceCo2);
    this.ended = false;
    this.emit('revive', { player: this.viewer });
    return true;
  }

  /** Multiplayer game end: the companies still in the game sell their units, too (spec/multiplayer.md). */
  liquidateActive() {
    if (this.companies.length > 1) for (const c of this.activeCompanies) c.liquidate();
  }

  // ---------- pause ----------
  /** The logic stands still: paused by the player or the game is over. */
  get paused() { return this.playerPaused || this.ended; }
  setPaused(v) { if (!this.ended) this.playerPaused = !!v; }
  togglePause() { this.setPaused(!this.playerPaused); }

  // ---------- shared queries ----------
  get day() { return Math.floor(this.state.elapsed / BALANCE.secondsPerDay); }
  unit(id) { return this.byId.get(id) ?? null; }
  /** Units of a type, of every player. */
  allUnitsOf(slug) { return this.units.filter((u) => u.slug === slug); }
  /** Units of a type, of the viewer. */
  unitsOf(slug) { return this.me.unitsOf(slug); }
  /** Units of a product whose sale within the recovery time halves its price (J2). */
  marketDepth(product) { return BALANCE.marketDepth * (BALANCE.marketDepthMul[product] ?? 1) / Math.max(1, PRODUCT[product].price); }
  /** How much of the full price a product sells for now (1 = full, 0.5 = half), after everyone's recent sales (J2). */
  priceFactor(product) { return 1 / (1 + (this.state.market[product] ?? 0) / this.marketDepth(product)); }
  /** Carbon fee per CO2 point now ($), growing every game day, the same for everyone (J6). */
  get carbonFee() { return Math.min(BALANCE.carbonFeeMax, BALANCE.carbonFeePerDay * this.state.elapsed / BALANCE.secondsPerDay); }

  // ---------- the viewer's company (the screens) ----------
  get money() { return this.me.money; }
  stock(key) { return this.me.stock(key); }
  reserve(key) { return this.me.reserve(key); }
  get co2Percent() { return this.me.co2Percent; }
  setCo2Percent(pct) { this.me.setCo2Percent(pct); }
  /** The viewer reached the lethal CO2. */
  get gameOver() { return this.me.gameOver; }
  count(slug) { return this.me.count(slug); }
  hasTransformer() { return this.me.hasTransformer(); }
  unlockedList() { return this.me.unlockedList(); }
  capacity() { return this.me.capacity(); }
  used() { return this.me.used(); }
  vehicleBonus() { return this.me.vehicleBonus(); }
  sellPrice(product) { return this.me.sellPrice(product); }
  saleIncome(product, n) { return this.me.saleIncome(product, n); }
  get greenFactor() { return this.me.greenFactor; }
  get co2Left() { return this.me.co2Left; }
  daysToLethal(emissionPerMin) { return this.me.daysToLethal(emissionPerMin); }
  specialization() { return this.me.specialization(); }
  buildPrice(slug) { return this.me.buildPrice(slug); }
  isUnlocked(slug) { return this.me.isUnlocked(slug); }
  prereqMet(slug) { return this.me.prereqMet(slug); }
  canUnlock(slug) { return this.me.canUnlock(slug); }
  demandPerMinute(product) { return this.me.demandPerMinute(product); }
  reserveAmount(product) { return this.me.reserveAmount(product); }
  sellable(product) { return this.me.sellable(product); }
  fogLevel() { return this.me.fogLevel(); }
  energyBalance() { return this.me.energyBalance(); }
  get energySurplus() { return this.me.energySurplus; }
  get rates() { return this.me.rates; }
  get links() { return this.me.links; }
  canPlace(slug, i, j, r = 0) { return this.me.canPlace(slug, i, j, r); }
  freeSlot(host, slug) { return this.me.freeSlot(host, slug); }
  canAttach(slug, hostId) { return this.me.canAttach(slug, hostId); }
  canSwitchOn(id) { return this.me.canSwitchOn(id); }
  disposable(product) { return this.me.disposable(product); }
  emissionDelta(slug, i, j, r = 0) { return this.me.emissionDelta(slug, i, j, r); }
  /** @param {{ host?: number, r?: number }} [opts] */
  build(slug, i, j, opts = {}) { return this.me.build(slug, i, j, opts); }
  destroy(id) { return this.me.destroy(id); }
  unlock(slug) { return this.me.unlock(slug); }
  sell(product, amount) { return this.me.sell(product, amount); }
  dispose(product, amount) { return this.me.dispose(product, amount); }
  sellAll() { return this.me.sellAll(); }
  setReserve(product, minutes) { this.me.setReserve(product, minutes); }
  setOff(id, off) { return this.me.setOff(id, off); }

  // ---------- placement (shared map) ----------
  /** Units of every player on a rectangle. */
  occupiedBy(i, j, w = 1, d = 1) {
    const r = { i, j, w, d };
    return this.units.filter((u) => rectsOverlap(u.rect, r));
  }
  /** Buildings of every player closer than the required gap to a rectangle (attachments take no cells, never count). */
  tooCloseTo(i, j, w, d) {
    const r = { i, j, w, d };
    return this.units.filter((u) => !u.attached && rectsGap(u.rect, r) < BALANCE.buildingGap);
  }
  /** Whether an industrial road or its bank (one cell each side) clears a cell: the road takes the wood, no fine. */
  roadBankAt(i, j) {
    const roads = this.industry.roads;
    for (let x = i - 1; x <= i + 1; x++) for (let z = j - 1; z <= j + 1; z++) if (roads.has(`${x},${z}`)) return true;
    return false;
  }
  /** Whether a cell's vegetation was built over already (state.cleared). */
  clearedAt(i, j) {
    return this.state.cleared.some(([ci, cj, cw, cd]) => i >= ci && i < ci + cw && j >= cj && j < cj + cd);
  }

  /**
   * The map under a footprint (spec "Építés a terepen"): why it cannot be built there (a reasons code, or null),
   * the vegetated cells not yet cleared (each fined, BALANCE.decorationFine; the vegetation is never in the way) and
   * the build test on the ground.
   * @returns {{ reason: string | null, vegCells: number, probe: ReturnType<Ground['probe']> }}
   */
  terrainCheck(i, j, w, d) {
    const t = this.terrain, probe = this.ground.probe(i, j, w, d);
    let reason = null, vegCells = 0;
    for (let x = i; x < i + w && !reason; x++) {
      for (let z = j; z < j + d && !reason; z++) {
        if (!t.inPlayArea(x, z)) reason = 'outside';
        else if (t.waterAt(x, z)) reason = 'water';
        else if (t.cliffAt(x, z)) reason = 'cliff';
        else if (t.settlementAt(x, z) || t.roadsIn(x, z, 1, 1).length) reason = 'settlement';   // (a tunnel under it is no obstacle)
        else if (t.fieldAt(x, z)) reason = 'field';
        else {
          const veg = t.vegAt(x, z);
          if (veg !== 'none' && !this.clearedAt(x, z) && !this.roadBankAt(x, z)) vegCells++;   // every class, dense forest too
        }
      }
    }
    if (!reason && probe.high - probe.low > probe.limit) reason = 'tooSteep';
    return { reason, vegCells, probe };
  }

  /** Adds a placed building to the map and to its owner's company. @param {PlacedBuilding} p */
  addUnit(p) {
    this.state.buildings.push(p);
    const u = new Unit(p);
    this.units.push(u);
    this.byId.set(u.id, u);
    const c = this.byPlayer.get(u.owner);
    c.units.push(u);
    c.relink();
    return u;
  }

  /** Takes a unit off the map and out of its owner's company (attachments are removed by the company first). @param {Unit} u */
  removeUnit(u) {
    this.units = this.units.filter((x) => x !== u);
    this.byId.delete(u.id);
    this.state.buildings = this.state.buildings.filter((p) => p !== u.p);
    const c = this.byPlayer.get(u.owner);
    c.units = c.units.filter((x) => x !== u);
    if (!u.attached) this.industry.rebuild(this.state.buildings);
    c.relink();
  }

  // ---------- weather (J10), shared ----------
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

  /** CO2 reduction (0..cap) that a set of scrubbers gives a polluter's rectangle; `key` picks CO2 ('scrub') or 'smog'. */
  scrubOf(rect, scrubbers, key = 'scrub') { return scrubOf(rect, scrubbers, key); }

  /**
   * Local debug panel and the rule checks (scripts/simulate.js) only: sets the viewer's values directly and tells
   * the screens.
   * @param {{ money?: number, stock?: Record<string, number>, co2Percent?: number, unlocked?: string[] }} v
   */
  debugSet(v) {
    const p = this.me.p;
    if (v.money !== undefined) p.money = Math.max(0, v.money);
    for (const [k, n] of Object.entries(v.stock ?? {})) if (PRODUCT[k]) p.stock[k] = Math.max(0, n);
    if (v.co2Percent !== undefined) this.me.setCo2Percent(v.co2Percent);
    if (v.unlocked) p.unlocked = [...new Set(v.unlocked.filter((s) => DEF[s]))];
    this.emit('debug');
  }

  /** Recomputes every company's links (see Company.relink). */
  relink() { for (const c of this.companies) c.relink(); }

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

  /**
   * One logic step of dt seconds: the weather, every company in the players' order, the shared market, the players
   * who reached the lethal CO2, then the time.
   */
  step(dt) {
    this.weatherNow = this.weatherAt(this.state.elapsed);
    for (const c of this.companies) c.step(dt);
    // Saturated markets recover: half of the recent sales are forgotten every BALANCE.marketHalfLife seconds (J2).
    const decay = dPow(0.5, dt / BALANCE.marketHalfLife);
    for (const p of PRODUCTS) this.state.market[p.key] *= decay;
    /** @type {string[]} */
    const wentOut = [];
    for (const c of this.companies) {
      if (c.out || !c.gameOver) continue;
      c.p.out = this.state.elapsed;
      wentOut.push(c.id);
      if (this.companies.length > 1) c.liquidate();
      this.emit('out', { player: c.id, day: this.day, co2: c.co2Percent });
    }
    if (!this.ended && this.isOver()) {
      this.ended = true;
      this.liquidateActive();
      this.emit('gameover', { day: this.day, co2: this.me.co2Percent });
    }
    const dayBefore = Math.floor(this.state.elapsed / BALANCE.secondsPerDay);
    this.state.elapsed += dt;
    if (wentOut.length && this.companies.length > 1 && !this.ended) {
      this.halt = { tick: Math.round(this.state.elapsed / BALANCE.simStep), players: wentOut };
    }
    // A new game day: each company's sales of the day become its last whole day's sales.
    if (Math.floor(this.state.elapsed / BALANCE.secondsPerDay) !== dayBefore) {
      for (const { p } of this.companies) { p.salesPrev = p.salesDay; p.salesDay = 0; p.salesDays++; }
    }
    const bucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    if (bucket !== this.lastBucket) {
      for (const { p } of this.companies) {
        p.fogIndex = (p.fogIndex + 1) % BALANCE.fogWindowBuckets;
        p.fogBuckets[p.fogIndex] = p.fogAcc;
        p.fogAcc = 0;
      }
      this.lastBucket = bucket;
    }
  }

  /** Serializable copy of the state. */
  snapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }
}

export { BUILDINGS };
