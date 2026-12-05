// Balance and rule checks for the renderer-independent logic (no browser needed).
// Run: npm run simulate. Prints each scenario and fails with exit code 1 if a spec example does not hold.
import { Simulation, newGameState } from '../src/sim/simulation.js';
import { BALANCE } from '../src/config/balance.js';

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
const place = (sim, slug, i, j) => {
  if (!sim.isUnlocked(slug)) sim.state.unlocked.push(slug);
  sim.state.money += 1e6;
  const r = sim.build(slug, i, j);
  sim.state.money -= 1e6;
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
  check('without energy the pumpjack stops', sim.units[0].status === 'noEnergy' && sim.units[0].ratio === 0);
}

// 2. Energy shortage: a 20-energy factory on 10 energy works at 50%.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 0, coal: 1000 } });
  place(sim, 'warehouse', 20, 0); place(sim, 'loading-warehouse', 30, 0);
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'transformer-station', 0, 10);
  place(sim, 'solar-park', 10, 10);
  // 15 energy/min shared by factory (20) and two warehouses (2 + 2): everyone gets 15/24.
  run(sim, 6);
  const expected = 15 / (20 + 2 + 2);
  check('energy shared proportionally', near(f.ratio, expected, 0.01), `factory ${(f.ratio * 100).toFixed(1)}%, expected ${(expected * 100).toFixed(1)}%`);
}
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 0, coal: 400 } });
  const f = place(sim, 'factory', 0, 0);
  place(sim, 'wind-turbine', 0, 10); // 12/min, -10% loss without transformer = 10.8
  run(sim, 6);
  check('factory 20 energy on 10.8 energy -> 54%', near(f.ratio, 10.8 / 20, 0.01), `${(f.ratio * 100).toFixed(1)}%`);
  check('no storage: production is lost', sim.state.stock.goods === 0);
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
  place(sim, 'warehouse', 0, 0); place(sim, 'powerplant', 10, 0); // coal 10/min -> reserve 50
  const r = sim.sell('coal', 1000);
  check('cannot sell below the reserve', r.sold === 50 && sim.state.stock.coal === 50, `sold ${r.sold}`);
  check('income = amount x price', r.income === 50 * 5);
}

// 5. Scrubbers: multiplicative stacking, capped at 90%.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 400 } });
  place(sim, 'warehouse', 40, 40);
  const pp = place(sim, 'powerplant', 0, 0);           // 3x3 at 0..2
  sim.state.stock.coal = 400;
  place(sim, 'scrubbers', 3, 0);                        // wet, right side
  run(sim, 1);
  check('one wet scrubber -> 80%', near(pp.scrub, 0.8, 0.001), pp.scrub.toFixed(3));
  place(sim, 'scrubber-dry', -2, 0);                    // dry, left side
  run(sim, 1);
  check('wet + dry -> 90%', near(pp.scrub, 0.9, 0.001), pp.scrub.toFixed(3));
  place(sim, 'scrubbers', 0, 3);                        // second wet, below
  run(sim, 1);
  check('capped at 90%', near(pp.scrub, 0.9, 0.001), pp.scrub.toFixed(3));
}

// 6. Excavator: 1 excavator = 1 mine, +50%.
{
  const sim = empty({ stock: { ...newGameState().stock, energy: 400 } });
  place(sim, 'loading-warehouse', 40, 40);
  const mine = place(sim, 'coal-mine', 0, 0);           // 7x6
  const ex1 = place(sim, 'excavator', 7, 0);
  const ex2 = place(sim, 'excavator', 8, 0);            // not adjacent to the mine
  const ex3 = place(sim, 'excavator', 7, 2);            // adjacent, but the mine is taken
  run(sim, 6);
  check('first excavator assigned', ex1.mine === mine && mine.excavator === ex1);
  check('others have no mine', !ex2.mine && !ex3.mine && ex3.status === 'noMine');
  check('mine output +50%', near(sim.rates.produced.coal, 15, 0.01), sim.rates.produced.coal.toFixed(2));
}

// 7. Fog level examples (spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat).
{
  const sim = new Simulation(newGameState(1));
  sim.state.stock.energy = 400; sim.state.unlocked.push('transformer-station'); place(sim, 'solar-farm', 20, 20);
  place(sim, 'transformer-station', 30, 20);
  run(sim, 600);
  check('start (1 pumpjack, 3/min) -> f ~ 0.06', near(sim.fogLevel(), 0.06, 0.05), sim.fogLevel().toFixed(3));
}

// 8. Specialization: the leading branch gets -10%, ties none.
{
  const sim = new Simulation(newGameState(1));
  check('starting pumpjack does not specialize', sim.specialization() === null);
  place(sim, 'wind-turbine', 20, 20);
  check('clean leads -> 10% off wind', sim.buildPrice('wind-turbine') === 1440 && sim.buildPrice('coal-mine') === 500);
  place(sim, 'oil-pumpjack', 30, 30);
  check('tie -> no discount', sim.specialization() === null);
}

// 9. Spent fuel: removal fee, reactor stops when storage is full and money is gone.
{
  const sim = empty({ money: 0, stock: { ...newGameState().stock, reactorFuel: 400, energy: 0 } });
  place(sim, 'loading-warehouse', 30, 30);
  const n = place(sim, 'nuclear-plant', 0, 0);
  run(sim, 60 * 101);
  check('reactor stops at 100 spent fuel without money', n.ratio === 0 && near(sim.state.stock.spentFuel, 100, 0.001), `${sim.state.stock.spentFuel.toFixed(1)}`);
  sim.state.money = 100;
  run(sim, 1);
  check('fee removes 4 units for $100', near(sim.state.stock.spentFuel, 96, 0.01) && sim.state.money < 1, sim.state.stock.spentFuel.toFixed(2));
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

// 11. CO2 in percent; 50% ends the game (100% = 6240 points).
{
  const sim = new Simulation(newGameState(1));
  check('strong fossil base (52/min) reaches 50% in 60 min', near(BALANCE.co2Full * 0.5 / 52, 60, 0.01), `${(BALANCE.co2Full * 0.5 / 52).toFixed(1)} min`);
  const events = [];
  sim.on((e) => events.push(e.type));
  sim.setCo2Percent(49.999);
  run(sim, 30);
  check('50% -> game over once, simulation paused', events.filter((e) => e === 'gameover').length === 1 && sim.paused && sim.co2Percent >= 50, `${sim.co2Percent.toFixed(3)}%`);
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
