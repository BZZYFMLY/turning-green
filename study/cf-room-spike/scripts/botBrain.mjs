// The bots' choices, shared by botGame.mjs (Cloudflare) and firebaseBotGame.mjs (Firebase), so both backends get the
// same game: the decisions of game/scripts/detBot.js (sellAll, unlock, build around the home, setOff, setReserve),
// taken on the bot's own view of the game. Nothing is applied here: the room's log decides.
import { DEF, TECHS } from '../../../game/src/config/buildings.js';
import { SELLABLE } from '../../../game/src/config/products.js';
import { isAttachment } from '../../../game/src/config/attachments.js';
import { rng } from '../../../game/src/sim/terrain/v2/noise.js';

const BUILDABLE = Object.values(DEF).filter((d) => d.kind === 'building' && !isAttachment(d.slug)).map((d) => d.slug).sort();
const TECH_SLUGS = TECHS.map((t) => t.slug).sort();

/** Ticks between two decisions of a bot: 30 s of game time, as detBot. */
export const DECIDE_EVERY = 300;

/** The random source and the decision moment of the bot with this index (bots decide at different moments). */
export function botTraits(seed, index) {
  return { rand: rng(seed ^ 0x5eed ^ (index * 0x9e3779b1)), phase: (index * 60) % DECIDE_EVERY };
}

/** detBot's commands for one company from a view of the game. */
export function decide(sim, me, rand) {
  const c = sim.companies.find((x) => x.id === me);
  if (!c || c.out) return [];
  const cmds = [];
  if (SELLABLE.some((p) => c.sellable(p.key) > 0)) cmds.push({ type: 'sellAll' });
  const tech = TECH_SLUGS.find((s) => c.canUnlock(s).ok);
  if (tech && rand() < 0.5) cmds.push({ type: 'unlock', slug: tech });
  const options = BUILDABLE.filter((s) => c.isUnlocked(s) && c.buildPrice(s) <= c.money);
  if (options.length && rand() < 0.6) {
    const slug = options[Math.floor(rand() * options.length)];
    const r = Math.floor(rand() * 4);
    const { i: hi, j: hj } = c.p.home;
    spot: for (let rad = 4; rad <= 40; rad += 4) {
      for (let i = -rad; i <= rad; i += 4) {
        for (const j of [-rad, rad]) {
          if (c.canPlace(slug, hi + i, hj + j, r).ok) { cmds.push({ type: 'build', slug, i: hi + i, j: hj + j, r }); break spot; }
        }
      }
    }
  }
  if (rand() < 0.1 && c.units.length > 2) {
    const u = c.units[Math.floor(rand() * c.units.length)];
    if (u.switchable) cmds.push({ type: 'setOff', id: u.id, off: !u.off });
  }
  if (rand() < 0.05) cmds.push({ type: 'setReserve', product: SELLABLE[0].key, minutes: Math.floor(rand() * 10) });
  return cmds;
}

export const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : null);
export const round = (v) => (v === null ? null : Math.round(v));
