// Balance and rule checks for the renderer-independent logic (no browser needed).
// Run: npm run simulate. Prints each scenario and fails with exit code 1 if a spec example does not hold.
import { Simulation, newGameState, migrateState, SOLO_PLAYER, homesFor } from '../src/sim/simulation.js';
import { applyCommand } from '../src/sim/commands.js';
import { parseSeed, randomSeed, SEED_MAX } from '../src/state/seed.js';
import { rankingRows } from '../src/session/ranking.js';
import { CHAINS } from '../src/config/buildings.js';
import { BALANCE } from '../src/config/balance.js';
import { PRODUCT } from '../src/config/products.js';
import { DEF } from '../src/config/buildings.js';
import { useFlatTerrain, realTerrain } from './terrainNode.js';
import { mapHash, buildMapSync } from '../src/sim/terrain/map.js';
import { WORLD_SIZES } from '../src/config/worldSizes.js';

// The rules are checked on a flat, empty map (sim/terrain/flatTerrain.js), so the hand-picked spots and prices stay;
// the terrain's own rules have their own checks on the real map (below, "Terrain").
useFlatTerrain();

let failed = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!cond) failed++;
};
const run = (sim, seconds) => { for (let t = 0; t < seconds; t += BALANCE.simStep) sim.step(BALANCE.simStep); };
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
/** A sim with the starting state but no buildings. */
const empty = (extra = {}) => {
  const s = newGameState(1);
  s.buildings = []; s.nextId = 1;
  // Company fields (money, stock, …) go to the single player, the others to the shared state.
  for (const [k, v] of Object.entries(extra)) (k in s.players[0] ? s.players[0] : s)[k] = v;
  return new Simulation(s);
};
const place = (sim, slug, i, j, host) => {
  if (!sim.isUnlocked(slug)) sim.debugSet({ unlocked: [...sim.me.p.unlocked, slug] });
  sim.debugSet({ money: sim.money + 1e6 });
  // These scenarios test the economy at hand-picked spots; that industrial roads block building has its own checks.
  const blocks = sim.industry.blockedRect;
  sim.industry.blockedRect = () => false;
  const r = sim.build(slug, i, j, { host: host?.id });
  sim.industry.blockedRect = blocks;
  sim.debugSet({ money: sim.money - 1e6 });
  if (!r.ok) throw new Error(`${slug} at ${i},${j}: ${r.reason}`);
  return r.unit;
};

// 1. Starting state: energy lasts 30 minutes (pumpjack 3 + warehouse 2 per minute), 240 oil by then.
{
  const sim = new Simulation(newGameState(1));
  let t = 0;
  while (sim.me.p.stock.energy > 0.001 && t < 3600) { sim.step(BALANCE.simStep); t += BALANCE.simStep; }
  check('starts with an oil pumpjack and a warehouse', sim.units.map((u) => u.p.slug).join() === 'oil-pumpjack,warehouse');
  check('start energy lasts 30 min', near(t / 60, 30, 0.02), `${(t / 60).toFixed(2)} min`);
  check('240 oil pumped meanwhile', near(sim.me.p.stock.oil, 240, 0.03), sim.me.p.stock.oil.toFixed(1));
  run(sim, 60);
  check('without stored energy and production every consumer is switched off', sim.units.every((u) => u.off && u.p.offBy === 'energy' && u.status === 'energyOff' && u.ratio === 0));
  check('they cannot be switched on again without an energy surplus', sim.setOff(1, false).reason === 'noEnergySurplus' && sim.units[0].off);
}

// 2. Energy shortage (rule of 2026-12-06): with the storage empty, as many consumers as possible keep running at
//    full power, the rest are switched off and must be switched on by hand once the production can sustain them.
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 0, coal: 1000 } });
  const w1 = place(sim, 'warehouse', 20, 0), w2 = place(sim, 'loading-warehouse', 30, 0);
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'transformer-station', 0, 10);
  place(sim, 'solar-park', 10, 10);
  // 15 energy/min for factory (20) and two warehouses (2 + 2): the two warehouses stay on (most consumers), the factory goes off.
  const events = [];
  sim.on('shutdown', (e) => events.push(e.units.map((u) => u.slug).join()));
  run(sim, 6);
  check('storage empty: the most consumers stay on, at full power', w1.ratio === 1 && w2.ratio === 1 && f.off && f.p.offBy === 'energy' && f.status === 'energyOff',
    `factory ${f.status}, warehouses ${w1.ratio} / ${w2.ratio}`);
  check('the shutdown is announced once', events.length === 1 && events[0] === 'factory', JSON.stringify(events));
  check('no surplus for the factory (15 - 4 = 11 < 20) and no stored energy: it cannot be switched on', sim.canSwitchOn(f.id).reason === 'noEnergySurplus' && !sim.setOff(f.id, false).ok);
  // the factory (20) is short by the deficit: 5 minutes of it in stock lets it go back on; it runs on the stock and stops again when it is empty.
  const deficit = 20 - (DEF['solar-park'].produces.energy - 4), need = deficit * 5;
  sim.debugSet({ stock: { energy: need - 1 } });
  check('less than 5 minutes of the deficit stored: still not', !sim.canSwitchOn(f.id).ok && near(sim.canSwitchOn(f.id).storedNeeded, need, 1e-6));
  sim.debugSet({ stock: { energy: need + 1 } });
  check('5 minutes of stored energy for the deficit: it can be switched on, and runs at full power', sim.setOff(f.id, false).ok && (run(sim, 1), f.ratio === 1 && !f.off));
  run(sim, 60 * 6);
  check('when the stock runs dry again, the energy rule switches it off again', f.off && f.p.offBy === 'energy');
  sim.debugSet({ stock: { energy: 0 } });
  place(sim, 'solar-park', 40, 10);   // +15 -> surplus 26
  run(sim, 1);
  check('with enough surplus it can be switched on by hand, and runs', sim.setOff(f.id, false).ok && (run(sim, 1), f.ratio === 1 && !f.off));
}
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 0, coal: 400 } });
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'wind-turbine', 0, 10); // 12/min, -10% loss without transformer = 10.8
  run(sim, 6);
  check('factory 20 energy on 10.8 energy: switched off', f.off && f.ratio === 0, f.status);
  check('no storage: production is lost', sim.me.p.stock.goods === 0);
}
{
  // While there is stored energy, every consumer runs at full power and the storage pays the deficit.
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 100, coal: 400 } });
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'wind-turbine', 0, 10);
  run(sim, 6);
  check('stored energy covers the deficit at full power', f.ratio === 1 && !f.off && near(sim.stock('energy'), 100 - (20 - 10.8) * 0.1, 0.01), sim.stock('energy').toFixed(2));
  check('a player-switched building is "off", not "energyOff"', (sim.setOff(f.id, true), run(sim, 1), f.status === 'off' && !f.p.offBy));
}

// 3. Full warehouses: stock does not grow.
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 0, coal: 495 } });
  place(sim, 'warehouse', 0, 0);
  place(sim, 'solar-park', 10, 0); place(sim, 'transformer-station', 20, 0);
  place(sim, 'coal-mine', 0, 10);
  run(sim, 600);
  check('storage capped at 500', sim.used() <= 500 + 1e-6, sim.used().toFixed(2));
}

// 4. Selling keeps the operating reserve (5 minutes of consumption).
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 100, coal: 100 } });
  place(sim, 'warehouse', 0, 0); place(sim, 'powerplant', 10, 0); // coal 6/min -> reserve 30
  const K = sim.marketDepth('coal');
  const r = sim.sell('coal', 1000);
  check('cannot sell below the reserve', r.sold === 70 && sim.me.p.stock.coal === 30, `sold ${r.sold}`);
  check('income = price integrated over the falling price', near(r.income, PRODUCT.coal.price * K * Math.log((K + 70) / K), 1e-9) && r.income < 70 * PRODUCT.coal.price, `${r.income.toFixed(2)}`);
}

// 5. Scrubbers: multiplicative stacking, capped at 90%; they reach buildings up to BALANCE.scrubRange (3) free cells away.
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 400 } });
  place(sim, 'warehouse', 40, 40);
  const pp = place(sim, 'powerplant', 0, 0);           // 3x3 at 0..2
  sim.debugSet({ stock: { coal: 400 } });
  sim.debugSet({ unlocked: [...sim.me.p.unlocked, 'scrubbers'] });
  check('buildings may not touch: 1 free cell is required', sim.canPlace('scrubbers', 3, 0).reason === 'tooClose' &&
    sim.canPlace('scrubbers', 3, 3).reason === 'tooClose');
  place(sim, 'scrubbers', 4, 0);                        // wet, right side, 1 cell gap
  run(sim, 1);
  check('one wet scrubber 1 cell away -> CO2 -40%, smog -80%', near(pp.scrub, 0.4, 0.001) && near(pp.smogScrub, 0.8, 0.001), `${pp.scrub.toFixed(3)} / ${pp.smogScrub.toFixed(3)}`);
  place(sim, 'scrubber-dry', -3, 0);                    // dry, left side
  run(sim, 1);
  check('wet + dry multiply: CO2 -52%, smog -90% (cap)', near(pp.scrub, 0.52, 0.001) && near(pp.smogScrub, 0.9, 0.001), `${pp.scrub.toFixed(3)} / ${pp.smogScrub.toFixed(3)}`);
  place(sim, 'scrubbers', 0, 4);                        // second wet, below
  run(sim, 1);
  check('a second wet scrubber: CO2 -71%', near(pp.scrub, 0.712, 0.001), pp.scrub.toFixed(3));
  const far = place(sim, 'powerplant', 20, 0);
  place(sim, 'scrubbers', 28, 0);                       // 5 free cells away: out of range
  const near3 = place(sim, 'powerplant', 20, 12);
  place(sim, 'scrubbers', 26, 12);                      // 3 free cells away: still in range
  sim.debugSet({ stock: { coal: 400 } });
  run(sim, 1);
  check('a scrubber 5 cells away does not clean', far.scrub === 0, far.scrub.toFixed(3));
  check('a scrubber 3 cells away still cleans (CO2 -40%)', near(near3.scrub, 0.4, 0.001), near3.scrub.toFixed(3));
  // Old saves: touching buildings stay and are still scrubbed.
  const st = newGameState(1);
  st.buildings.push({ id: 10, slug: 'powerplant', i: 20, j: 20, paid: 0, owner: SOLO_PLAYER }, { id: 11, slug: 'scrubbers', i: 23, j: 20, paid: 0, owner: SOLO_PLAYER });
  st.nextId = 12;
  const old = new Simulation(st);
  old.debugSet({ stock: { energy: 100, coal: 100 } });
  run(old, 1);
  check('touching buildings of an old save are kept and scrubbed', near(old.unit(10).scrub, 0.4, 0.001));
}

// 6. Attachments: the excavator stands on a mine (+50%), vehicles stand at warehouses; places are limited.
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 400 } });
  const lw = place(sim, 'loading-warehouse', 40, 40);
  const mine = place(sim, 'coal-mine', 0, 0);
  const ex1 = place(sim, 'excavator', 0, 0, mine);
  const second = sim.canAttach('excavator', mine.id);
  check('excavator stands on the mine, takes no cells', ex1.host === mine && mine.excavator === ex1 && ex1.mine === mine && sim.occupiedBy(0, 0, 7, 6).length === 1);
  check('a mine takes only 1 excavator', !second.ok && second.reason === 'slotTaken');
  check('not on the ground', sim.build('excavator', 20, 20).reason === 'needsHost');
  run(sim, 6);
  check('mine output +50%', near(sim.rates.produced.coal, 15, 0.01), sim.rates.produced.coal.toFixed(2));
  const umine = place(sim, 'uranium-mine', 20, 0);
  place(sim, 'excavator', 0, 0, umine);
  run(sim, 6);
  check('uranium mine with an excavator +50%', near(sim.rates.produced.uraniumOre, 12, 0.01), sim.rates.produced.uraniumOre.toFixed(2));
  const wh = place(sim, 'warehouse', 0, 20);
  sim.debugSet({ unlocked: [...sim.me.p.unlocked, 'truck', 'tanker-truck', 'semi-truck'] });
  place(sim, 'truck', 0, 0, wh);
  check('a warehouse takes 1 vehicle', sim.canAttach('tanker-truck', wh.id).reason === 'slotTaken');
  check('no semi truck at a small warehouse', sim.canAttach('semi-truck', wh.id).reason === 'needsHost');
  place(sim, 'tanker-truck', 0, 0, lw);
  place(sim, 'semi-truck', 0, 0, lw);
  check('a loading warehouse takes 1 small + 1 large', sim.canAttach('truck', lw.id).reason === 'slotTaken' && sim.canAttach('semi-truck', lw.id).reason === 'slotTaken');
  check('vehicle bonus +1% each', near(sim.vehicleBonus(), 0.03, 0.001), sim.vehicleBonus().toFixed(2));
  const before = sim.units.length;
  const money = sim.money;
  const d = sim.destroy(lw.id);
  check('destroying the host removes what stands on it, with half refunds', sim.units.length === before - 3 && near(sim.money - money, d.refund + d.refundAttached, 0.001) && d.refundAttached > 0);
}
// Old saves: free-standing excavators and vehicles are removed and fully refunded.
{
  const st = newGameState(1);
  st.buildings.push({ id: 9, slug: 'truck', i: 20, j: 20, paid: 750, owner: SOLO_PLAYER });
  const sim = new Simulation(st);
  check('old free-standing vehicle refunded on load', !sim.units.some((u) => u.p.slug === 'truck') && sim.money === 1000 + 750);
}

// 7. Fog level examples (spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat).
{
  const sim = new Simulation(newGameState(1));
  sim.debugSet({ stock: { energy: 400 }, unlocked: [...sim.me.p.unlocked, 'transformer-station'] }); place(sim, 'solar-farm', 20, 20);
  place(sim, 'transformer-station', 30, 20);
  run(sim, 600);
  check('start (1 pumpjack, 3/min) -> f ~ 0.06', near(sim.fogLevel(), 0.06, 0.05), sim.fogLevel().toFixed(3));
}

// 8. Specialization: the leading branch gets -10%, ties none.
{
  const sim = new Simulation(newGameState(1));
  check('starting pumpjack does not specialize', sim.specialization() === null);
  place(sim, 'wind-turbine', 20, 20);
  check('clean leads -> 10% off wind (on top of the falling green price)', sim.buildPrice('wind-turbine') === Math.round(DEF['wind-turbine'].build * 0.9 * sim.greenFactor) && sim.buildPrice('coal-mine') === DEF['coal-mine'].build);
  place(sim, 'oil-pumpjack', 30, 30);
  check('tie -> no discount', sim.specialization() === null);
}

// 9. Spent fuel takes 10 storage places per unit; removal fee; the reactor stops when the storage is full.
{
  const sim = empty({ money: 0, stock: { ...newGameState().players[0].stock, reactorFuel: 100, energy: 0 } });
  place(sim, 'loading-warehouse', 30, 30);             // 1000 places
  const n = place(sim, 'nuclear-plant', 0, 0);
  run(sim, 60);
  check('1 spent fuel takes 10 places', near(sim.used(), sim.stock('reactorFuel') + sim.stock('spentFuel') * 10 + sim.stock('energy'), 1e-9) &&
    near(sim.stock('spentFuel'), 1, 0.01), sim.used().toFixed(1));
  run(sim, 60 * 120);
  // Reactor fuel, spent fuel and the reactor's own energy share the 1000 places; the warehouse's energy use frees a trickle.
  check('without money a full storage throttles the reactor', n.ratio < 0.5 && n.status === 'spentFull' && near(sim.used(), sim.capacity(), 0.001),
    `${sim.used().toFixed(1)} / ${sim.capacity()}, spent ${sim.stock('spentFuel').toFixed(1)}`);
  const spent = sim.stock('spentFuel');
  sim.debugSet({ money: 5000 });
  run(sim, 1);
  check('spent fuel is never taken away automatically', sim.stock('spentFuel') >= spent - 1e-9, sim.stock('spentFuel').toFixed(2));
  sim.sellAll();
  check('SELL ALL leaves the spent fuel', sim.stock('spentFuel') >= spent - 0.5);
  sim.debugSet({ money: 10 * BALANCE.spentFuelRemovalFee });
  const before = sim.stock('spentFuel');
  const d = sim.dispose('spentFuel', 1000);
  check(`taking it away costs $${BALANCE.spentFuelRemovalFee} each, as far as the money goes`, d.removed === 10 && d.cost === 10 * BALANCE.spentFuelRemovalFee && sim.money === 0 &&
    near(sim.stock('spentFuel'), before - 10, 1e-9), `${d.removed} removed`);
  check('other products cannot be disposed of', sim.dispose('coal', 5).removed === 0);
}

// 9a. Rotation: an odd quarter turn swaps the footprint; gap, scrubbing and saves use the turned size.
{
  const sim = empty({ stock: { ...newGameState().players[0].stock, energy: 400 } });
  const wt = place(sim, 'wind-turbine', 0, 0);                     // 6x3
  const wt2 = (() => { sim.debugSet({ money: 1e6 }); const r = sim.build('wind-turbine', 20, 0, { r: 1 }); return r.unit; })();
  check('a turned wind turbine takes 3x6 cells', wt.rect.w === 6 && wt.rect.d === 3 && wt2.rect.w === 3 && wt2.rect.d === 6 &&
    sim.occupiedBy(21, 5).length === 1 && sim.occupiedBy(23, 0).length === 0);
  // turned turbine: columns 20..22 -> column 23 touches it, column 24 leaves the 1 free cell
  check('the gap is measured from the turned footprint', sim.canPlace('warehouse', 23, 0).reason === 'tooClose' &&
    sim.canPlace('warehouse', 24, 0).reason !== 'tooClose');
  check('a turn of 2 keeps the footprint, 3 swaps it', (() => { const r = sim.canPlace('wind-turbine', 0, 20, 3); return r.ok; })() &&
    sim.build('wind-turbine', 0, 20, { r: 2 }).unit.rect.w === 6);
  check('rotation is stored only when turned', !('r' in wt.p) && wt2.p.r === 1);
  const pp = place(sim, 'powerplant', 40, 40);
  sim.debugSet({ money: 1e6, unlocked: [...sim.me.p.unlocked, 'scrubber-dry'] });
  const dry = sim.build('scrubber-dry', 44, 40, { r: 1 }).unit;     // 2x3 turned -> 3x2, 1 cell right of the plant
  run(sim, 1);
  check('a turned scrubber cleans from its turned footprint', dry.rect.w === 3 && near(pp.scrub, 0.2, 0.001), pp.scrub.toFixed(3));
  const loaded = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())));
  check('a turned building keeps its turn after save and load', loaded.unit(wt2.id).rect.d === 6 && loaded.unit(wt2.id).rot === 1);
  const st = sim.snapshot();
  st.buildings[0].r = 7; st.buildings[1].r = 'x';
  const fixed = migrateState(st);
  check('an invalid turn of a save is dropped', !('r' in fixed.buildings[0]) && !('r' in fixed.buildings[1]));
}

// 9c. Economy review (plans/economy-review.md): saturation, green prices, carbon fee, weather, switching off, forecast.
{
  // J2: the price falls with what was sold lately and recovers; selling in parts gives the same as at once.
  const a = new Simulation(newGameState(1)), b = new Simulation(newGameState(1));
  a.debugSet({ stock: { oil: 600 } }); b.debugSet({ stock: { oil: 600 } });
  const one = a.sell('oil', 500).income;
  let parts = 0; for (let k = 0; k < 5; k++) parts += b.sell('oil', 100).income;
  check('selling in parts = selling at once (no splitting trick)', near(one, parts, 1e-9), `${one.toFixed(1)} vs ${parts.toFixed(1)}`);
  const f0 = a.priceFactor('oil');
  run(a, BALANCE.marketHalfLife);
  const f1 = a.priceFactor('oil');
  check('a flooded market recovers: half of the recent sales forgotten per half-life', f0 < 1 && near(1 / f1 - 1, (1 / f0 - 1) / 2, 0.01), `${f0.toFixed(3)} -> ${f1.toFixed(3)}`);
  check('other products are not affected', a.priceFactor('coal') === 1);

  // J4: clean buildings get cheaper with time and with every clean building built, down to the floor.
  const g = new Simulation(newGameState(1));
  const p0 = g.buildPrice('solar-park');
  run(g, BALANCE.secondsPerDay * 10);
  const p10 = g.buildPrice('solar-park');
  place(g, 'solar-park', 30, 30);
  check('green price: per day and per clean building', p0 === DEF['solar-park'].build && near(p10, 1000 * BALANCE.greenPerDay ** 10, 0.002) &&
    near(g.greenFactor, BALANCE.greenPerDay ** 10 * BALANCE.greenPerBuild, 0.002) && g.buildPrice('coal-mine') === DEF['coal-mine'].build, `${p0} -> ${p10} -> ${g.buildPrice('solar-park')}`);
  g.state.elapsed = BALANCE.secondsPerDay * 400;
  check('green price never below the floor', g.greenFactor === BALANCE.greenFloor);

  // J6: the carbon fee grows by BALANCE.carbonFeePerDay per point every game day and is paid from the money.
  const c = new Simulation(newGameState(1));
  c.state.elapsed = BALANCE.secondsPerDay * 10;
  c.debugSet({ stock: { energy: 500 } });
  const m0 = c.money;
  const f = BALANCE.carbonFeePerDay;
  run(c, 60);   // the starter pumpjack (3 points/min) and warehouse (1 point/min) at 10 days' worth of fee per point
  // 60 s = half a day: the fee grows from 10 f to 10.5 f meanwhile; the points at 10.25 f on average
  const pts = 3 + DEF.warehouse.pollution;
  check('carbon fee: grows per day, paid while polluting', near(c.carbonFee, 10.5 * f, 0.001) && near(c.me.p.carbonFees, pts * 10.25 * f, 0.002) && near(m0 - c.money, pts * 10.25 * f, 0.002),
    `fee $${c.carbonFee.toFixed(2)}/pt, paid $${c.me.p.carbonFees.toFixed(2)}`);

  // J10: wind stands in the rain, solar under the snow (debug override of the weather calendar).
  const w = empty({ stock: { ...newGameState().players[0].stock, energy: 0 } });
  const wind = place(w, 'wind-turbine', 0, 0), sun = place(w, 'solar-park', 10, 0);
  w.forceWeather('rain', 60); run(w, 1);
  check('rain: wind turbines stop, solar works', wind.ratio === 0 && wind.status === 'rain' && sun.ratio === 1, `${wind.ratio} ${sun.ratio}`);
  w.forceWeather('snow', 60); run(w, 1);
  check('snow cover: solar stops, wind works', sun.ratio === 0 && sun.status === 'snow' && wind.ratio === 1, `${wind.ratio} ${sun.ratio}`);
  w.forceWeather(null, 60); run(w, 1);
  check('clear sky: both work', sun.ratio === 1 && wind.ratio === 1);
  const fc = new Simulation(newGameState(1)).forecast();
  check('the forecast finds the first shower of the calendar', fc.kind === 'rain' && fc.inDays > 0 && fc.inDays < 5, JSON.stringify(fc));

  // Switching off: no input, output, energy use or emission; switching on restores it.
  const o = new Simulation(newGameState(1));
  o.debugSet({ stock: { energy: 500 } });
  const pj = o.units[0];
  o.setOff(pj.id, true); run(o, 6);
  check('a switched-off pumpjack: no oil, no energy demand, no emission (only the warehouse pollutes)', pj.status === 'off' && pj.ratio === 0 && o.demandPerMinute('energy') === 2 &&
    near(o.rates.emission, DEF.warehouse.pollution, 1e-6) && o.rates.produced.oil === 0);
  o.setOff(pj.id, false); run(o, 6);
  check('switched on again it works', pj.status === 'ok' && pj.ratio === 1 && o.rates.produced.oil > 0);
  check('the switch survives a save', (() => { o.setOff(pj.id, true); return new Simulation(JSON.parse(JSON.stringify(o.snapshot()))).unit(pj.id).off; })());

  // J1: the forecast of a placement and the days left.
  const e = empty({ stock: { ...newGameState().players[0].stock, energy: 400, coal: 400 } });
  const plant = place(e, 'powerplant', 0, 0);
  run(e, 1);
  check('days to 20% from the current emission', near(e.daysToLethal(), e.co2Left / 6 / 2, 0.001), e.daysToLethal().toFixed(1));
  e.debugSet({ unlocked: [...e.me.p.unlocked, 'scrubbers'] });
  check('placement forecast: a polluter adds its emission, a scrubber next to a plant removes 40% of it',
    near(e.emissionDelta('coal-mine', 20, 20), 3, 1e-9) && near(e.emissionDelta('scrubbers', 4, 0), -6 * 0.4, 1e-9) && e.emissionDelta('scrubbers', 30, 30) === 0,
    `${e.emissionDelta('scrubbers', 4, 0)}`);
  void plant;
}

// 9b. Game speed and SELL ALL.
{
  const sim = new Simulation(newGameState(1));
  sim.setSpeed(5);
  for (let k = 0; k < 10; k++) sim.advance(0.5);
  check('5x speed: 5 s real = 25 s game', near(sim.state.elapsed, 25, 0.01), sim.state.elapsed.toFixed(2));
  sim.setSpeed(3);
  check('only 1x / 2x / 5x', sim.speed === 5);
  sim.debugSet({ stock: { oil: 100, energy: 100 } });
  const r = sim.sellAll();
  // reserves: 5 min of demand; oil has no demand, energy 5 x 5 = 25
  check('SELL ALL keeps the reserves', r.ok && sim.stock('oil') === 0 && near(sim.stock('energy'), 25, 0.001), `oil ${sim.stock('oil')}, energy ${sim.stock('energy')}`);
}

// 10. Destroy refunds half of what was paid.
{
  const sim = new Simulation(newGameState(1));
  const before = sim.money;
  const r = sim.build('warehouse', 20, 20);
  const paid = before - sim.money;
  const d = sim.destroy(r.unit.id);
  check('destroy refunds half', d.refund === Math.floor(paid / 2), `paid ${paid}, refund ${d.refund}`);
}

// 10b. Destroying a warehouse: what no longer fits is lost, every product by the same share.
{
  const sim = empty({ money: 1e6, stock: { ...newGameState().players[0].stock, energy: 0 } });
  place(sim, "warehouse", 0, 0); const b = place(sim, "warehouse", 10, 0);
  sim.debugSet({ stock: { energy: 500, coal: 300 } });   // 800 of 1000 places
  sim.destroy(b.id);
  check('destroyed warehouse: stock cut to the capacity, proportionally',
    near(sim.used(), 500, 0.001) && near(sim.stock('energy'), 312.5, 0.001) && near(sim.stock('coal'), 187.5, 0.001),
    `${sim.stock('energy')} / ${sim.stock('coal')}`);
  const c = empty({ money: 1e6, stock: { ...newGameState().players[0].stock, energy: 0 } });
  const w = place(c, "warehouse", 0, 0);
  c.debugSet({ stock: { energy: 100 } }); c.destroy(w.id);
  // spent fuel stays: 2 units = 20 places; 1000 -> 500 capacity, 300 energy + 100 coal -> (500-20)/400 of them
  const e = empty({ money: 1e6, stock: { ...newGameState().players[0].stock, energy: 0 } });
  place(e, 'warehouse', 0, 0); const eb = place(e, 'warehouse', 10, 0);
  e.debugSet({ stock: { energy: 600, coal: 200, spentFuel: 2 } });   // 600 + 200 + 20 = 820 of 1000
  e.destroy(eb.id);
  check('destroyed warehouse: spent fuel is not cut, the rest is, proportionally',
    near(e.stock('spentFuel'), 2, 0.0001) && near(e.used(), 500, 0.001) && near(e.stock('energy'), 360, 0.001) && near(e.stock('coal'), 120, 0.001),
    `${e.stock('spentFuel')} / ${e.stock('energy')} / ${e.stock('coal')}`);
  check('without any warehouse the stock is lost', c.used() === 0, `${c.used()}`);
}

// 11. CO2 in percent (100% = 6240 points): 15% warns, 20% ends the game.
{
  const sim = new Simulation(newGameState(1));
  const minutes = BALANCE.co2Full * BALANCE.co2Lethal / 100 / 52;
  check('strong fossil base (52/min) reaches 20% in ~24 min', near(minutes, 24, 0.01), `${minutes.toFixed(1)} min`);
  const events = [];
  sim.on(['gameover', 'debug'], (e) => events.push(e.type));
  sim.setCo2Percent(BALANCE.co2Warn + 0.5);
  run(sim, 5);
  check('15% only warns', !sim.gameOver && !sim.paused);
  sim.setCo2Percent(BALANCE.co2Lethal - 0.001);
  run(sim, 30);
  check('20% -> game over once, simulation paused', events.filter((e) => e === 'gameover').length === 1 && sim.paused && sim.co2Percent >= 20, `${sim.co2Percent.toFixed(3)}%`);
}

// 12. Economy after the 2026-12-05 rebalance: clean energy pays back faster than a coal power plant per $.
{
  const perMin = (slug, loss = 0.9) => {
    const d = DEF[slug];
    const out = Object.entries(d.produces).reduce((a, [k, q]) => a + q * (k === 'energy' ? loss : 1) * PRODUCT[k].price, 0);
    const inp = Object.entries(d.needs).reduce((a, [k, q]) => a + q * PRODUCT[k].price, 0);
    return out - inp;
  };
  const payback = (slug) => (DEF[slug].build + DEF[slug].unlock) / perMin(slug);
  console.log(`     payback (min): wind ${payback('wind-turbine').toFixed(0)}, solar park ${payback('solar-park').toFixed(0)}, solar farm ${payback('solar-farm').toFixed(0)}, power plant ${payback('powerplant').toFixed(0)}, coal mine ${payback('coal-mine').toFixed(0)}, pumpjack ${payback('oil-pumpjack').toFixed(0)}`);
  // Since the economy review (J7) cheap dirty power is a real temptation: coal power pays back about as fast as wind.
  check('coal power is a temptation: pays back within 10% of wind', payback('powerplant') <= payback('wind-turbine') * 1.1);
  check('the starting money buys a wind turbine', BALANCE.startMoney >= DEF['wind-turbine'].build);
}

// 13. Saves: a snapshot survives JSON and loading; old and broken saves are repaired or refused.
{
  const sim = new Simulation(newGameState(7));
  const mine = place(sim, 'coal-mine', 8, 6);
  place(sim, 'excavator', 0, 0, mine);
  run(sim, 90);
  const json = JSON.stringify(sim.snapshot());
  const loaded = new Simulation(JSON.parse(json));
  check('save -> JSON -> load keeps the state', JSON.stringify(loaded.snapshot()) === json);
  check('a loaded save keeps the attachment on its host', loaded.units.find((u) => u.def.excavator)?.host?.slug === 'coal-mine');
  run(loaded, 60); run(sim, 60);
  check('a loaded save runs on like the original', near(loaded.money, sim.money, 1e-9) && near(loaded.stock('coal'), sim.stock('coal'), 1e-9));

  const old = JSON.parse(json);
  const ex = old.buildings.find((b) => b.slug === 'excavator');
  delete ex.host; delete ex.slot;
  const before = old.players[0].money;
  const fixed = migrateState(old);
  check('a free-standing excavator of an old save is refunded', !fixed.buildings.some((b) => b.slug === 'excavator') && fixed.players[0].money === before + ex.paid);
  check('migrateState does not change its input', old.buildings.some((b) => b.slug === 'excavator'));

  const broken = JSON.parse(json);
  broken.buildings.push({ id: 'x', slug: 'coal-mine', i: 0, j: 0 }, { id: 99, slug: 'no-such-thing', i: 0, j: 0 }, null);
  broken.players[0].unlocked.push('no-such-tech');
  broken.players[0].stock.coal = 'lots';
  const repaired = migrateState(broken);
  check('broken entries of a save are dropped', repaired.buildings.length === JSON.parse(json).buildings.length &&
    !repaired.players[0].unlocked.includes('no-such-tech') && repaired.players[0].stock.coal === 0);
  const refuses = (s) => { try { migrateState(s); return false; } catch { return true; } };
  check('an unusable save is refused', refuses(null) && refuses([]) && refuses((() => { const b = JSON.parse(json); b.players[0].money = 'a lot'; return b; })()) &&
    refuses({ ...JSON.parse(json), version: 99 }));

  const events = [];
  let threw = false;
  try { sim.on(/** @type {any} */ ('biuld'), () => {}); } catch { threw = true; }
  sim.on('unlock', (e) => events.push(e.type));
  sim.debugSet({ money: 1e6 });
  sim.unlock('powerplant');
  check('events are subscribed by name; an unknown name fails', threw && events.join() === 'unlock');
}

// Terrain (spec/buildings-and-tech-tree.md#terep, "Építés a terepen"; plans/done/terrain-integration-plan.md 3.): the real
// map of a seed ('tiny', routed here with the WASM engine). Water, cliffs, fields, settlements, roads and the edge of
// the playing area cannot be built on; the footprint is levelled (earthwork: 4 $ and 0.05 CO₂ a unit, the carbon fee
// on it), the pad stays after a demolition; vegetated cells are fined once, dense forest is in the way.
console.log('\nterrain');
const realSim = (seed, ids, size = 'tiny') => new Simulation(newGameState(seed, ids, size), { terrain: realTerrain(seed, size) });
/** The first spot (a spiral of cells around (i0, j0)) where `test(i, j)` holds. */
const spotNear = (i0, j0, test, R = 160) => {
  for (let r = 0; r <= R; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
    if (test(i0 + a, j0 + b)) return { i: i0 + a, j: j0 + b };
  }
  return null;
};
{
  const sim = realSim(1);
  const t = sim.terrain, home = sim.me.p.home;
  sim.debugSet({ money: 1e6, unlocked: [...sim.me.p.unlocked, 'solar-park', 'coal-mine', 'wind-turbine'] });
  check('a new game keeps its map version and world size', sim.state.mapVersion === 2 && sim.state.worldSize === 'tiny');
  let oldMap = null;
  try { migrateState({ ...sim.snapshot(), mapVersion: undefined }); } catch (e) { oldMap = e.code; }
  check('a save of the flat map (no mapVersion) is refused', oldMap === 'oldMap');
  check('the homes are the map generator\'s', t.homes.some((h) => h.i === home.i && h.j === home.j));
  {
    // single player: one of the 8 starts, by the seed (the same seed, the same start)
    const slots = new Set();
    for (let k = 0; k < 64; k++) {
      const sd = 1000 + k * 7919, h = newGameState(sd, undefined, 'tiny').players[0].home;
      slots.add(homesFor(sd, 8, 'tiny').findIndex((q) => q.i === h.i && q.j === h.j));
    }
    check('single player starts on any of the 8 starts, by the seed', slots.size === 8 && JSON.stringify(newGameState(4242).players[0].home) === JSON.stringify(newGameState(4242).players[0].home), `${slots.size} starts`);
  }
  check('the start buildings stand on dry, buildable land', sim.units.every((u) => {
    for (let x = u.p.i; x < u.p.i + u.rect.w; x++) for (let z = u.p.j; z < u.p.j + u.rect.d; z++) if (t.waterAt(x, z) || t.cliffAt(x, z)) return false;
    return true;
  }));
  check('the start buildings are levelled (free)', sim.units.every((u) => sim.ground.probe(u.p.i, u.p.j, u.rect.w, u.rect.d).units === 0) && sim.me.p.money === 1e6);
  const A = t.area, R = 900;
  const find = (test) => spotNear(home.i, home.j, test, R);
  const reasonAt = (c) => c && sim.canPlace('solar-park', c.i, c.j).reason;
  /** a coarse scan of the playing area (every 7th cell) */
  const scan = (test) => { for (let i = A.i0 + 3; i < A.i1 - 3; i += 7) for (let j = A.j0 + 3; j < A.j1 - 3; j += 7) if (test(i, j)) return { i, j }; return null; };
  const water = scan((i, j) => t.waterAt(i - 1, j - 1) && t.waterAt(i, j) && t.waterAt(i - 1, j) && t.waterAt(i, j - 1));
  const town = find((i, j) => !!t.settlementAt(i, j));
  const road = find((i, j) => t.roadsIn(i, j, 1, 1).length > 0 && !t.settlementAt(i, j));
  const field = find((i, j) => !!t.fieldAt(i, j) && !t.roadsIn(i - 3, j - 3, 7, 7).length);

  check('not on water', water && reasonAt({ i: water.i - 1, j: water.j - 1 }) === 'water', water ? reasonAt({ i: water.i - 1, j: water.j - 1 }) : 'no water');
  check('not on a settlement', town && reasonAt(town) === 'settlement');
  check('not on a road', road && ['settlement', 'water'].includes(reasonAt({ i: road.i, j: road.j })), reasonAt(road));
  check('not on a farm field', !field || ['field', 'settlement'].includes(reasonAt(field)), field ? reasonAt(field) : 'no field near');
  const cliff = scan((i, j) => t.cliffAt(i, j) && !t.waterAt(i, j) && !t.settlementAt(i, j) && !t.roadsIn(i, j, 1, 1).length);
  check('not on a cliff', cliff && sim.canPlace('wind-turbine', cliff.i, cliff.j).reason === 'cliff', cliff ? sim.canPlace('wind-turbine', cliff.i, cliff.j).reason : 'no cliff on the map');
  check('not outside the playing area', sim.canPlace('solar-park', A.i1 + 2, A.j1 + 2).reason === 'outside');
  // earthwork on a slope: the price, the CO2 and the pad
  const slope = find((i, j) => { const c = sim.canPlace('coal-mine', i, j); return c.ok && c.earthwork.units >= 8 && c.fine === 0; });
  check('a footprint on a slope can be levelled', !!slope);
  if (slope) {
    const c = sim.canPlace('coal-mine', slope.i, slope.j), co2 = sim.me.p.co2, money = sim.money;
    check('the earthwork costs 4 $ a unit, its CO2 the carbon fee of the day', c.earthwork.cost === c.earthwork.units * 4 &&
      Math.abs(c.total - (c.price + c.earthwork.cost + c.earthwork.co2 * sim.carbonFee)) < 1e-9, `${c.earthwork.units} units`);
    const r = sim.build('coal-mine', slope.i, slope.j);
    check('building pays it and adds 0.05 CO2 a unit', r.ok && Math.abs(sim.money - (money - c.total)) < 1e-6 && Math.abs(sim.me.p.co2 - co2 - c.earthwork.units * 0.05) < 1e-9);
    check('the footprint is level afterwards', sim.ground.probe(slope.i, slope.j, r.unit.rect.w, r.unit.rect.d).units === 0);
    sim.destroy(r.unit.id);
    const again = sim.canPlace('coal-mine', slope.i, slope.j);
    check('the pad stays after the demolition: no earthwork the second time', again.ok && again.earthwork.units === 0);
    const back = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())), { terrain: t });
    check('the pad is in the save', back.canPlace('coal-mine', slope.i, slope.j).earthwork.units === 0);
  }
  const steep = find((i, j) => sim.canPlace('wind-turbine', i, j).reason === 'tooSteep');
  check('too steep: more than 20% of the shorter side between the corners', !!steep);
  // vegetation: a fine for every vegetated cell, once; dense forest too
  const wood = find((i, j) => { const c = sim.canPlace('solar-park', i, j); return c.ok && c.fine > 0; });
  check('vegetated cells are fined 20 $ each', !!wood && sim.canPlace('solar-park', wood.i, wood.j).fine % BALANCE.decorationFine === 0);
  if (wood) {
    const r = sim.build('solar-park', wood.i, wood.j);
    sim.destroy(r.unit.id);
    check('built over once, no fine the second time', r.ok && sim.canPlace('solar-park', wood.i, wood.j).fine === 0);
  }
  const dense = find((i, j) => { if (t.vegAt(i, j) !== 'denseForest') return false; const c = sim.canPlace('wind-turbine', i, j); return c.reason !== 'tooSteep' && c.reason !== 'water' && c.reason !== 'cliff'; });
  const dc = dense && sim.canPlace('wind-turbine', dense.i, dense.j);
  check('dense forest is no obstacle: built over for the fine', !dense || (dc.ok && dc.fine > 0), dense ? JSON.stringify({ reason: dc.reason, fine: dc.fine }) : 'no dense forest near');
  if (dc?.ok) {
    sim.build('wind-turbine', dense.i, dense.j);
    // a mine in the wood: its road leaves through the trees
    const mineAt = find((i, j) => t.vegAt(i, j) === 'denseForest' && t.vegAt(i + 3, j + 8) !== 'none' && sim.canPlace('coal-mine', i, j).ok);
    if (mineAt) sim.build('coal-mine', mineAt.i, mineAt.j);
    // the industrial roads clear the wood: a vegetated cell beside one is built over without a fine
    let bank = null;
    for (const k of sim.industry.roads.keys()) {
      const [ri, rj] = k.split(',').map(Number);
      for (const [x, z] of [[ri + 1, rj], [ri - 1, rj], [ri, rj + 1], [ri, rj - 1]]) if (!bank && !sim.industry.roads.has(`${x},${z}`) && t.vegAt(x, z) !== 'none' && !sim.clearedAt(x, z)) bank = [x, z];
    }
    check('a road clears the wood beside it: no fine there', !!bank && sim.terrainCheck(bank[0], bank[1], 1, 1).vegCells === 0, bank ? `vegCells ${sim.terrainCheck(bank[0], bank[1], 1, 1).vegCells}` : `no wooded bank, ${sim.industry.roads.size} road cells`);
  }
}

// Industrial roads (approved 2026-12-07, spec/buildings-and-tech-tree.md#települések-és-utak) on the terrain: every
// production and storage building gets a road from its RoadPort, to the earlier ones and to a settlement road; a road
// climbs at most one level a cell and never runs on water, a settlement or a field; roads block building.
{
  const sim = realSim(1);
  const t = sim.terrain, ind = sim.industry, home = sim.me.p.home;
  const [pump, store] = sim.units;
  const portKey = (u) => ind.ports.get(u.id).map((q) => `${q.i},${q.j}`);
  check('the starting pumpjack and warehouse have a road port each', portKey(pump).length === 1 && portKey(store).length === 1);
  check('both are on the road network, joined to each other', ind.links.some((l) => l.unit === store.id && l.to.unit === pump.id));
  check('the network is joined to a settlement road', ind.links.some((l) => l.to.road));
  const roadCell = [...ind.roads.keys()][0].split(',').map(Number);
  check('nothing can be built on an industrial road', sim.canPlace('solar-park', roadCell[0], roadCell[1]).reason === 'settlement');
  check('no industrial road on water, a settlement or a field, or under a building', [...ind.roads.keys()].every((k) => {
    const [i, j] = k.split(',').map(Number);
    return !sim.occupiedBy(i, j).length && !t.waterAt(i, j) && !t.settlementAt(i, j) && !t.fieldAt(i, j);
  }));
  check('an industrial road climbs at most one level a cell', ind.links.every((l) => l.cells.every((c, k) => k === 0 || Math.abs(c.level - l.cells[k - 1].level) <= 1)));
  const before = new Map(ind.roads);
  sim.debugSet({ money: 1e6, unlocked: [...sim.me.p.unlocked, 'coal-mine', 'wind-turbine'] });
  const spot = spotNear(home.i + 30, home.j + 20, (i, j) => sim.canPlace('coal-mine', i, j).ok);
  const r = sim.build('coal-mine', spot.i, spot.j);
  check('a new production building is joined to the network', r.ok && ind.links.some((l) => l.unit === r.unit.id));
  check('earlier roads stay where they were', [...before].every(([k, m]) => (ind.roads.get(k) & m) === m));
  const loaded = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())), { terrain: t });
  check('the roads come back the same from the save', JSON.stringify([...loaded.industry.roads].sort()) === JSON.stringify([...ind.roads].sort()));
  sim.destroy(r.unit.id);
  check('destroying the newest building takes its roads away', JSON.stringify([...ind.roads].sort()) === JSON.stringify([...before].sort()));
  const ws = spotNear(home.i - 30, home.j + 30, (i, j) => sim.canPlace('wind-turbine', i, j).ok);
  const wind = sim.build('wind-turbine', ws.i, ws.j);
  check('energy buildings get no road', wind.ok && !ind.ports.has(wind.unit.id) && !ind.links.some((l) => l.unit === wind.unit.id));
}

// 31. Several players on one map (spec/multiplayer.md): own companies, shared map and market, elimination.
{
  /** Builds for a player at a hand-picked spot (like place(), for any company). */
  const placeAs = (sim, id, slug, i, j, host) => {
    const c = sim.company(id);
    if (!c.isUnlocked(slug)) c.p.unlocked.push(slug);
    c.p.money += 1e6;
    const blocks = sim.industry.blockedRect;
    sim.industry.blockedRect = () => false;
    const r = c.build(slug, i, j, { host: host?.id });
    sim.industry.blockedRect = blocks;
    c.p.money -= 1e6;
    if (!r.ok) throw new Error(`${id}: ${slug} at ${i},${j}: ${r.reason}`);
    return r.unit;
  };
  const ids = ['alice', 'bob', 'cecil', 'dora'];
  const sim = new Simulation(newGameState(5, ids));
  const [A, B, C, D] = ids.map((id) => sim.company(id));
  const homes = sim.state.players.map((p) => p.home);
  let gap = Infinity;
  for (let a = 0; a < homes.length; a++) for (let b = a + 1; b < homes.length; b++) {
    const di = homes[a].i - homes[b].i, dj = homes[a].j - homes[b].j;
    gap = Math.min(gap, Math.sqrt(di * di + dj * dj));
  }
  const HOME_GAP = WORLD_SIZES.medium.homeSpacing;
  check(`4 players start at least ${HOME_GAP} cells apart`, gap >= HOME_GAP, `${Math.round(gap)} cells`);
  check('the first of several players starts at the origin', homes[0].i === 0 && homes[0].j === 0);
  check('every player starts with an own pumpjack and warehouse at the own home', sim.companies.every((c) =>
    c.units.length === 2 && c.units.every((u) => u.owner === c.id && Math.abs(u.p.i - c.p.home.i) < 10 && Math.abs(u.p.j - c.p.home.j) < 10)));

  const start = B.money;
  const mine = placeAs(sim, 'alice', 'coal-mine', 10, 10);
  check('a building costs only its builder', A.money === start - mine.p.paid && B.money === start && mine.owner === 'alice');
  check('the viewer is the first player', sim.me === A && sim.count('coal-mine') === 1 && B.count('coal-mine') === 0);
  check('another player\'s building cannot be destroyed or switched off',
    B.destroy(mine.id).reason === 'notOwner' && B.setOff(mine.id, true).reason === 'notOwner' && sim.unit(mine.id) !== null && !mine.off);
  B.p.unlocked.push('excavator');
  check('nothing can be put on another player\'s building', B.canAttach('excavator', mine.id).reason === 'notOwner');
  check('everyone\'s buildings are in the way', B.canPlace('coal-mine', 10, 10).reason === 'occupied' && B.canPlace('coal-mine', 17, 10).reason === 'tooClose');
  const nearA = placeAs(sim, 'bob', 'coal-mine', 20, 10);
  check('anyone may build near another player\'s home', nearA.owner === 'bob');

  A.setReserve('oil', 0); B.setReserve('oil', 0);
  A.p.stock.oil = 400;
  const price0 = B.sellPrice('oil');
  A.sell('oil', 300);
  check('a sale lowers the price for every player (shared market)', B.sellPrice('oil') < price0 * 0.95 && near(B.sellPrice('oil'), A.sellPrice('oil'), 1e-9),
    `${price0.toFixed(2)} -> ${B.sellPrice('oil').toFixed(2)}`);

  run(sim, 60);
  check('every company emits into its own CO2 score', A.p.co2 > C.p.co2 && C.p.co2 > 0 && C.p.co2 === D.p.co2,
    `alice ${A.co2Percent.toFixed(4)}%, cecil ${C.co2Percent.toFixed(4)}%`);
  const scrub = placeAs(sim, 'bob', 'scrubbers', 18, 10);
  run(sim, 1);
  check('a scrubber cleans only its owner\'s buildings', mine.scrubbers.length === 0 && mine.scrub === 0 && nearA.scrubbers.includes(scrub));

  const events = [];
  sim.on(['out', 'gameover'], (e) => events.push(`${e.type}:${e.player ?? ''}`));
  const half = (c) => c.units.reduce((t, u) => t + Math.floor(u.p.paid * BALANCE.destroyRefund), 0);
  const aBefore = A.money, aHalf = half(A);
  A.setCo2Percent(20);
  run(sim, 1);
  check('a player at 20% CO2 is out, the others play on', A.out && !sim.ended && !sim.paused && events.join() === 'out:alice');
  check('an out player\'s units are sold for half their price, credited to the money', aHalf > 0 && near(A.money, aBefore + aHalf, 1e-6) &&
    A.units.length > 0 && A.units.every((u) => u.sold) && A.soldFor === aHalf, `+${aHalf}`);
  check('the other players\' units are not sold', [B, C, D].every((c) => c.units.every((u) => !u.sold)));
  const frozen = { money: A.money, co2: A.p.co2, oil: A.stock('oil') };
  run(sim, 60);
  check('an out player\'s company stands: no production, no emission, money frozen',
    A.money === frozen.money && A.p.co2 === frozen.co2 && A.stock('oil') === frozen.oil && A.units.every((u) => u.ratio === 0) && A.rates.emission === 0);
  check('an out player can give no more commands', applyCommand(sim, { type: 'sellAll' }, 'alice').reason === 'out' &&
    applyCommand(sim, { type: 'build', slug: 'coal-mine', i: 40, j: 40 }, 'alice').reason === 'out');
  check('an out player\'s buildings stay on the map', sim.unit(mine.id) !== null);
  check('a command acts for the player who gave it', applyCommand(sim, { type: 'destroy', id: nearA.id }, 'bob').ok && sim.unit(nearA.id) === null);
  B.setCo2Percent(25);
  run(sim, 1);
  check('with two players left the game goes on', !sim.ended && events.join() === 'out:alice,out:bob');
  const voted = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())), { viewer: 'dora' });
  voted.endByVote();
  check('a game ended by vote sells the units of every player still in', voted.ended &&
    ['cecil', 'dora'].every((id) => voted.company(id).units.every((u) => u.sold)));
  placeAs(sim, 'dora', 'coal-mine', 60, 60);
  const dBefore = D.money, dHalf = half(D);
  C.setCo2Percent(25);
  run(sim, 1);
  check('the game ends when only one player is left', sim.ended && sim.paused && events.join() === 'out:alice,out:bob,out:cecil,gameover:');
  check('the last player is not out, but the units are sold and credited, too', !D.out && dHalf > 0 &&
    D.soldFor === dHalf && D.money > dBefore + dHalf - 50 && D.units.every((u) => u.sold), `+${dHalf}, money ${(D.money - dBefore).toFixed(2)}`);

  const loaded = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())), { viewer: 'dora' });
  check('a multiplayer save loads with every company, owner and elimination', loaded.companies.length === 4 && loaded.company('alice').out &&
    loaded.company('alice').outAt === A.outAt && loaded.unit(mine.id).owner === 'alice' && loaded.unit(mine.id).sold && loaded.ended);
  check('the screens show the viewer\'s company', loaded.me.id === 'dora' && loaded.money === D.money);
}

// 32. Saves of the flat map (version 1: single player; version 2: multiplayer; neither has a mapVersion) cannot be
//     loaded (spec "Determinizmus és pályaváltozat"): migrateState refuses them with the code 'oldMap'.
{
  const s = newGameState(3);
  const { id, home, ...company } = s.players[0];
  const v1 = { ...s, ...company, version: 1, money: 1234, buildings: s.buildings.map(({ owner, ...b }) => b) };
  delete v1.players; delete v1.mapVersion; delete v1.worldSize;
  const v2 = { ...s, version: 2 };
  delete v2.mapVersion; delete v2.worldSize;
  const code = (st) => { try { migrateState(st); return 'loaded'; } catch (e) { return e.code ?? e.message; } };
  check('a version 1 save (flat map) is refused', code(v1) === 'oldMap');
  check('a version 2 save (flat map) is refused', code(v2) === 'oldMap');
  check('a save of an unknown map version is refused', code({ ...s, mapVersion: 99 }) !== 'loaded');
  check('a save of this map version loads', code(s) === 'loaded');
}

// 33. New game screen seed (spec/new-game.md#seed): the field accepts 0..2^31-1, ignores separators,
// and the same seed always gives the same map.
{
  check('seed field: valid values', parseSeed('0') === 0 && parseSeed('2147483647') === SEED_MAX && parseSeed(' 1 834 201 992 ') === 1834201992 && parseSeed('1,834,201,992') === 1834201992);
  check('seed field: invalid values', ['', '-1', '2147483648', '12a', '1e3', '99999999999'].every((t) => parseSeed(t) === null));
  const r = Array.from({ length: 50 }, randomSeed);
  check('random seeds are in range', r.every((n) => Number.isInteger(n) && n >= 0 && n <= SEED_MAX));
  // The map of a seed (sim/terrain/map.js mapHash: settlements, links, road cells), routed twice.
  const map = (seed) => mapHash(buildMapSync(seed, 'tiny', 'wasm')).hash;
  check('the same seed gives the same map', map(1834201992) === map(1834201992));
  check('another seed gives another map', map(1834201992) !== map(77));
}

// 34. Multiplayer interface (plan C, phase 4b): product chains of the RANKING page, income per minute, ranking order.
{
  const attachment = (d) => d.kind === 'vehicle' || d.excavator;
  const buildings = Object.values(DEF).filter((d) => d.kind === 'building' && !attachment(d));
  check('every building has a product chain, attachments none', buildings.every((d) => CHAINS.includes(d.chain)) &&
    Object.values(DEF).filter(attachment).every((d) => d.chain === undefined), buildings.filter((d) => !CHAINS.includes(d.chain)).map((d) => d.slug).join(', '));

  const sim = new Simulation(newGameState(11, ['p1', 'p2', 'p3']));
  const [A, B, C] = sim.companies;
  check('no income per minute before the first whole day', A.incomePerMin === null);
  A.p.stock.oil += 400;
  const r = A.sell('oil', 100);
  run(sim, BALANCE.secondsPerDay + 1);
  check("income per minute: the last whole day sales over the minutes of a day", r.ok && Math.abs(A.incomePerMin - r.income / (BALANCE.secondsPerDay / 60)) < 1e-9 && B.incomePerMin === 0);
  run(sim, BALANCE.secondsPerDay);
  check('a day without sales brings it back to 0', A.incomePerMin === 0 && A.p.salesDays === 2);
  const back = new Simulation(migrateState(sim.snapshot()));
  check('the sales figures are saved', back.company('p1').p.salesDays === 2 && back.company('p1').p.salesPrev === 0);

  B.p.money = A.p.money + 500;
  C.p.money = A.p.money;
  C.p.out = 60; A.p.out = undefined;
  let rows = rankingRows(sim);
  check('ranking: money first, then more days survived', rows.map((x) => x.id).join() === 'p2,p1,p3', rows.map((x) => x.id).join());
  check('ranking: buildings counted per chain', rows.find((x) => x.id === 'p1').chains.oil === 1 && rows.find((x) => x.id === 'p1').chains.other === 1);
}

// 35. Every player's start is linked to a settlement road (industry.js START_ROAD_MAX), also where the seed put
//     no settlement within 600 m of it (seeds 77 and 424242 left the 2nd and 3rd start without a road before).
{
  console.log('\n35. start roads');
  for (const seed of [77, 424242]) {
    const sim = realSim(seed, ['p1', 'p2', 'p3']);
    const unlinked = sim.companies.filter((c) => {
      const ids = sim.units.filter((u) => u.owner === c.id).map((u) => u.id);
      return !sim.industry.links.some((l) => ids.includes(l.unit) && l.to.road);
    }).map((c) => c.id);
    check(`seed ${seed}: every start has a road to a settlement`, unlinked.length === 0, unlinked.join());
  }
}

// 36. Eight players (MAX_PLAYERS, 2026-12-08): every two homes at least the world size's homeSpacing apart, every start on a road.
{
  console.log('\n36. eight players');
  for (const seed of [5, 77, 424242]) {
    const ids = Array.from({ length: 8 }, (_, k) => `p${k + 1}`);
    const sim = realSim(seed, ids);
    const homes = sim.state.players.map((p) => p.home);
    let gap = Infinity;
    for (let a = 0; a < homes.length; a++) for (let b = a + 1; b < homes.length; b++) gap = Math.min(gap, Math.hypot(homes[a].i - homes[b].i, homes[a].j - homes[b].j));
    const tinyGap = WORLD_SIZES.tiny.homeSpacing;
    check(`seed ${seed}: 8 players start at least ${tinyGap} cells apart ('tiny')`, gap >= tinyGap, `${Math.round(gap)} cells`);
    const unlinked = sim.companies.filter((c) => {
      const own = sim.units.filter((u) => u.owner === c.id).map((u) => u.id);
      return !sim.industry.links.some((l) => own.includes(l.unit) && l.to.road);
    }).map((c) => c.id);
    check(`seed ${seed}: every one of the 8 starts has a road to a settlement`, unlinked.length === 0, unlinked.join());
    check(`seed ${seed}: the first 4 homes are the same as in a 4-player game`,
      JSON.stringify(homes.slice(0, 4)) === JSON.stringify(newGameState(seed, ids.slice(0, 4), 'tiny').players.map((p) => p.home)));
  }
}

// ---------- CrazyGames rewarded ads (single player; spec/crazygames.md#reklám) ----------
{
  const sim = new Simulation(newGameState(77));
  const before = sim.money;
  const bonus = sim.grantBonus();
  check('reward: the money bonus is at least the minimum and is added', bonus >= BALANCE.rewardBonusMin && sim.money === before + bonus, `${bonus}`);
  check('reward: no second chance while the game runs', !sim.canRevive && !sim.revive());
  sim.debugSet({ co2Percent: BALANCE.co2Lethal + 0.5 });
  sim.advance(BALANCE.simStep);
  check('reward: lethal CO2 ends the single-player game', sim.ended && sim.me.out);
  check('reward: no money bonus after the end', sim.grantBonus() === 0);
  check('reward: the second chance brings the CO2 back and the game goes on',
    sim.canRevive && sim.revive() && !sim.ended && !sim.me.out && Math.abs(sim.co2Percent - BALANCE.secondChanceCo2) < 1e-9);
  sim.advance(1);
  check('reward: after the second chance time runs again', sim.state.elapsed > 0 && !sim.ended);
  const saved = new Simulation(migrateState(JSON.parse(JSON.stringify(sim.state))));
  sim.debugSet({ co2Percent: BALANCE.co2Lethal + 0.5 });
  sim.advance(BALANCE.simStep);
  saved.debugSet({ co2Percent: BALANCE.co2Lethal + 0.5 });
  saved.advance(BALANCE.simStep);
  check('reward: the second chance is once per game, also after a save and load', sim.ended && !sim.canRevive && !sim.revive() && saved.ended && !saved.canRevive);
  const multi = new Simulation(newGameState(77, ['a', 'b']), { viewer: 'a' });
  check('reward: no money bonus in multiplayer', multi.grantBonus() === 0);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
