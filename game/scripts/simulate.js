// Balance and rule checks for the renderer-independent logic (no browser needed).
// Run: npm run simulate. Prints each scenario and fails with exit code 1 if a spec example does not hold.
import { Simulation, newGameState, migrateState } from '../src/sim/simulation.js';
import { BALANCE } from '../src/config/balance.js';
import { PRODUCT } from '../src/config/products.js';
import { DEF } from '../src/config/buildings.js';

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
  Object.assign(s, extra);
  return new Simulation(s);
};
const place = (sim, slug, i, j, host) => {
  if (!sim.isUnlocked(slug)) sim.debugSet({ unlocked: [...sim.state.unlocked, slug] });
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
  while (sim.state.stock.energy > 0.001 && t < 3600) { sim.step(BALANCE.simStep); t += BALANCE.simStep; }
  check('starts with an oil pumpjack and a warehouse', sim.units.map((u) => u.p.slug).join() === 'oil-pumpjack,warehouse');
  check('start energy lasts 30 min', near(t / 60, 30, 0.02), `${(t / 60).toFixed(2)} min`);
  check('240 oil pumped meanwhile', near(sim.state.stock.oil, 240, 0.03), sim.state.stock.oil.toFixed(1));
  run(sim, 60);
  check('without stored energy and production every consumer is switched off', sim.units.every((u) => u.off && u.p.offBy === 'energy' && u.status === 'energyOff' && u.ratio === 0));
  check('they cannot be switched on again without an energy surplus', sim.setOff(1, false).reason === 'noEnergySurplus' && sim.units[0].off);
}

// 2. Energy shortage (rule of 2026-12-06): with the storage empty, as many consumers as possible keep running at
//    full power, the rest are switched off and must be switched on by hand once the production can sustain them.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 0, coal: 1000 } });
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
  const sim = empty({ stock: { ...newGameState().stock, energy: 0, coal: 400 } });
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'wind-turbine', 0, 10); // 12/min, -10% loss without transformer = 10.8
  run(sim, 6);
  check('factory 20 energy on 10.8 energy: switched off', f.off && f.ratio === 0, f.status);
  check('no storage: production is lost', sim.state.stock.goods === 0);
}
{
  // While there is stored energy, every consumer runs at full power and the storage pays the deficit.
  const sim = empty({ stock: { ...newGameState().stock, energy: 100, coal: 400 } });
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'wind-turbine', 0, 10);
  run(sim, 6);
  check('stored energy covers the deficit at full power', f.ratio === 1 && !f.off && near(sim.stock('energy'), 100 - (20 - 10.8) * 0.1, 0.01), sim.stock('energy').toFixed(2));
  check('a player-switched building is "off", not "energyOff"', (sim.setOff(f.id, true), run(sim, 1), f.status === 'off' && !f.p.offBy));
}

// 3. Full warehouses: stock does not grow.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 0, coal: 495 } });
  place(sim, 'warehouse', 0, 0);
  place(sim, 'solar-park', 10, 0); place(sim, 'transformer-station', 20, 0);
  place(sim, 'coal-mine', 0, 10);
  run(sim, 600);
  check('storage capped at 500', sim.used() <= 500 + 1e-6, sim.used().toFixed(2));
}

// 4. Selling keeps the operating reserve (5 minutes of consumption).
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 100, coal: 100 } });
  place(sim, 'warehouse', 0, 0); place(sim, 'powerplant', 10, 0); // coal 6/min -> reserve 30
  const K = sim.marketDepth('coal');
  const r = sim.sell('coal', 1000);
  check('cannot sell below the reserve', r.sold === 70 && sim.state.stock.coal === 30, `sold ${r.sold}`);
  check('income = price integrated over the falling price', near(r.income, PRODUCT.coal.price * K * Math.log((K + 70) / K), 1e-9) && r.income < 70 * PRODUCT.coal.price, `${r.income.toFixed(2)}`);
}

// 5. Scrubbers: multiplicative stacking, capped at 90%; they reach buildings up to BALANCE.scrubRange (3) free cells away.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 400 } });
  place(sim, 'warehouse', 40, 40);
  const pp = place(sim, 'powerplant', 0, 0);           // 3x3 at 0..2
  sim.debugSet({ stock: { coal: 400 } });
  sim.debugSet({ unlocked: [...sim.state.unlocked, 'scrubbers'] });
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
  st.buildings.push({ id: 10, slug: 'powerplant', i: 20, j: 20, paid: 0 }, { id: 11, slug: 'scrubbers', i: 23, j: 20, paid: 0 });
  st.nextId = 12;
  const old = new Simulation(st);
  old.debugSet({ stock: { energy: 100, coal: 100 } });
  run(old, 1);
  check('touching buildings of an old save are kept and scrubbed', near(old.unit(10).scrub, 0.4, 0.001));
}

// 6. Attachments: the excavator stands on a mine (+50%), vehicles stand at warehouses; places are limited.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 400 } });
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
  sim.debugSet({ unlocked: [...sim.state.unlocked, 'truck', 'tanker-truck', 'semi-truck'] });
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
  st.buildings.push({ id: 9, slug: 'truck', i: 20, j: 20, paid: 750 });
  const sim = new Simulation(st);
  check('old free-standing vehicle refunded on load', !sim.units.some((u) => u.p.slug === 'truck') && sim.money === 1000 + 750);
}

// 7. Fog level examples (spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat).
{
  const sim = new Simulation(newGameState(1));
  sim.debugSet({ stock: { energy: 400 }, unlocked: [...sim.state.unlocked, 'transformer-station'] }); place(sim, 'solar-farm', 20, 20);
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
  const sim = empty({ money: 0, stock: { ...newGameState().stock, reactorFuel: 100, energy: 0 } });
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
  const sim = empty({ stock: { ...newGameState().stock, energy: 400 } });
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
  sim.debugSet({ money: 1e6, unlocked: [...sim.state.unlocked, 'scrubber-dry'] });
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
  check('carbon fee: grows per day, paid while polluting', near(c.carbonFee, 10.5 * f, 0.001) && near(c.state.carbonFees, pts * 10.25 * f, 0.002) && near(m0 - c.money, pts * 10.25 * f, 0.002),
    `fee $${c.carbonFee.toFixed(2)}/pt, paid $${c.state.carbonFees.toFixed(2)}`);

  // J10: wind stands in the rain, solar under the snow (debug override of the weather calendar).
  const w = empty({ stock: { ...newGameState().stock, energy: 0 } });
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
  const e = empty({ stock: { ...newGameState().stock, energy: 400, coal: 400 } });
  const plant = place(e, 'powerplant', 0, 0);
  run(e, 1);
  check('days to 20% from the current emission', near(e.daysToLethal(), e.co2Left / 6 / 2, 0.001), e.daysToLethal().toFixed(1));
  e.debugSet({ unlocked: [...e.state.unlocked, 'scrubbers'] });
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
  const sim = empty({ money: 1e6, stock: { ...newGameState().stock, energy: 0 } });
  place(sim, "warehouse", 0, 0); const b = place(sim, "warehouse", 10, 0);
  sim.debugSet({ stock: { energy: 500, coal: 300 } });   // 800 of 1000 places
  sim.destroy(b.id);
  check('destroyed warehouse: stock cut to the capacity, proportionally',
    near(sim.used(), 500, 0.001) && near(sim.stock('energy'), 312.5, 0.001) && near(sim.stock('coal'), 187.5, 0.001),
    `${sim.stock('energy')} / ${sim.stock('coal')}`);
  const c = empty({ money: 1e6, stock: { ...newGameState().stock, energy: 0 } });
  const w = place(c, "warehouse", 0, 0);
  c.debugSet({ stock: { energy: 100 } }); c.destroy(w.id);
  // spent fuel stays: 2 units = 20 places; 1000 -> 500 capacity, 300 energy + 100 coal -> (500-20)/400 of them
  const e = empty({ money: 1e6, stock: { ...newGameState().stock, energy: 0 } });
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
  const before = old.money;
  const fixed = migrateState(old);
  check('a free-standing excavator of an old save is refunded', !fixed.buildings.some((b) => b.slug === 'excavator') && fixed.money === before + ex.paid);
  check('migrateState does not change its input', old.buildings.some((b) => b.slug === 'excavator'));

  const broken = JSON.parse(json);
  broken.buildings.push({ id: 'x', slug: 'coal-mine', i: 0, j: 0 }, { id: 99, slug: 'no-such-thing', i: 0, j: 0 }, null);
  broken.unlocked.push('no-such-tech');
  broken.stock.coal = 'lots';
  const repaired = migrateState(broken);
  check('broken entries of a save are dropped', repaired.buildings.length === JSON.parse(json).buildings.length &&
    !repaired.unlocked.includes('no-such-tech') && repaired.stock.coal === 0);
  const refuses = (s) => { try { migrateState(s); return false; } catch { return true; } };
  check('an unusable save is refused', refuses(null) && refuses([]) && refuses({ ...JSON.parse(json), money: 'a lot' }) &&
    refuses({ ...JSON.parse(json), version: 99 }));

  const events = [];
  let threw = false;
  try { sim.on(/** @type {any} */ ('biuld'), () => {}); } catch { threw = true; }
  sim.on('unlock', (e) => events.push(e.type));
  sim.debugSet({ money: 1e6 });
  sim.unlock('powerplant');
  check('events are subscribed by name; an unknown name fails', threw && events.join() === 'unlock');
}

// Hills and mountains (2026-12-07, spec/buildings-and-tech-tree.md#települések-és-utak): one per 2 000 m block, placed
// before the settlements; no settlement, road or big forest on them, and nothing can be built there.
{
  const sim = new Simulation(newGameState(3));
  const map = sim.settlements;
  const B = 400, list = [];
  for (let bx = -2; bx < 2; bx++) for (let bz = -2; bz < 2; bz++) list.push(map.landform(bx, bz));
  check('every 2 000 m block holds one hill or mountain, inside the block',
    list.every((l, k) => l && /^(hill-500|mountain-1000)-[ab]$/.test(l.slug) && Math.floor(l.i / B) === Math.floor(k / 4) - 2 && Math.floor((l.i + l.w - 1) / B) === Math.floor(k / 4) - 2));
  check('both sizes and all four models spawn', new Set([1, 2, 3, 4, 5, 6].flatMap((seed) => {
    const m = new Simulation(newGameState(seed)).settlements;
    return [-2, -1, 0, 1].flatMap((bx) => [-2, -1, 0, 1].map((bz) => m.landform(bx, bz)?.slug));
  })).size === 4);
  map.ensureArea(-400, -400, 800, 800);
  const all = /** @type {any[]} */ (list);
  const touch = (a, b, g = 0) => a.i < b.i + b.w + g && b.i < a.i + a.w + g && a.j < b.j + b.d + g && b.j < a.j + a.d + g;
  check('no settlement on a hill or mountain or within 14 cells of it', all.every((l) => map.settlementsIn(l.i - 14, l.j - 14, l.w + 28, l.d + 28).length === 0));
  check('no road crosses a hill or mountain', [...map.roads.keys()].every((k) => {
    const [i, j] = k.split(',').map(Number);
    return !map.landformsIn(i, j, 1, 1).length;
  }));
  check('no big forest on a hill or mountain', all.every((l) => {
    for (let rx = Math.floor(l.i / 200); rx <= Math.floor((l.i + l.w) / 200); rx++) {
      for (let rz = Math.floor(l.j / 200); rz <= Math.floor((l.j + l.d) / 200); rz++) if (map.forestsOf(rx, rz).some((f) => touch(f, l))) return false;
    }
    return true;
  }));
  const l = all[0];
  check('nothing can be built on a hill or mountain', sim.canPlace('solar-park', l.i + 10, l.j + 10).reason === 'settlement');
  check('the start area stays free of hills and mountains', !map.landformsIn(-54, -54, 108, 108).length);
  // small decorations stand on the flat, free foot of a hill or mountain, lifted onto its ground; never on a slope
  const onLand = all.flatMap((lf) => sim.decor.inRect(lf.i, lf.j, lf.w, lf.d).filter((o) => o.i >= lf.i && o.j >= lf.j && o.i + o.w <= lf.i + lf.w && o.j + o.d <= lf.j + lf.d).map((o) => ({ o, lf })));
  check('small decorations also grow on the flat foot of hills and mountains', onLand.length > 20);
  check('none of them on a slope, a creek, a boulder or a tree of the model', onLand.every(({ o, lf }) => {
    for (let x = o.i; x < o.i + o.w; x++) for (let z = o.j; z < o.j + o.d; z++) if (map.landformCell(lf, x, z) === null) return false;
    return true;
  }));
  check('they are lifted onto the ground of the hill (0.02..0.27 m)', onLand.every(({ o }) => {
    const h = map.decorLift(o.i, o.j, o.w, o.d);
    return h >= 0.02 && h <= 0.27;
  }));
  check('the top of every hill and mountain is blocked, whichever way it is turned', all.every((lf) =>
    map.landformCell(lf, lf.i + lf.w / 2, lf.j + lf.d / 2) === null));
}

// Industrial roads (approved 2026-12-07, spec/buildings-and-tech-tree.md#települések-és-utak): every production and
// storage building gets a road from its RoadPort, to the earlier ones and to a settlement road; roads block building.
{
  const sim = new Simulation(newGameState(1));
  const ind = sim.industry;
  const [pump, store] = sim.units;
  const portKey = (u) => ind.ports.get(u.id).map((q) => `${q.i},${q.j}`);
  check('the starting pumpjack and warehouse have a road port each, on their front edge', portKey(pump).length === 1 && portKey(store).length === 1);
  check('both are on the road network, joined to each other', ind.links.some((l) => l.unit === store.id && l.to.unit === pump.id));
  check('the network is joined to a settlement road', ind.links.some((l) => l.to.road));
  const roadCell = [...ind.roads.keys()][0].split(',').map(Number);
  check('nothing can be built on an industrial road', sim.canPlace('solar-park', roadCell[0], roadCell[1]).reason === 'settlement');
  check('no industrial road runs under a building, a settlement or a big forest', [...ind.roads.keys()].every((k) => {
    const [i, j] = k.split(',').map(Number);
    return !sim.occupiedBy(i, j).length && !sim.settlements.featuresIn(i, j, 1, 1).length;
  }));
  // a new building only adds its own roads; the save gives the same roads back
  const before = new Map(ind.roads);
  sim.debugSet({ money: 1e6, unlocked: [...sim.state.unlocked, 'coal-mine'] });
  const r = sim.build('coal-mine', -30, 20);
  check('a new production building is joined to the network', r.ok && ind.links.some((l) => l.unit === r.unit.id));
  check('earlier roads stay where they were', [...before].every(([k, m]) => (ind.roads.get(k) & m) === m));
  const loaded = new Simulation(JSON.parse(JSON.stringify(sim.snapshot())));
  check('the roads come back the same from the save', JSON.stringify([...loaded.industry.roads].sort()) === JSON.stringify([...ind.roads].sort()));
  sim.destroy(r.unit.id);
  check('destroying the newest building takes its roads away', JSON.stringify([...ind.roads].sort()) === JSON.stringify([...before].sort()));
  sim.debugSet({ money: 1e6, unlocked: [...sim.state.unlocked, 'wind-turbine'] });
  const wind = sim.build('wind-turbine', 30, -30);
  check('energy buildings get no road', wind.ok && !ind.ports.has(wind.unit.id) && !ind.links.some((l) => l.unit === wind.unit.id));
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
