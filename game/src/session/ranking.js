// @ts-check
// Order and figures of the RANKING page (spec/dashboard.md#ranking-csak-többjátékos-módban), from the simulation
// alone, so every browser of a room shows the same. The same order ranks the players at the end of the game.
import { CHAINS } from '../config/buildings.js';

/**
 * Rows of the ranking, best first. Pure, so the order is the same in every browser of a room.
 * @param {import('../sim/simulation.js').Simulation} sim
 */
export function rankingRows(sim) {
  const rows = sim.companies.map((c) => {
    const chains = Object.fromEntries(CHAINS.map((k) => [k, 0]));
    for (const u of c.units) if (u.def.chain && !u.attached) chains[u.def.chain]++;
    const survived = c.out ? c.outAt : sim.state.elapsed;
    return { id: c.id, money: c.money, chains, co2: c.co2Percent, income: c.incomePerMin, spec: c.specialization(), out: c.out, outAt: c.outAt, survived };
  });
  return rows.sort((a, b) => b.money - a.money || b.survived - a.survived);
}
