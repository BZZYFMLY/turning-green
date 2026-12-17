// A deterministic bot for the determinism checks (scripts/determinism.js, study/multiplayer-ledger/).
// It plays a game from a seed and records what it does as a command log. It decides from the simulation and a seeded
// generator only, so the same seed gives the same log in Node and in every browser. With several players every
// company plays (one after the other, in the players' order), each building around its own home.
import { newGameState, SOLO_PLAYER } from '../src/sim/simulation.js';
import { DEF, TECHS } from '../src/config/buildings.js';
import { SELLABLE } from '../src/config/products.js';
import { isAttachment } from '../src/config/attachments.js';
import { applyCommand } from '../src/sim/commands.js';
import { rng } from '../src/sim/terrain/v2/noise.js';
import { restore, stateHash, tickOf, TICK, TICKS_PER_DAY } from '../src/sim/replay.js';

const BUILDABLE = Object.values(DEF).filter((d) => d.kind === 'building' && !isAttachment(d.slug)).map((d) => d.slug).sort();
const TECH_SLUGS = TECHS.map((t) => t.slug).sort();

/** The bot plays on the smallest world (the map is routed before the game: about a second in Node). */
export const BOT_WORLD = 'tiny';

/** Player ids of a bot game: single player, or p1..pN. @param {number} n */
export function botPlayers(n) { return n === 1 ? [SOLO_PLAYER] : Array.from({ length: n }, (_, k) => `p${k + 1}`); }

/**
 * @param {number} seed
 * @param {number} hours hours of game time to play (1 game day = 120 s)
 * @param {number} [players] 1..4
 * @returns {{ sim: import('../src/sim/simulation.js').Simulation, log: import('../src/sim/replay.js').LogEntry[], hashes: string[], end: number, players: string[] }}
 *   hashes: state hash at the end of every game day; end: the last tick; players: the ids (for newGameState)
 */
export function playBot(seed, hours, players = 1) {
  const ids = botPlayers(players);
  const end = Math.round(hours * 3600 / TICK);
  const sim = restore(newGameState(seed, ids, BOT_WORLD));
  const rand = rng(seed ^ 0x5eed);
  const log = [];
  const hashes = [];
  for (let t = 1; t <= end; t++) {
    sim.step(TICK);
    if (t % 300 === 0) {                  // every 30 s of game time
      for (const c of sim.companies) {
        if (c.out) continue;
        const act = (cmd) => {
          log.push({ tick: tickOf(sim), cmd, uid: c.id });
          return applyCommand(sim, cmd, c.id);
        };
        if (SELLABLE.some((p) => c.sellable(p.key) > 0)) act({ type: 'sellAll' });
        const tech = TECH_SLUGS.find((s) => c.canUnlock(s).ok);
        if (tech && rand() < 0.5) act({ type: 'unlock', slug: tech });
        const options = BUILDABLE.filter((s) => c.isUnlocked(s) && c.buildPrice(s) <= c.money);
        if (options.length && rand() < 0.6) {
          const slug = options[Math.floor(rand() * options.length)];
          const r = Math.floor(rand() * 4);
          const { i: hi, j: hj } = c.p.home;
          spot: for (let rad = 4; rad <= 40; rad += 4) {
            for (let i = -rad; i <= rad; i += 4) {
              for (const j of [-rad, rad]) {
                if (c.canPlace(slug, hi + i, hj + j, r).ok) { act({ type: 'build', slug, i: hi + i, j: hj + j, r }); break spot; }
              }
            }
          }
        }
        // Now and then a building is switched off and on again, and a reserve is changed.
        if (rand() < 0.1 && c.units.length > 2) {
          const u = c.units[Math.floor(rand() * c.units.length)];
          if (u.switchable) act({ type: 'setOff', id: u.id, off: !u.off });
        }
        if (rand() < 0.05) act({ type: 'setReserve', product: SELLABLE[0].key, minutes: Math.floor(rand() * 10) });
      }
    }
    if (t % TICKS_PER_DAY === 0) hashes.push(stateHash(sim));
  }
  return { sim, log, hashes, end, players: ids };
}
