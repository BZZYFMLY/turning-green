// Economy probe for the balance review (plans/economy-review.md). Uses the real rules engine (src/sim/simulation.js).
// Run: npm run economy            (all parts)
//      npm run economy -- units   (only the per-building table)
// Part 1: per-building economics at full rate (inputs and energy valued at their sale price = opportunity cost).
// Part 2: the carbon budget: the lethal CO2 level is a fixed total of points, so every polluter has a "$ per point".
// Part 3: scripted players (bots) with different strategies, simulated for hours of game time.
// The bots are simple and deterministic (fixed seed); they show tendencies, not optimal play.
import { Simulation, newGameState } from '../src/sim/simulation.js';
import { BALANCE } from '../src/config/balance.js';
import { PRODUCT, SELLABLE } from '../src/config/products.js';
import { DEF, TECHS } from '../src/config/buildings.js';
import { useFlatTerrain } from './terrainNode.js';
// the economy and the network do not depend on the terrain: a flat, empty map (sim/terrain/flatTerrain.js)
useFlatTerrain();

const part = process.argv[2] ?? 'all';
// Optional what-if values for the strategies run: FEE=perDay,max DEPTH=marketDepth (e.g. FEE=0.5,40 DEPTH=12000 = the first reform values)
if (process.env.FEE) [BALANCE.carbonFeePerDay, BALANCE.carbonFeeMax] = process.env.FEE.split(',').map(Number);
if (process.env.GREEN) [BALANCE.greenPerDay, BALANCE.greenPerBuild, BALANCE.greenFloor] = process.env.GREEN.split(',').map(Number);
if (process.env.DEPTH) BALANCE.marketDepth = Number(process.env.DEPTH);
const fmt = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '∞');
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
const BUDGET = BALANCE.co2Full * BALANCE.co2Lethal / 100;   // lethal total of CO2 points

// ---------------------------------------------------------------- 1. per-building economics
/** Net value per minute of one building at full rate; energy output after the 10% loss unless a transformer stands. */
function unitEconomics(slug, transformer = true) {
  const d = DEF[slug];
  const loss = transformer ? 1 : 1 - BALANCE.energyLoss;
  const out = Object.entries(d.produces).reduce((a, [k, q]) => a + q * (k === 'energy' ? loss : 1) * PRODUCT[k].price, 0);
  const inp = Object.entries(d.needs).reduce((a, [k, q]) => a + q * PRODUCT[k].price, 0);
  const spent = (d.produces.spentFuel ?? 0) * BALANCE.spentFuelRemovalFee;   // waste has to be taken away
  const net = out - inp - spent;
  const cost = d.build + d.unlock;
  return { slug, branch: d.branch ?? '-', tier: d.tier, cost, build: d.build, net, pollution: d.pollution,
    payback: net > 0 ? cost / net : Infinity, perPoint: d.pollution > 0 ? net / d.pollution : Infinity };
}

function partUnits() {
  console.log('\n## 1. Per-building economics (full rate, transformer present, inputs at sale price)\n');
  console.log(`${pad('building', 26)}${pad('branch', 8)}${lpad('cost $', 8)}${lpad('net $/min', 11)}${lpad('CO2/min', 9)}${lpad('payback min', 13)}${lpad('$ per CO2 pt', 14)}`);
  const rows = TECHS.filter((t) => t.kind === 'building').map((t) => unitEconomics(t.slug)).sort((a, b) => b.net - a.net);
  for (const r of rows) {
    console.log(`${pad(r.slug, 26)}${pad(r.branch, 8)}${lpad(r.cost, 8)}${lpad(fmt(r.net, 1), 11)}${lpad(r.pollution || '-', 9)}${lpad(fmt(r.payback), 13)}${lpad(r.pollution ? fmt(r.perPoint, 1) : '-', 14)}`);
  }
  // Energy only: what one unit of energy per minute costs to build, per technology (incl. its fuel chain).
  console.log('\n### Energy: build cost per 1 energy/min of NET capacity (fuel chain included, transformer present)\n');
  const chains = [
    ['wind-turbine', { 'wind-turbine': 1 }],
    ['solar-park', { 'solar-park': 1 }],
    ['solar-farm', { 'solar-farm': 1 }],
    ['powerplant + 1 coal mine', { powerplant: 1, 'coal-mine': 1 }],
    ['power-station + 4 coal mines', { 'power-station': 1, 'coal-mine': 4 }],
    ['nuclear (1 plant + 1 enrichment + 1 mine)', { 'nuclear-plant': 1, 'uranium-enrichment-plant': 1, 'uranium-mine': 1 }],
  ];
  console.log(`${pad('chain', 44)}${lpad('build $', 9)}${lpad('net energy/min', 16)}${lpad('$ per energy/min', 18)}${lpad('CO2/min', 9)}${lpad('CO2 per 100 energy', 20)}`);
  for (const [name, set] of chains) {
    let cost = 0, energy = 0, co2 = 0, coal = 0, ore = 0, rf = 0;
    for (const [slug, n] of Object.entries(set)) {
      const d = DEF[slug];
      cost += n * d.build;
      energy += n * ((d.produces.energy ?? 0) - (d.needs.energy ?? 0));
      co2 += n * d.pollution;
      coal += n * ((d.produces.coal ?? 0) - (d.needs.coal ?? 0));
      ore += n * ((d.produces.uraniumOre ?? 0) - (d.needs.uraniumOre ?? 0));
      rf += n * ((d.produces.reactorFuel ?? 0) - (d.needs.reactorFuel ?? 0));
    }
    const note = coal < 0 ? ` (coal short by ${-coal}/min)` : ore < 0 || rf < 0 ? ' (fuel short)' : '';
    console.log(`${pad(name + note, 44)}${lpad(cost, 9)}${lpad(fmt(energy, 1), 16)}${lpad(fmt(cost / energy, 1), 18)}${lpad(co2, 9)}${lpad(fmt(co2 / energy * 100, 1), 20)}`);
  }
}

/**
 * Return on investment of a building that gets its energy from solar parks (bought with it, pro rata):
 * net $/min per $ invested, and the doubling time if all income is reinvested (ln 2 / rate).
 */
function partRoi() {
  console.log('\n### Return per $ when the energy comes from solar parks bought with it (all income reinvested)\n');
  const solar = unitEconomics('solar-park');
  const perEnergy = DEF['solar-park'].build / DEF['solar-park'].produces.energy;   // $ of solar per 1 energy/min
  console.log(`${pad('building (+ its solar share)', 32)}${lpad('invest $', 10)}${lpad('net $/min', 11)}${lpad('% per min', 11)}${lpad('doubling min', 14)}${lpad('CO2/min', 9)}`);
  const rows = [];
  for (const t of TECHS.filter((x) => x.kind === 'building' && (Object.keys(x.produces).length))) {
    const d = DEF[t.slug];
    const e = (d.needs.energy ?? 0);
    const invest = d.build + d.unlock + e * perEnergy;
    const out = Object.entries(d.produces).reduce((a, [k, q]) => a + q * PRODUCT[k].price, 0);
    const inp = Object.entries(d.needs).filter(([k]) => k !== 'energy').reduce((a, [k, q]) => a + q * PRODUCT[k].price, 0);
    const net = out - inp - (d.produces.spentFuel ?? 0) * BALANCE.spentFuelRemovalFee;
    rows.push({ slug: t.slug, invest, net, rate: net / invest, co2: d.pollution });
  }
  rows.sort((a, b) => b.rate - a.rate);
  for (const r of rows) console.log(`${pad(r.slug, 32)}${lpad(Math.round(r.invest), 10)}${lpad(fmt(r.net, 1), 11)}${lpad(fmt(r.rate * 100, 2), 11)}${lpad(r.rate > 0 ? fmt(Math.log(2) / r.rate) : '-', 14)}${lpad(r.co2 || '-', 9)}`);
  void solar;
}

// ---------------------------------------------------------------- 2. carbon budget
function partBudget() {
  console.log(`\n## 2. Carbon budget: game over at ${BALANCE.co2Lethal}% = ${BUDGET} CO2 points in total (never decreases)\n`);
  console.log(`${pad('polluter', 26)}${lpad('CO2/min', 9)}${lpad('alone: min to 20%', 19)}${lpad('$ per point', 13)}${lpad('$ from the whole budget', 25)}${lpad('with wet scrubber', 19)}`);
  const wetCost = DEF.scrubbers.needs.energy * PRODUCT.energy.price;   // $/min of energy the scrubber burns
  const rows = TECHS.filter((t) => t.pollution > 0 && t.kind === 'building').map((t) => unitEconomics(t.slug)).sort((a, b) => b.perPoint - a.perPoint);
  for (const r of rows) {
    // one wet scrubber per polluter (-80%); its energy is a cost; one scrubber can serve several neighbours in practice
    const scrubbedPerPoint = (r.net - wetCost) / (r.pollution * (1 - DEF.scrubbers.scrub));
    console.log(`${pad(r.slug, 26)}${lpad(r.pollution, 9)}${lpad(fmt(BUDGET / r.pollution), 19)}${lpad(fmt(r.perPoint, 1), 13)}${lpad(fmt(r.perPoint * BUDGET), 25)}${lpad(fmt(scrubbedPerPoint, 1) + ' $/pt', 19)}`);
  }
}

// ---------------------------------------------------------------- 3. bots
const SEED = 7;
const MILESTONES = [50000, 150000, 300000, 600000];   // cumulative sales ($): the minute a bot reaches them
const STEP = 10;            // decision interval (game seconds)

/** Building places on a widening square spiral, 12 cells apart, away from the starting buildings. */
function* slots(step = 12) {
  for (let ring = 1; ring < 40; ring++) {
    for (let a = -ring; a <= ring; a++) {
      for (const [i, j] of [[a, -ring], [a, ring], [-ring, a], [ring, a]]) yield [i * step, j * step];
    }
  }
}

class Bot {
  constructor(name, think, opts = {}) {
    this.name = name;
    this.think = think;
    this.opts = opts;
    this.sim = new Simulation(newGameState(SEED));
    if (opts.destroyStarter) for (const u of [...this.sim.units]) if (u.def.pollution > 0 && !u.def.storage) this.sim.destroy(u.id);   // the warehouses stay: they hold the stock
    this.income = 0;
    this.spent = 0;
    this.sim.on('sell', (e) => { this.income += e.income; });
    this.places = [...slots(opts.spacing ?? 12)];
    this.next = 0;
    this.t = 0;
    this.log = [];
    this.notes = new Set();
    this.milestone = {};
  }
  get money() { return this.sim.money; }
  has(slug) { return this.sim.count(slug); }
  surplus(p) { return this.sim.rates.produced[p] - this.sim.links.demand[p]; }
  /** Unlocks (when needed) and builds one building if the money is there (keeps `reserve` $ back). */
  build(slug, reserve = 0) {
    const sim = this.sim, d = DEF[slug];
    const unlock = sim.isUnlocked(slug) ? 0 : d.unlock;
    if (!sim.isUnlocked(slug) && !sim.prereqMet(slug)) return null;
    if (sim.money < unlock + sim.buildPrice(slug) + reserve + 60) return null;   // + room for a decoration fine
    if (unlock) sim.unlock(slug);
    // Places are used in order: the pointer only moves on, so a search never re-checks the filled ones.
    for (let k = this.next; k < this.places.length; k++) {
      const [i, j] = this.places[k];
      const chk = sim.canPlace(slug, i, j);
      if (chk.reason === 'noMoney') return null;
      if (chk.ok) {
        const r = sim.build(slug, i, j);
        if (r.ok) { this.spent += r.unit.p.paid + unlock; this.next = k + 1; return r.unit; }
      }
    }
    return null;
  }
  /** A wet scrubber 1 free cell to the left of a building (one per polluter). */
  scrub(u) {
    const sim = this.sim;
    if (!sim.isUnlocked('scrubbers')) { if (sim.money < DEF.scrubbers.unlock + DEF.scrubbers.build + 100) return false; sim.unlock('scrubbers'); }
    if (sim.money < sim.buildPrice('scrubbers') + 60) return false;
    const r = sim.build('scrubbers', u.p.i - 2, u.p.j);
    if (r.ok) { this.spent += r.unit.p.paid; return true; }
    return false;
  }
  attach(slug, host) {
    const sim = this.sim;
    if (!sim.isUnlocked(slug)) { if (!sim.prereqMet(slug) || sim.money < DEF[slug].unlock + DEF[slug].build) return null; sim.unlock(slug); }
    const r = sim.build(slug, 0, 0, { host: host.id });
    return r.ok ? r.unit : null;
  }
  storage() {
    const sim = this.sim;
    if (sim.used() > sim.capacity() * 0.75) return this.build(sim.isUnlocked('loading-warehouse') || sim.money > 900 ? 'loading-warehouse' : 'warehouse');
    return null;
  }
  /** Sells a product only while its market is not flooded (price factor >= 0.75, except energy), or when the warehouse is nearly full. */
  smartSell() {
    const sim = this.sim, full = sim.used() > sim.capacity() * 0.85;
    for (const p of SELLABLE) {
      // energy is always sold: hoarding it only fills the warehouses, and a warehouse now pollutes
      if (!full && p.key !== 'energy' && sim.priceFactor(p.key) < 0.75) continue;
      sim.sell(p.key, Infinity);
    }
  }
  run(minutes) {
    const sim = this.sim;
    const marks = [30, 60, 120, 240, 360].filter((m) => m <= minutes);
    while (this.t < minutes * 60 && !sim.ended) {
      for (let k = 0; k < STEP / BALANCE.simStep; k++) sim.step(BALANCE.simStep);
      this.t += STEP;
      if (this.opts.smartSell) this.smartSell(); else sim.sellAll();
      sim.dispose('spentFuel', sim.stock('spentFuel'));
      for (const m of MILESTONES) if (this.milestone[m] === undefined && this.income >= m) this.milestone[m] = Math.round(this.t / 60);
      this.think(this);
      if (marks.includes(this.t / 60)) this.mark();
    }
    if (sim.ended) this.mark(true);
    return this;
  }
  mark(over = false) {
    const sim = this.sim;
    const emission = sim.units.reduce((a, u) => a + u.emission, 0);
    this.log.push({ min: Math.round(this.t / 60), over, money: Math.round(sim.money), income: Math.round(this.income), co2: sim.co2Percent,
      emission, fees: Math.round(sim.me.p.carbonFees), worth: Math.round(sim.money + 0.5 * sim.state.buildings.reduce((a, p) => a + p.paid, 0)), buildings: sim.units.filter((u) => !u.attached).length });
  }
}

// ---- strategies
/** Keeps energy positive with the given producer choice (force: add capacity anyway); returns true when it acted. */
function energy(bot, kind, force = false) {
  const sim = bot.sim;
  const bal = sim.energyBalance();
  if (!force && bal >= 4 && sim.stock('energy') > 40) return false;
  if (kind === 'fossil') {
    // Opening: a coal chain (mine + plant = $2000) does not fit the starting $1000; building the mine first
    // soft-locks the game (see the 'naive fossil' bot), so a wind turbine comes first until the chain is affordable.
    if (!sim.count('powerplant') && !sim.count('power-station') && sim.money < 2200) return !!bot.build('wind-turbine');
    if (bot.surplus('coal') < 10) return !!bot.build('coal-mine');
    if (sim.isUnlocked('power-station') || sim.money > 4500) { if (bot.surplus('coal') >= 40) return !!bot.build('power-station'); return !!bot.build('coal-mine'); }
    return !!bot.build('powerplant');
  }
  if (kind === 'nuclear') {
    if (!sim.count('nuclear-plant')) return energy(bot, 'clean', force);
    if (bot.surplus('reactorFuel') < 1 && bot.surplus('uraniumOre') < 8) return !!bot.build('uranium-mine');
    if (bot.surplus('reactorFuel') < 1) return !!bot.build('uranium-enrichment-plant');
    return !!bot.build('nuclear-plant');
  }
  // clean: the best $ per energy/min that is unlocked or unlockable
  if (!sim.count('transformer-station') && sim.count('wind-turbine') + sim.count('solar-park') >= 2) return !!bot.build('transformer-station');
  if (sim.money > 3200 && sim.prereqMet('solar-farm')) return !!bot.build('solar-farm');
  return !!(bot.build('solar-park') ?? bot.build('wind-turbine'));
}

/** Fossil profit: more extraction and processing, ignoring CO2. */
function fossilGrowth(bot, { scrubbers = false } = {}) {
  const sim = bot.sim;
  if (bot.storage()) return;
  if (energy(bot, 'fossil')) return;
  if (sim.count('coal-mine') && sim.isUnlocked('excavator') === false && sim.money > 1200) { const m = sim.unitsOf('coal-mine').find((u) => !u.excavator); if (m) bot.attach('excavator', m); }
  for (const m of sim.unitsOf('coal-mine')) if (!m.excavator && sim.isUnlocked('excavator') && sim.money > 800) bot.attach('excavator', m);
  let u = null;
  if (sim.prereqMet('oil-refinery') && bot.surplus('oil') >= 30 && sim.money > 4500) u = bot.build('oil-refinery');
  else if (sim.prereqMet('factory') && bot.surplus('coal') >= 10 && sim.money > 6000) u = bot.build('factory');
  else if (sim.prereqMet('oil-drilling-rig') && sim.money > 4500) u = bot.build('oil-drilling-rig');
  else if (!sim.count('transformer-station') && sim.money > 1300) u = bot.build('transformer-station');
  else if (sim.prereqMet('gas-drilling-rig') && sim.count('gas-drilling-rig') < sim.count('oil-pumpjack')) u = bot.build('gas-drilling-rig');
  else u = bot.build('oil-pumpjack');
  if (u && scrubbers && u.def.pollution > 0) bot.scrub(u);
  if (scrubbers) for (const p of sim.units) if (p.def.pollution > 0 && !p.attached && !p.scrubbers.length && sim.money > 2000) { if (bot.scrub(p)) break; }
}

/** Clean growth: only clean energy, sold as energy. */
function cleanGrowth(bot) {
  if (bot.storage()) return;
  energy(bot, 'clean');
  const sim = bot.sim;
  // with a surplus, keep adding clean capacity (energy is the only product)
  if (sim.money > 1200) energy(bot, 'clean', true);
}

/** Fossil until the CO2 reaches `at` %, then clean energy replaces the polluters, which are destroyed. */
function transition(at) {
  return (bot) => {
    const sim = bot.sim;
    if (sim.co2Percent < at) { fossilGrowth(bot); return; }
    if (!bot.notes.size) bot.notes.add(`switched at ${at}% (min ${Math.round(bot.t / 60)})`);
    // replace: keep building clean energy; destroy one polluter whenever the clean surplus covers its energy and the income allows
    if (bot.storage()) return;
    const polluters = sim.units.filter((u) => u.def.pollution > 0 && !u.def.storage && !u.attached).sort((a, b) => b.def.pollution - a.def.pollution);
    const p = polluters[0];
    if (p && sim.energyBalance() - (p.def.produces.energy ?? 0) > 2) { sim.destroy(p.id); return; }
    energy(bot, 'clean', true);
  };
}

/** Hybrid: clean energy powers oil and gas extraction (the extraction is what pollutes and pays). */
function hybridGrowth(bot) {
  const sim = bot.sim;
  if (bot.storage()) return;
  if (energy(bot, 'clean')) return;
  if (!sim.count('transformer-station') && sim.money > 1300) { bot.build('transformer-station'); return; }
  if (sim.prereqMet('oil-drilling-rig') && sim.money > 4500) { bot.build('oil-drilling-rig'); return; }
  if (sim.prereqMet('gas-drilling-rig') && sim.count('gas-drilling-rig') < sim.count('oil-pumpjack')) { bot.build('gas-drilling-rig'); return; }
  bot.build('oil-pumpjack');
}

/** Hybrid until the CO2 reaches `at` %, then the extraction is destroyed and only clean energy is built. */
function hybridThenClean(at) {
  return (bot) => {
    const sim = bot.sim;
    if (sim.co2Percent < at) { hybridGrowth(bot); return; }
    if (!bot.notes.size) bot.notes.add(`stopped extraction at ${at}% (min ${Math.round(bot.t / 60)})`);
    for (const u of sim.units.filter((x) => x.def.pollution > 0 && !x.def.storage && !x.attached)) sim.destroy(u.id);
    cleanGrowth(bot);
  };
}

function nuclearGrowth(bot) {
  const sim = bot.sim;
  if (bot.storage()) return;
  if (!sim.count('nuclear-plant')) { if (sim.co2Percent < 8) fossilGrowth(bot); else cleanGrowth(bot); if (sim.money > 26000) { bot.build('uranium-mine'); bot.build('uranium-enrichment-plant'); bot.build('nuclear-plant'); } return; }
  for (const p of sim.units.filter((u) => u.def.branch === 'fossil' && !u.attached)) { if (sim.energyBalance() - (p.def.produces.energy ?? 0) > 5) { sim.destroy(p.id); return; } }
  energy(bot, 'nuclear');
}

/** Clean opening (wind/solar), then the whole uranium chain and reactors as soon as the money is there; clean fills the gaps. */
function cleanThenNuclear(bot) {
  const sim = bot.sim;
  if (bot.storage()) return;
  const chainReady = sim.count('nuclear-plant') > 0;
  if (!chainReady) {
    const need = sim.count('uranium-mine') ? (sim.count('uranium-enrichment-plant') ? 0 : 1) : 2;
    const cost = (need >= 2 ? DEF['uranium-mine'].build + DEF['uranium-mine'].unlock : 0) + (need >= 1 ? DEF['uranium-enrichment-plant'].build + DEF['uranium-enrichment-plant'].unlock : 0) + DEF['nuclear-plant'].build + DEF['nuclear-plant'].unlock;
    // before 45 min it grows with clean energy; after that it saves for the chain and builds only what keeps the energy positive
    if (sim.money < cost * 1.05) { if (bot.t < 45 * 60) cleanGrowth(bot); else { bot.storage(); energy(bot, 'clean'); } return; }
  }
  // keep one reactor per enrichment line; more lines once the first reactor runs
  if (sim.count('uranium-mine') < 2 && (!sim.count('uranium-mine') || (bot.surplus('uraniumOre') < 8 && bot.surplus('reactorFuel') < 1))) { if (bot.build('uranium-mine')) return; }
  if (!sim.count('uranium-enrichment-plant') || bot.surplus('reactorFuel') < 1) { if (bot.build('uranium-enrichment-plant')) return; }
  if (sim.count('nuclear-plant') < sim.count('uranium-enrichment-plant')) { if (bot.build('nuclear-plant')) return; }
  energy(bot, 'clean');
}

function partBots(minutes = 360) {
  console.log(`\n## 3. Scripted players, ${minutes} min of game time (${minutes / 2} game days), seed ${SEED}\n`);
  const naive = (b) => { if (b.sim.energyBalance() < 4 && b.sim.stock('energy') < 40) { if (b.surplus('coal') < 10) b.build('coal-mine'); else b.build('powerplant'); } };
  const bots = [
    new Bot('naive fossil opening (coal mine first)', naive),
    new Bot('fossil greed', (b) => fossilGrowth(b)),
    new Bot('fossil + wet scrubbers', (b) => fossilGrowth(b, { scrubbers: true })),
    new Bot('clean only (keeps the starter pumpjack)', cleanGrowth),
    new Bot('clean only (pumpjack destroyed)', cleanGrowth, { destroyStarter: true }),
    new Bot('hybrid: clean energy + oil/gas extraction', hybridGrowth),
    new Bot('hybrid, extraction stopped at 10%', hybridThenClean(10)),
    new Bot('hybrid, extraction stopped at 16%', hybridThenClean(16)),
    new Bot('transition at 8%', transition(8)),
    new Bot('transition at 14%', transition(14)),
    new Bot('nuclear', nuclearGrowth),
  ];
  for (const b of bots) {
    b.run(minutes);
    console.log(`### ${b.name}${b.notes.size ? `  (${[...b.notes][0]})` : ''}`);
    console.log(`${lpad('min', 5)}${lpad('money $', 11)}${lpad('sold $ total', 14)}${lpad('CO2 %', 8)}${lpad('CO2/min now', 13)}${lpad('buildings', 11)}`);
    for (const r of b.log) console.log(`${lpad(r.min, 5)}${lpad(r.money, 11)}${lpad(r.income, 14)}${lpad(r.co2.toFixed(2), 8)}${lpad(r.emission.toFixed(1), 13)}${lpad(r.buildings, 11)}${r.over ? '   GAME OVER' : ''}`);
    console.log('');
  }
}

// ---- strategies of the economy-reform measurement (part 4)
/** Switches a polluting producer off when the carbon fee (and its energy) costs more than what it sells for. */
function feeAware(bot) {
  const sim = bot.sim, fee = sim.carbonFee;
  for (const u of sim.units) {
    if (u.attached || !u.def.pollution || u.def.storage || !u.switchable || u.off) continue;
    const value = Object.entries(u.def.produces).reduce((a, [p, q]) => a + (PRODUCT[p].sellable ? q * sim.sellPrice(p) : 0), 0) * (u.excavator ? 1.5 : 1);
    const cost = u.def.pollution * (1 - (u.scrub ?? 0)) * fee + (u.def.needs.energy ?? 0) * PRODUCT.energy.price;
    if (value < cost) { sim.setOff(u.id, true); bot.notes.add('switched unprofitable polluters off'); }
  }
}

/** Fossil growth until the carbon fee eats `share` of the income of the last 10 minutes, then clean replaces it. */
function feeExit(share) {
  let last = { t: 0, income: 0, fees: 0 }, switched = false;
  return (bot) => {
    const sim = bot.sim;
    if (!switched && bot.t - last.t >= 600) {
      const dInc = bot.income - last.income, dFee = sim.me.p.carbonFees - last.fees;
      if (dInc > 0 && dFee / (dInc + dFee) > share) { switched = true; bot.notes.add(`left fossil at min ${Math.round(bot.t / 60)}: fee ${Math.round(100 * dFee / dInc)}% of income`); }
      last = { t: bot.t, income: bot.income, fees: sim.me.p.carbonFees };
    }
    if (!switched) { fossilGrowth(bot); return; }
    transition(0)(bot);
  };
}

/** Clean growth that alternates wind and solar (the weather takes only one of them at a time). */
function cleanMixed(bot) {
  const sim = bot.sim;
  if (bot.storage()) return;
  if (!sim.count('transformer-station') && sim.count('wind-turbine') + sim.count('solar-park') >= 2) { bot.build('transformer-station'); return; }
  if (sim.energyBalance() >= 4 && sim.stock('energy') > 40 && sim.money < 1500) return;
  const kind = sim.count('wind-turbine') <= sim.count('solar-park') + sim.count('solar-farm') ? 'wind-turbine' : (sim.money > 3200 && sim.prereqMet('solar-farm') ? 'solar-farm' : 'solar-park');
  bot.build(kind);
}

/** Clean energy plus a big warehouse buffer (a rainy or snowy spell is bridged from storage). */
function cleanBuffered(bot) {
  const sim = bot.sim;
  if (sim.count('warehouse') + sim.count('loading-warehouse') < 2 && sim.money > 900) { bot.build('warehouse'); return; }
  cleanMixed(bot);
}

/** Fossil extraction + dry scrubbers (cheap) at every polluter. */
function fossilDry(bot) {
  const sim = bot.sim;
  fossilGrowth(bot);
  for (const p of sim.units) {
    if (p.def.pollution <= 0 || p.attached || p.scrubbers.length || sim.money < 1200) continue;
    if (!sim.isUnlocked('scrubber-dry')) { if (sim.money < DEF['scrubber-dry'].unlock + DEF['scrubber-dry'].build + 100) break; sim.unlock('scrubber-dry'); }
    const r = sim.build('scrubber-dry', p.p.i - 2, p.p.j);
    if (r.ok) { bot.spent += r.unit.p.paid; break; }
  }
}

/** One wet scrubber placed where it reaches the most uncleaned polluters (range BALANCE.scrubRange). */
function scrubCluster(bot) {
  const sim = bot.sim, R = BALANCE.scrubRange;
  const gap = (a, b) => Math.max(0, b.i - (a.i + a.w), a.i - (b.i + b.w), b.j - (a.j + a.d), a.j - (b.j + b.d));
  const bare = sim.units.filter((u) => u.def.pollution > 0 && !u.attached && !u.scrubbers.length);
  if (!bare.length || sim.money < 2500) return;
  const anchor = bare[0];
  if (!sim.isUnlocked('scrubbers')) { if (sim.money < DEF.scrubbers.unlock + DEF.scrubbers.build + 500) return; sim.unlock('scrubbers'); }
  const size = DEF.scrubbers; let best = null;
  for (let di = -(size.w + R); di <= anchor.rect.w + R; di++) for (let dj = -(size.d + R); dj <= anchor.rect.d + R; dj++) {
    const i = anchor.p.i + di, j = anchor.p.j + dj;
    if (!sim.canPlace('scrubbers', i, j).ok) continue;
    const r = { i, j, w: size.w, d: size.d };
    const covers = bare.filter((u) => gap(r, u.rect) <= R).length;
    if (covers && (!best || covers > best.covers)) best = { i, j, covers };
  }
  if (best && sim.build('scrubbers', best.i, best.j).ok) bot.notes.add('wet scrubbers placed to cover several polluters');
}

function partStrategies(minutes = 240) {
  console.log(`\n## 4. Strategies on the reformed economy, ${minutes} min (${minutes / 2} game days), seed ${SEED}\n`);
  console.log(`Carbon fee: ${BALANCE.carbonFeePerDay} $/pt/day (max ${BALANCE.carbonFeeMax}), market depth ${BALANCE.marketDepth}. "fees" = carbon fees paid so far.\n`);
  const bots = [
    new Bot('A. fossil greed, sells everything at once', fossilGrowth),
    new Bot('B. fossil greed, sells only on healthy markets', fossilGrowth, { smartSell: true }),
    new Bot('C. fossil, unprofitable polluters switched off', (b) => { fossilGrowth(b); feeAware(b); }, { smartSell: true }),
    new Bot('D. fossil + dry scrubbers', fossilDry, { smartSell: true }),
    new Bot('E. fossil, exit to clean when the fee eats 25% of income', feeExit(0.25), { smartSell: true }),
    new Bot('F. clean only, wind + solar mixed', cleanMixed, { smartSell: true }),
    new Bot('G. clean + warehouse buffer', cleanBuffered, { smartSell: true }),
    new Bot('M. fossil, buildings 12 cells apart, wet scrubbers (1 per polluter)', (b) => fossilGrowth(b, { scrubbers: true }), { smartSell: true }),
    new Bot('N. fossil, buildings 5 cells apart, wet scrubbers cover several', (b) => { fossilGrowth(b); scrubCluster(b); }, { smartSell: true, spacing: 5 }),
    new Bot('O. fossil, buildings 5 cells apart, no scrubbers', fossilGrowth, { smartSell: true, spacing: 5 }),
    new Bot('Q. nuclear chain, starter pumpjack destroyed', cleanThenNuclear, { smartSell: true, destroyStarter: true }),
    new Bot('J. fossil, transition to clean at 8% CO2', transition(8), { smartSell: true }),
    new Bot('K. fossil, transition to clean at 14% CO2', transition(14), { smartSell: true }),
    new Bot('L. clean only, starter pumpjack destroyed', cleanMixed, { smartSell: true, destroyStarter: true }),
    new Bot('H. hybrid (clean energy, oil/gas extraction), fee-aware', (b) => { hybridGrowth(b); feeAware(b); }, { smartSell: true }),
    new Bot('I. nuclear', nuclearGrowth, { smartSell: true }),
    new Bot('P. clean opening, nuclear chain as soon as it is affordable', cleanThenNuclear, { smartSell: true }),
  ];
  const marks = [30, 60, 120, 240, 360].filter((m) => m <= minutes);
  const summary = [];
  // ONLY=F,J,P runs just the strategies with these letters
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const b of bots) {
    if (only && !only.includes(b.name[0])) continue;
    b.run(minutes);
    console.log(`### ${b.name}${b.notes.size ? `  (${[...b.notes].join('; ')})` : ''}`);
    console.log(`${lpad('min', 5)}${lpad('money $', 11)}${lpad('sold $ total', 14)}${lpad('fees $', 10)}${lpad('CO2 %', 8)}${lpad('CO2/min', 9)}${lpad('buildings', 11)}`);
    for (const r of b.log) console.log(`${lpad(r.min, 5)}${lpad(r.money, 11)}${lpad(r.income, 14)}${lpad(r.fees, 10)}${lpad(r.co2.toFixed(2), 8)}${lpad(r.emission.toFixed(1), 9)}${lpad(r.buildings, 11)}${r.over ? '   GAME OVER' : ''}`);
    console.log('');
    const l = b.log[b.log.length - 1];
    summary.push({ name: b.name, ...l });
  }
  console.log('### Time to cumulative sales (minute): ' + MILESTONES.map((m) => `${m / 1000}k`).join(' / ') + '\n');
  for (const b of bots) if (!only || only.includes(b.name[0])) console.log(`${pad(b.name, 62)}${MILESTONES.map((m) => lpad(b.milestone[m] ?? '-', 7)).join('')}`);
  console.log('\n### Summary\n');
  console.log(`${pad('strategy', 62)}${lpad('end min', 8)}${lpad('worth $', 10)}${lpad('money $', 10)}${lpad('sold $', 11)}${lpad('fees $', 9)}${lpad('CO2 %', 7)}${lpad('bldgs', 7)}  result`);
  for (const r of summary) console.log(`${pad(r.name, 62)}${lpad(r.min, 8)}${lpad(r.worth, 10)}${lpad(r.money, 10)}${lpad(r.income, 11)}${lpad(r.fees, 9)}${lpad(r.co2.toFixed(1), 7)}${lpad(r.buildings, 7)}  ${r.over ? 'GAME OVER' : 'survived'}`);
}

if (part === 'all' || part === 'units') { partUnits(); partRoi(); }
if (part === 'all' || part === 'budget') partBudget();
if (part === 'all' || part === 'bots') partBots(Number(process.argv[3] ?? 360));
if (part === 'strategies') partStrategies(Number(process.argv[3] ?? 240));
