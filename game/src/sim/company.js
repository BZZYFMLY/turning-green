// @ts-check
// One player's company: money, central stock, tech tree, CO2 score, reserves, fog, and the rules that work on them
// (production, energy, emission, carbon fee, building, selling). Single player has one company; in multiplayer every
// player has one on the shared map (spec/multiplayer.md#mi-saját-és-mi-közös). Shared things (map, time, weather,
// market saturation, unit ids, decorations built over) belong to the Simulation.
// No Phaser or Three.js: runs in Node and in a Web Worker too, and must stay deterministic (scripts/determinism.js).
import { DEF, ENERGY_PRODUCERS, POLLUTERS, footprintOf } from '../config/buildings.js';
import { PRODUCTS, PRODUCT, SELLABLE, spaceOf } from '../config/products.js';
import { BALANCE } from '../config/balance.js';
import { HOST_SLOTS, ATTACH_KIND, isAttachment } from '../config/attachments.js';
import { dLn, dPow } from './detmath.js';

/** CO2 points that end the game for a player (the carbon budget). */
export const CO2_BUDGET = BALANCE.co2Full * BALANCE.co2Lethal / 100;

export const rectsOverlap = (a, b) => a.i < b.i + b.w && b.i < a.i + a.w && a.j < b.j + b.d && b.j < a.j + a.d;
/** Free cells between two rectangles, counted like a king's move (a corner-to-corner gap counts too); 0 = touching. */
export const rectsGap = (a, b) => Math.max(0, b.i - (a.i + a.w), a.i - (b.i + b.w), b.j - (a.j + a.d), a.j - (b.j + b.d));

export function emptyRates() {
  const z = () => Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
  return { produced: z(), consumed: z(), demand: z(), energyLoss: 0, emission: 0, carbonFee: 0 };
}

/**
 * CO2 reduction (0..cap) that a set of scrubbers gives a polluter's rectangle; `key` picks CO2 ('scrub') or 'smog'.
 * @param {{ i: number, j: number, w: number, d: number }} rect
 * @param {{ rect: { i: number, j: number, w: number, d: number }, def: any, ratio?: number }[]} scrubbers
 */
export function scrubOf(rect, scrubbers, key = 'scrub') {
  let remain = 1;
  for (const s of scrubbers) {
    if (!rectsOverlap(s.rect, rect) && rectsGap(s.rect, rect) <= BALANCE.scrubRange) remain *= 1 - s.def[key] * (s.ratio ?? 1);
  }
  return Math.min(BALANCE.scrubCap, 1 - remain);
}

export class Company {
  /**
   * @param {import('./simulation.js').Simulation} sim the shared world
   * @param {import('./simulation.js').PlayerState} p the player's saved data (part of sim.state.players)
   */
  constructor(sim, p) {
    this.sim = sim;
    this.p = p;
    /** Own units, in build order. @type {import('./simulation.js').Unit[]} */
    this.units = [];
    /** per-minute rates of the last step: { produced, consumed, demand } per product */
    this.rates = emptyRates();
    /** Groups and totals that only change when an own unit is added, removed or switched (see relink). */
    this.links = /** @type {any} */ (null);
  }

  get id() { return this.p.id; }
  /** The player is out of the game (lethal CO2 or left the room): the company stands, the money is frozen. */
  get out() { return this.p.out !== undefined; }
  /** The game time (s) when the player went out, or null. */
  get outAt() { return this.p.out ?? null; }

  // ---------- queries ----------
  get money() { return this.p.money; }
  /** Amount of a product in the central stock. */
  stock(key) { return this.p.stock[key] ?? 0; }
  /** Operating reserve of a product (minutes). */
  reserve(key) { return this.p.reserves[key] ?? 0; }
  /** The CO2 score shown on the HUD, in percent; at BALANCE.co2Lethal the player is out. */
  /** Sales income per (real) minute over the last whole game day; null before the first day ended (RANKING page). */
  get incomePerMin() { return this.p.salesDays > 0 ? this.p.salesPrev / (BALANCE.secondsPerDay / 60) : null; }

  get co2Percent() { return (this.p.co2 / BALANCE.co2Full) * 100; }
  setCo2Percent(pct) { this.p.co2 = Math.max(0, pct) / 100 * BALANCE.co2Full; }
  get gameOver() { return this.co2Percent >= BALANCE.co2Lethal; }
  /** Own units of a type. */
  unitsOf(slug) { return this.units.filter((u) => u.slug === slug); }
  count(slug) { return this.unitsOf(slug).length; }
  hasTransformer() { return this.links.transformer; }
  /** Unlocked technologies (a copy). */
  unlockedList() { return [...this.p.unlocked]; }

  capacity() { return this.links.capacity; }
  /** Storage places taken (spent fuel takes several places per unit). */
  used() { return PRODUCTS.reduce((s, p) => s + this.p.stock[p.key] * spaceOf(p.key), 0); }

  vehicleBonus() {
    const n = this.units.filter((u) => u.def.kind === 'vehicle').length;
    return Math.min(BALANCE.vehicleBonusMax, n * BALANCE.vehicleBonusEach);
  }
  /** Price of the next unit now (own vehicle bonus and the shared market saturation included). */
  sellPrice(product) { return PRODUCT[product].price * (1 + this.vehicleBonus()) * this.sim.priceFactor(product); }
  /**
   * Income of selling n units now: every unit sold pushes the price down a little, so it is the integral of the
   * price over the sale (selling in several small parts gives the same as at once).
   */
  saleIncome(product, n) {
    const K = this.sim.marketDepth(product), m = this.sim.state.market[product] ?? 0;
    return PRODUCT[product].price * (1 + this.vehicleBonus()) * K * dLn((K + m + n) / (K + m));
  }
  /** Price factor of clean buildings: cheaper with every game day and every own clean building built (J4). */
  get greenFactor() {
    const days = this.sim.state.elapsed / BALANCE.secondsPerDay;
    return Math.max(BALANCE.greenFloor, dPow(BALANCE.greenPerDay, days) * dPow(BALANCE.greenPerBuild, this.p.cleanBuilt));
  }
  /** CO2 points left before the player is out. */
  get co2Left() { return Math.max(0, CO2_BUDGET - this.p.co2); }
  /** Game days until the CO2 reaches the lethal level at the current emission (Infinity without emission) (J1). */
  daysToLethal(emissionPerMin = this.rates.emission) {
    return emissionPerMin > 1e-9 ? this.co2Left / emissionPerMin / (BALANCE.secondsPerDay / 60) : Infinity;
  }

  /** The branch with strictly the most own branch buildings (the starting buildings excluded), or null on a tie. */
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

  isUnlocked(slug) { return this.p.unlocked.includes(slug); }
  prereqMet(slug) {
    return DEF[slug].prereq.every((p) =>
      p === 'anyEnergy' ? ENERGY_PRODUCERS.some((s) => this.isUnlocked(s))
        : p === 'anyPolluting' ? POLLUTERS.some((s) => this.isUnlocked(s))
          : this.isUnlocked(p));
  }
  canUnlock(slug) {
    if (this.isUnlocked(slug)) return { ok: false, reason: 'alreadyUnlocked' };
    if (!this.prereqMet(slug)) return { ok: false, reason: 'prereq' };
    if (this.p.money < DEF[slug].unlock) return { ok: false, reason: 'noMoney' };
    return { ok: true };
  }

  /** Full demand per minute of a product (all own buildings at 100%). */
  demandPerMinute(product) { return this.links.demand[product] ?? 0; }
  reserveAmount(product) { return (this.p.reserves[product] ?? 0) * this.demandPerMinute(product); }
  sellable(product) { return Math.max(0, Math.floor(this.p.stock[product] - this.reserveAmount(product))); }

  /** Pollution points of the own last 5 game days, normalised to 0..1 (fog level). */
  fogLevel() {
    const e5 = this.p.fogBuckets.reduce((a, b) => a + b, 0) + this.p.fogAcc;
    return Math.min(1, e5 / BALANCE.fogReference);
  }

  /** Energy balance per minute: production after loss minus full demand. */
  energyBalance() { return this.rates.produced.energy - this.rates.demand.energy; }

  // ---------- placement ----------
  /** reason and warning are codes (texts in src/i18n/texts.js under reasons). r: quarter turns (0..3).
   * The map is shared: every player's buildings, the settlements and the roads are in the way; on the terrain the
   * footprint is levelled (spec "Építés a terepen"): the earthwork costs money and CO₂ points, with the carbon fee of
   * the day on them, once.
   * @returns {{ ok: boolean, reason?: string, price: number, fine: number, total: number, warning?: string,
   *   earthwork?: { units: number, cost: number, co2: number, fee: number, base: number } }} */
  canPlace(slug, i, j, r = 0) {
    const sim = this.sim;
    const size = footprintOf(slug, r);
    if (isAttachment(slug)) return { ok: false, reason: 'needsHost', price: this.buildPrice(slug), fine: 0, total: this.buildPrice(slug) };
    const price = this.buildPrice(slug);
    const ground = sim.terrainCheck(i, j, size.w, size.d);
    const fine = ground.vegCells * BALANCE.decorationFine;
    const pr = ground.probe, fee = pr.co2 * sim.carbonFee;
    const earthwork = { units: pr.units, cost: pr.cost, co2: pr.co2, fee, base: pr.base };
    const total = price + fine + pr.cost + fee;
    const res = { ok: true, price, fine, earthwork, total };
    if (!this.isUnlocked(slug)) return { ...res, ok: false, reason: 'notUnlocked' };
    if (sim.occupiedBy(i, j, size.w, size.d).length) return { ...res, ok: false, reason: 'occupied' };
    if (ground.reason) return { ...res, ok: false, reason: ground.reason };
    if (sim.industry.blockedRect(i, j, size.w, size.d)) return { ...res, ok: false, reason: 'settlement' };
    if (sim.tooCloseTo(i, j, size.w, size.d).length) return { ...res, ok: false, reason: 'tooClose' };
    if (this.p.money < total) return { ...res, ok: false, reason: 'noMoney' };
    return res;
  }

  /** First free place for an attachment on a host, or null. */
  freeSlot(host, slug) {
    const kind = ATTACH_KIND[slug];
    const used = new Set(host.attachments.map((a) => a.p.slot));
    return (HOST_SLOTS[host.p.slug] ?? []).find((s) => s.kind === kind && !used.has(s.id)) ?? null;
  }

  /**
   * Can an attachment (excavator, vehicle) be put on this host? Only on an own building. reason is a code.
   * @returns {{ ok: boolean, reason?: string, price: number, fine: number, total: number, host?: import('./simulation.js').Unit, slot?: (typeof HOST_SLOTS)[string][number] }}
   */
  canAttach(slug, hostId) {
    const price = this.buildPrice(slug);
    const res = { ok: true, price, fine: 0, total: price };
    const host = hostId ? this.sim.unit(hostId) : null;
    if (!this.isUnlocked(slug)) return { ...res, ok: false, reason: 'notUnlocked' };
    if (!host || host.attached || !(HOST_SLOTS[host.p.slug] ?? []).some((s) => s.kind === ATTACH_KIND[slug])) return { ...res, ok: false, reason: 'needsHost' };
    if (host.owner !== this.id) return { ...res, ok: false, reason: 'notOwner' };
    const slot = this.freeSlot(host, slug);
    if (!slot) return { ...res, ok: false, reason: 'slotTaken' };
    if (this.p.money < price) return { ...res, ok: false, reason: 'noMoney' };
    return { ...res, host, slot };
  }

  // ---------- actions ----------
  /** @param {{ host?: number, r?: number }} [opts] attachments need the host id; r: quarter turns of a building (0..3) */
  build(slug, i, j, opts = {}) {
    const sim = this.sim;
    if (isAttachment(slug)) {
      const chk = this.canAttach(slug, opts.host);
      if (!chk.ok) return { ok: false, reason: chk.reason };
      this.p.money -= chk.total;
      const p = { id: sim.state.nextId++, slug, i: chk.host.p.i, j: chk.host.p.j, paid: chk.total, host: chk.host.id, slot: chk.slot.id, owner: this.id };
      const u = sim.addUnit(p);
      sim.emit('build', { unit: u, removedDecorations: [], player: this.id });
      return { ok: true, unit: u };
    }
    const r = [1, 2, 3].includes(opts.r) ? opts.r : 0;
    const def = DEF[slug];
    const chk = this.canPlace(slug, i, j, r);
    if (!chk.ok) return { ok: false, reason: chk.reason };
    const size = footprintOf(slug, r);
    // the vegetation is cleared (no second fine), the footprint levelled (the pad stays after a demolition)
    if (chk.fine) sim.state.cleared.push([i, j, size.w, size.d]);
    if (chk.earthwork.units) sim.ground.add([i, j, size.w, size.d, chk.earthwork.base]);
    this.p.co2 += chk.earthwork.co2;
    this.p.carbonFees += chk.earthwork.fee;
    this.p.money -= chk.total;
    /** @type {import('./simulation.js').PlacedBuilding} */
    const p = { id: sim.state.nextId++, slug, i, j, paid: chk.total, owner: this.id };
    if (r) p.r = r;   // not turned: no field, so older saves and new ones look the same
    if (def.branch === 'clean') this.p.cleanBuilt++;
    const u = sim.addUnit(p);
    sim.industry.append(p);   // the newest building: only its own roads are routed
    sim.emit('build', { unit: u, removedDecorations: [], player: this.id });
    return { ok: true, unit: u };
  }

  /**
   * Stock above the capacity is lost (e.g. a warehouse was destroyed): every product loses the same share.
   * The spent fuel is the exception: it stays as it is (it is only taken away by hand), the rest gives way to it.
   */
  trimStock() {
    const used = this.used(), cap = this.capacity();
    if (used <= cap) return;
    const spent = this.p.stock.spentFuel * spaceOf('spentFuel');
    const others = used - spent;
    const k = others > 0 ? Math.max(0, cap - spent) / others : 1;
    for (const p of PRODUCTS) if (p.key !== 'spentFuel') this.p.stock[p.key] *= k;
  }

  /** Removes an own unit (another player's building cannot be destroyed). */
  destroy(id) {
    const u = this.sim.unit(id);
    if (!u) return { ok: false };
    if (u.owner !== this.id) return { ok: false, reason: 'notOwner' };
    // What stands on it goes with it (each refunds half of its price, too).
    let extra = 0;
    for (const a of [...u.attachments]) extra += this.destroy(a.id).refund ?? 0;
    const refund = Math.floor(u.p.paid * BALANCE.destroyRefund);
    this.p.money += refund;
    this.sim.removeUnit(u);
    this.trimStock();
    this.sim.emit('destroy', { unit: u, refund, player: this.id });
    return { ok: true, refund, refundAttached: extra };
  }

  unlock(slug) {
    const chk = this.canUnlock(slug);
    if (!chk.ok) return chk;
    this.p.money -= DEF[slug].unlock;
    this.p.unlocked.push(slug);
    this.sim.emit('unlock', { slug, player: this.id });
    return { ok: true };
  }

  /** Sells on the shared market: the saturation it causes lowers the price for every player (J2). */
  sell(product, amount) {
    const n = Math.min(Math.floor(amount), this.sellable(product));
    if (n <= 0) return { ok: false, sold: 0, income: 0 };
    const income = this.saleIncome(product, n);
    const market = this.sim.state.market;
    this.p.stock[product] -= n;
    market[product] = (market[product] ?? 0) + n;
    this.p.money += income;
    this.p.salesDay += income;
    this.sim.emit('sell', { product, sold: n, income, player: this.id });
    return { ok: true, sold: n, income };
  }

  /** Spent fuel the money is enough to have taken away. */
  disposable(product) {
    if (!PRODUCT[product]?.disposal) return 0;
    return Math.max(0, Math.min(Math.floor(this.p.stock[product]), Math.floor(this.p.money / BALANCE.spentFuelRemovalFee)));
  }

  /** Has spent fuel taken away by hand for BALANCE.spentFuelRemovalFee per unit (never automatic, never by SELL ALL). */
  dispose(product, amount) {
    const n = Math.min(Math.floor(amount), this.disposable(product));
    if (n <= 0) return { ok: false, removed: 0, cost: 0 };
    const cost = n * BALANCE.spentFuelRemovalFee;
    this.p.stock[product] -= n;
    this.p.money -= cost;
    this.sim.emit('dispose', { product, removed: n, cost, player: this.id });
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
    this.p.reserves[product] = Math.max(0, Math.min(60, Math.round(minutes)));
  }

  /** Switches an own building's production off or on (info popup); an off building takes no input and emits nothing. */
  setOff(id, off) {
    const u = this.sim.unit(id);
    if (!u || !u.switchable || u.off === !!off) return { ok: false };
    if (u.owner !== this.id) return { ok: false, reason: 'notOwner' };
    if (!off) {
      const chk = this.canSwitchOn(id);
      if (!chk.ok) return chk;
    }
    if (off) { u.p.off = true; delete u.p.offBy; } else { delete u.p.off; delete u.p.offBy; }
    this.relink();
    this.sim.emit('toggle', { unit: u, player: this.id });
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
    const u = this.sim.unit(id);
    if (!u || !u.off || u.owner !== this.id) return { ok: false };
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
   * @returns {import('./simulation.js').Unit[]} the consumers switched off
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
    if (off.length) { this.relink(); this.sim.emit('shutdown', { units: off, player: this.id }); }
    return off;
  }

  // ---------- emission forecast (J1) ----------
  /**
   * Change of the own CO2 emission per minute if a building were placed here (placement hint): a polluter adds its
   * emission (after the own scrubbers around it), a scrubber removes part of the own neighbours' emission.
   */
  emissionDelta(slug, i, j, r = 0) {
    const def = DEF[slug];
    const size = footprintOf(slug, r);
    const rect = { i, j, w: size.w, d: size.d };
    const scrubbers = this.units.filter((u) => u.def.scrub && !u.off);
    let delta = 0;
    if (def.pollution > 0) delta += def.pollution * (1 - scrubOf(rect, scrubbers));
    if (def.scrub) {
      const extra = [...scrubbers, { rect, def, ratio: 1 }];
      for (const u of this.units) {
        if (u.def.pollution <= 0 || u.off) continue;
        const ur = (u.host ?? u).rect;
        delta -= u.def.pollution * u.ratio * (scrubOf(ur, extra) - scrubOf(ur, scrubbers));
      }
    }
    return delta;
  }

  /**
   * Recomputes links: attachments and their hosts, excavator–mine pairs, neighbouring scrubbers (own only: the CO2
   * score is per player), and the per-step groups and totals that only change when an own unit is added or removed.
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
      const h = this.sim.unit(u.p.host);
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
  /** A company that is out stands: nothing runs, nothing is emitted, the money stays as it was. */
  /**
   * Multiplayer, when the player goes out or the game ends (spec/multiplayer.md#kiesés-és-a-játék-vége): every own
   * unit is sold for half of its price (BALANCE.destroyRefund, rounded down per unit, like a demolition), credited to
   * the money. The sold units stay on the map, taking their place, but never produce again. A unit sold earlier is
   * skipped, so it can be called again. Returns the money credited.
   */
  /** Multiplayer: the money the sold units brought (half of their price each, see liquidate). */
  get soldFor() {
    let total = 0;
    for (const u of this.units) if (u.sold) total += Math.floor(u.p.paid * BALANCE.destroyRefund);
    return total;
  }

  liquidate() {
    let total = 0;
    for (const u of this.units) {
      if (u.sold) continue;
      u.p.sold = true;
      total += Math.floor(u.p.paid * BALANCE.destroyRefund);
    }
    this.p.money += total;
    this.standStill();
    this.sim.emit('liquidate', { player: this.id, total });
    return total;
  }

  standStill() {
    for (const u of this.units) { u.status = 'off'; u.ratio = 0; u.emission = 0; }
    this.rates = emptyRates();
  }

  /**
   * One logic step of dt seconds for this company (the Simulation runs the shared part: weather, market, time).
   * The weather of the step is sim.weatherNow.
   */
  step(dt) {
    if (this.out) { this.standStill(); return; }
    const m = dt / 60;
    const S = this.p.stock;
    const rates = emptyRates();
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
    const weatherFactor = (def) => this.sim.weatherFactor(def);

    // 1. Energy producers (they need fuel, never energy); wind stands in the rain, solar under snow (J10).
    const { producers } = this.links;
    allocate(producers, (u) => weatherFactor(u.def));
    for (const u of producers) {
      if (u.def.stopsIn && u.status === 'ok' && weatherFactor(u.def) < 1) u.status = u.def.stopsIn;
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

    // 5. Spent fuel stays until the player has it taken away (MARKET page, dispose).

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
    this.p.co2 += emission;
    // Carbon fee for every point emitted, as far as the money goes (J6).
    const fee = Math.min(this.p.money, emission * this.sim.carbonFee);
    this.p.money -= fee;
    this.p.carbonFees += fee;
    rates.carbonFee = fee / m;
    this.p.fogAcc += smog;

    for (const p of PRODUCTS) { rates.produced[p.key] = produced[p.key] / m; rates.consumed[p.key] = consumed[p.key] / m; }
    Object.assign(rates.demand, this.links.demand);
    rates.produced.energy = energy / m;
    rates.emission = emission / m;
    this.rates = rates;
  }
}
