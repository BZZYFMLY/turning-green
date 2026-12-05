// @ts-check
// Renderer-independent game logic. No Phaser or Three.js imports: runs in Node too (scripts/simulate.js).
// Rules: spec/game-dilemma.md, spec/buildings-and-tech-tree.md, spec/economy.md, spec/dashboard.md (Eladás).
import { BUILDINGS, DEF, TECHS, ENERGY_PRODUCERS, POLLUTERS, validateBuildings } from '../config/buildings.js';
import { PRODUCTS, PRODUCT } from '../config/products.js';
import { BALANCE } from '../config/balance.js';
import { DecorMap } from './decor.js';
import { HOST_SLOTS, ATTACH_KIND, isAttachment } from '../config/attachments.js';

export const SAVE_VERSION = 1;

/**
 * @typedef {{ id: number, slug: string, i: number, j: number, paid: number, starter?: boolean, host?: number, slot?: string }} PlacedBuilding
 *   host/slot: attachments (excavator, vehicles) stand on a place of their host building and take no cells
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
  };
}

/** Upgrades an older save in place; throws on an unknown future version. */
export function migrateState(s) {
  if (!s || typeof s !== 'object') throw new Error('invalid save');
  if (s.version > SAVE_VERSION) throw new Error(`save version ${s.version} is newer than the game`);
  const fresh = newGameState(s.seed);
  for (const k of Object.keys(fresh)) if (s[k] === undefined) s[k] = fresh[k];
  for (const p of PRODUCTS) if (typeof s.stock[p.key] !== 'number') s.stock[p.key] = 0;
  s.buildings = s.buildings.filter((b) => DEF[b.slug]);
  // Excavators and vehicles stand on a host now: older free-standing ones are removed with a full refund.
  const ids = new Set(s.buildings.map((b) => b.id));
  for (const b of s.buildings) {
    if (isAttachment(b.slug) && !(b.host && ids.has(b.host))) { s.money += b.paid; b.removed = true; }
  }
  s.buildings = s.buildings.filter((b) => !b.removed);
  s.version = SAVE_VERSION;
  return s;
}

const rectsOverlap = (a, b) => a.i < b.i + b.w && b.i < a.i + a.w && a.j < b.j + b.d && b.j < a.j + a.d;
/** Touching by a side or a corner, without overlapping. */
const rectsAdjacent = (a, b) => !rectsOverlap(a, b) &&
  a.i - 1 < b.i + b.w && b.i < a.i + a.w + 1 && a.j - 1 < b.j + b.d && b.j < a.j + a.d + 1;

/** Runtime view of a placed building (not saved). */
class Unit {
  /** @param {PlacedBuilding} p */
  constructor(p) {
    this.p = p;
    this.def = DEF[p.slug];
    this.ratio = 1;          // 0..1 share of full production this step
    this.status = 'ok';      // ok | lowEnergy | noEnergy | noInput | lowInput | noMine | spentFull
    this.scrub = 0;          // pollution reduction from neighbouring scrubbers (0..cap)
    this.scrubbers = [];     // neighbouring scrubber units
    this.mine = null;        // excavator: the mine it stands on
    this.excavator = null;   // mine: the excavator standing on it
    this.host = null;        // attachment: the building it stands on
    this.attachments = [];   // host: units standing on it
    this.emission = 0;       // pollution points per minute after reductions
  }
  get id() { return this.p.id; }
  get attached() { return isAttachment(this.p.slug); }
  /** Grid cells taken; attachments take none. */
  get rect() { return { i: this.p.i, j: this.p.j, w: this.attached ? 0 : this.def.w, d: this.attached ? 0 : this.def.d }; }
  get center() { return { x: this.p.i + this.def.w / 2, z: this.p.j + this.def.d / 2 }; }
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
    this.decor = new DecorMap(this.state.seed);
    this.cleared = new Set(this.state.cleared);
    /** @type {Unit[]} */
    this.units = this.state.buildings.map((p) => new Unit(p));
    /** @type {Map<number, Unit>} */
    this.byId = new Map(this.units.map((u) => [u.id, u]));
    /** Paused by the player (pause/play button). */
    this.playerPaused = false;
    /** The game is over (lethal CO2). Set once; a loaded save that is already over starts ended. */
    this.ended = this.gameOver;
    this.acc = 0;
    /** Fog bucket of the current game time; derived from the saved time, so it survives a load. */
    this.lastBucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    this.listeners = new Set();
    /** per-minute rates of the last step: { produced, consumed, demand } per product */
    this.rates = this.emptyRates();
    this.relink();
  }

  emptyRates() {
    const z = () => Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
    return { produced: z(), consumed: z(), demand: z(), energyLoss: 0 };
  }

  /** @param {(e: {type: string, [k: string]: any}) => void} fn */
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn({ type, ...data }); }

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
  count(slug) { return this.units.filter((u) => u.p.slug === slug).length; }
  hasTransformer() { return this.units.some((u) => u.def.transformer); }

  capacity() { return this.units.reduce((s, u) => s + (u.def.storage ?? 0), 0); }
  used() { return PRODUCTS.filter((p) => p.storage === 'shared').reduce((s, p) => s + this.state.stock[p.key], 0); }

  vehicleBonus() {
    const n = this.units.filter((u) => u.def.kind === 'vehicle').length;
    return Math.min(BALANCE.vehicleBonusMax, n * BALANCE.vehicleBonusEach);
  }
  sellPrice(product) { return PRODUCT[product].price * (1 + this.vehicleBonus()); }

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
    return Math.round(def.build * (1 - discount));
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
  demandPerMinute(product) {
    return this.units.reduce((s, u) => s + (u.def.needs[product] ?? 0), 0);
  }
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

  /** reason and warning are codes (texts in src/i18n/texts.js under reasons).
   * @returns {{ ok: boolean, reason?: string, price: number, fine: number, total: number, warning?: string }} */
  canPlace(slug, i, j) {
    const def = DEF[slug];
    if (isAttachment(slug)) return { ok: false, reason: 'needsHost', price: this.buildPrice(slug), fine: 0, total: this.buildPrice(slug) };
    const price = this.buildPrice(slug);
    const fine = this.decoratedCells(i, j, def.w, def.d) * BALANCE.decorationFine;
    const total = price + fine;
    const res = { ok: true, price, fine, total };
    if (!this.isUnlocked(slug)) return { ...res, ok: false, reason: 'notUnlocked' };
    if (this.occupiedBy(i, j, def.w, def.d).length) return { ...res, ok: false, reason: 'occupied' };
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

  /** @param {{ host?: number }} [opts] attachments need the host id */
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
    const chk = this.canPlace(slug, i, j);
    if (!chk.ok) return { ok: false, reason: chk.reason };
    const def = DEF[slug];
    const removed = this.decorationsIn(i, j, def.w, def.d);
    for (const o of removed) { this.cleared.add(o.id); this.state.cleared.push(o.id); }
    this.state.money -= chk.total;
    const p = { id: this.state.nextId++, slug, i, j, paid: chk.total };
    const u = this.addUnit(p);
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
    this.relink();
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
    const income = n * this.sellPrice(product);
    this.state.stock[product] -= n;
    this.state.money += income;
    this.emit('sell', { product, sold: n, income });
    return { ok: true, sold: n, income };
  }

  setReserve(product, minutes) {
    this.state.reserves[product] = Math.max(0, Math.min(60, Math.round(minutes)));
  }

  /**
   * Local debug panel and the rule checks (scripts/simulate.js) only: sets values directly and tells the screens.
   * @param {{ money?: number, stock?: Record<string, number>, co2Percent?: number, unlocked?: string[] }} v
   */
  debugSet(v) {
    if (v.money !== undefined) this.state.money = Math.max(0, v.money);
    for (const [k, n] of Object.entries(v.stock ?? {})) if (PRODUCT[k]) this.state.stock[k] = Math.max(0, n);
    if (v.co2Percent !== undefined) this.setCo2Percent(v.co2Percent);
    if (v.unlocked) this.state.unlocked = [...new Set(v.unlocked)];
    this.emit('debug');
  }

  /** Recomputes links: attachments and their hosts, excavator–mine pairs, neighbouring scrubbers. */
  relink() {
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
    const scrubbers = this.units.filter((u) => u.def.scrub);
    for (const u of this.units) {
      if (u.def.pollution <= 0) continue;
      const r = (u.host ?? u).rect;   // an attachment is scrubbed like its host
      u.scrubbers = scrubbers.filter((s) => rectsAdjacent(s.rect, r));
    }
  }

  // ---------- time ----------
  /** Advances by real seconds; runs fixed logic steps. */
  advance(dtSec) {
    if (this.paused) return;
    this.acc += Math.min(dtSec, 1);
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
        // A full spent-fuel store limits further; when it is the tighter limit, it is the status shown.
        if (u.def.produces.spentFuel) {
          const free = BALANCE.spentFuelCapacity - S.spentFuel;
          const want = u.def.produces.spentFuel * m * r;
          if (want > free && want > 0) { r *= Math.max(0, free) / want; u.status = 'spentFull'; }
        }
        u.ratio = r;
      }
      for (const u of group) for (const [p, q] of Object.entries(u.def.needs)) if (p !== 'energy') { S[p] -= q * m * u.ratio; consumed[p] += q * m * u.ratio; }
    };

    for (const u of this.units) u.status = 'ok';

    // 1. Energy producers (they need fuel, never energy).
    const producers = this.units.filter((u) => u.def.produces.energy);
    allocate(producers, () => 1);
    let energy = 0;
    for (const u of producers) energy += u.def.produces.energy * m * u.ratio;
    const loss = this.hasTransformer() ? 0 : energy * BALANCE.energyLoss;
    energy -= loss;
    rates.energyLoss = loss / m;

    // 2. Energy shared proportionally; the stored energy counts too.
    const others = this.units.filter((u) => !u.def.produces.energy);
    const energyDemand = others.reduce((s, u) => s + (u.def.needs.energy ?? 0) * m, 0);
    const available = S.energy + energy;
    const eRatio = energyDemand > 0 ? Math.min(1, available / energyDemand) : 1;

    // 3. Other inputs, then production.
    allocate(others.filter((u) => !u.def.excavator), (u) => (u.def.needs.energy ? eRatio : 1));
    for (const u of others) {
      if (u.def.needs.energy && eRatio < 1 && (u.status === 'ok')) u.status = eRatio <= 0 ? 'noEnergy' : 'lowEnergy';
    }
    for (const u of this.units.filter((x) => x.def.excavator)) {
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
    S.spentFuel += surplus.spentFuel; surplus.spentFuel = 0;
    const totalSurplus = PRODUCTS.filter((p) => p.storage === 'shared').reduce((s, p) => s + surplus[p.key], 0);
    const free = Math.max(0, this.capacity() - this.used());
    const keep = totalSurplus > 0 ? Math.min(1, free / totalSurplus) : 1;
    for (const p of PRODUCTS) if (p.storage === 'shared') S[p.key] += surplus[p.key] * keep;
    for (const p of PRODUCTS) S[p.key] = Math.max(0, S[p.key]);
    S.spentFuel = Math.min(S.spentFuel, BALANCE.spentFuelCapacity);

    // 5. Spent fuel is taken away automatically for a fee, as long as money allows.
    if (S.spentFuel > 0 && this.state.money > 0) {
      const n = Math.min(S.spentFuel, this.state.money / BALANCE.spentFuelRemovalFee);
      S.spentFuel -= n;
      this.state.money -= n * BALANCE.spentFuelRemovalFee;
    }

    // 6. Emission: scrubbers multiply, capped; energy-starved scrubbers clean less.
    let emission = 0;
    for (const u of this.units) {
      let remain = 1;
      for (const s of u.scrubbers) remain *= 1 - s.def.scrub * s.ratio;
      u.scrub = Math.min(BALANCE.scrubCap, 1 - remain);
      u.emission = u.def.pollution * u.ratio * (1 - u.scrub);
      emission += u.emission * m;
    }
    this.state.co2 += emission;
    if (!this.ended && this.gameOver) {
      this.ended = true;
      this.emit('gameover', { day: this.day, co2: this.co2Percent });
    }
    this.state.fogAcc += emission;
    this.state.elapsed += dt;
    const bucket = Math.floor(this.state.elapsed / BALANCE.fogBucketSeconds);
    if (bucket !== this.lastBucket) {
      this.state.fogIndex = (this.state.fogIndex + 1) % BALANCE.fogWindowBuckets;
      this.state.fogBuckets[this.state.fogIndex] = this.state.fogAcc;
      this.state.fogAcc = 0;
      this.lastBucket = bucket;
    }

    for (const p of PRODUCTS) { rates.produced[p.key] = produced[p.key] / m; rates.consumed[p.key] = consumed[p.key] / m; }
    for (const p of PRODUCTS) rates.demand[p.key] = this.demandPerMinute(p.key);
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
