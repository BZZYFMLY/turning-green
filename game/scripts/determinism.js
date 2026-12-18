// Determinism checks for the multiplayer command log (plans/multiplayer-plan-firebase-only.md, 4.2 and 1. fázis).
// Run: npm run determinism. Exit code 1 on any failure.
//  1. Lint: src/sim/ and src/config/ use no engine-dependent math (Math.log/exp/pow/sin/..., **), clock or randomness,
//     except on lines marked `det-ok`.
//  2. A bot plays a few game hours (alone, and as four players on one map) and records its commands as a log; a
//     second simulation replays only the log. Every game day's state hash must match.
//  3. Restoring a checkpoint (the state as canonical JSON text) and continuing the log must give the same hashes as running on.
//  4. The terrain generator (src/sim/terrain/v2/): the Rust / WASM engine and the JavaScript fallback give the same
//     map on fixed seeds (the full comparison, settlements and roads too: study/terrain-gen `npm run check`).
//  5. The routed map (src/sim/terrain/map.js): the same map hash with 1, 2 and 4 route workers, with and without the
//     shared queue, from the cached form, and with both engines.
// The final hashes are printed: the browser study (study/multiplayer-ledger/) must print the single-player one.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newGameState } from '../src/sim/simulation.js';
import { runLog, restore, stateHash, canonicalJson, hash53, TICKS_PER_DAY } from '../src/sim/replay.js';
import { playBot, BOT_WORLD } from './detBot.js';
import { useRealTerrain } from './terrainNode.js';
import { initWasmSync } from '../src/sim/terrain/v2/wasm.js';
import { worldHash } from '../src/sim/terrain/v2/worldHash.js';
import { buildMapSync, mapHash, installLinks, createMapWorld, routeInParts, unpackLinks, packLinks, exportLinks } from '../src/sim/terrain/map.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
// the bot games run on the real map of their seed (sim/terrain, the WASM engine)
useRealTerrain();
let failed = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!cond) failed++;
};

// ---------- 1. lint ----------
const FORBIDDEN = [
  [/Math\.(sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|pow|hypot|cbrt|random)\b/, 'engine-dependent Math function'],
  [/\*\*(?!\/)/, 'the ** operator (use dPow)'],
  [/\b(Date\.now|performance\.now|new Date)\b/, 'clock'],
];
const lint = [];
for (const dir of ['sim', 'sim/terrain/v2', 'config']) {
  for (const file of readdirSync(join(root, dir)).filter((f) => f.endsWith('.js'))) {
    if (dir === 'sim' && file === 'detmath.js') continue;
    const lines = readFileSync(join(root, dir, file), 'utf8').split(/\r?\n/);   // CRLF too (Windows checkout)
    lines.forEach((line, n) => {
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (/^\s*(\*|\/\*)/.test(line)) return;                       // JSDoc / block comment lines
      if (/det-ok/.test(lines[n - 1] ?? '') || /det-ok/.test(line)) return;
      for (const [re, what] of FORBIDDEN) if (re.test(code)) lint.push(`src/${dir}/${file}:${n + 1} ${what}`);
    });
  }
}
lint.forEach((l) => console.log(`     ${l}`));
check('no engine-dependent math, clock or randomness in src/sim and src/config', lint.length === 0, `${lint.length} found`);

// ---------- 2–4. bot games: replay of the log, checkpoint and continue ----------
/**
 * A bot game is played and recorded as a log; a second simulation replays only the log, and a third restores a
 * checkpoint from the middle and continues. Every game day's state hash must match.
 * @param {string} label @param {number} seed @param {number} hours @param {number} players
 * @returns {string} the final hash
 */
function verify(label, seed, hours, players) {
  console.log(`
${label}`);
  const t0 = Date.now();
  const bot = playBot(seed, hours, players);
  const botMs = Date.now() - t0;
  const built = bot.log.filter((e) => e.cmd.type === 'build').length;
  const units = bot.sim.units.length;
  check('every company of the bot plays a real game', built >= 5 && bot.sim.companies.every((c) => c.units.length >= 4),
    `${bot.log.length} commands, ${built} builds, ${units} units`);

  // pure replay of the log
  const t1 = Date.now();
  const replay = restore(newGameState(seed, bot.players, BOT_WORLD));
  const replayHashes = [];
  runLog(replay, bot.log, bot.end, { onTick: (t) => { if (t % TICKS_PER_DAY === 0) replayHashes.push(stateHash(replay)); } });
  const replayMs = Date.now() - t1;
  const firstDiff = bot.hashes.findIndex((h, k) => h !== replayHashes[k]);
  check('replaying the log gives the same state every game day', firstDiff === -1 && replayHashes.length === bot.hashes.length,
    firstDiff === -1 ? `${bot.hashes.length} days` : `first difference on day ${firstDiff + 1}`);

  // restore from a checkpoint and continue
  const checkpointDay = Math.floor(bot.hashes.length / 2);
  const cp = restore(newGameState(seed, bot.players, BOT_WORLD));
  runLog(cp, bot.log, checkpointDay * TICKS_PER_DAY);
  // A checkpoint travels as canonical JSON text (net/checkpoints.js): the game continues from the parsed text.
  const cpText = canonicalJson(cp.state);
  check('a checkpoint text has the state hash', hash53(cpText) === stateHash(cp));
  const resumed = restore(JSON.parse(cpText));
  check('a restored checkpoint has the same hash', stateHash(resumed) === stateHash(cp), `day ${checkpointDay}`);
  const resumedHashes = [];
  runLog(resumed, bot.log, bot.end, { onTick: (t) => { if (t % TICKS_PER_DAY === 0) resumedHashes.push(stateHash(resumed)); } });
  const tail = bot.hashes.slice(checkpointDay);
  const resumeDiff = tail.findIndex((h, k) => h !== resumedHashes[k]);
  check('continuing from the checkpoint gives the same hashes', resumeDiff === -1 && resumedHashes.length === tail.length,
    resumeDiff === -1 ? `${tail.length} days` : `first difference on day ${checkpointDay + resumeDiff + 1}`);

  const days = bot.hashes.length;
  const hash = stateHash(bot.sim);
  console.log(`     replay speed: ${days} game days in ${replayMs} ms (${(replayMs / days).toFixed(1)} ms/day; bot run ${botMs} ms)`);
  console.log(`     final hash: ${hash}  (seed ${seed}, ${days} game days, ${players} player${players > 1 ? 's' : ''})`);
  return hash;
}

// Single player: the browser study (study/multiplayer-ledger/) must print this final hash.
verify('single player', 4242, 3, 1);
// Four companies on one map: their commands interleave in one log, they share the market and the weather.
verify('four players', 4242, 1, 4);

// ---------- 5. the terrain generator: the Rust / WASM engine and the JavaScript reference give the same map ----------
// (plans/done/terrain-integration-plan.md 3.1, 3.7: a player on the JavaScript fallback must not drift from the others)
console.log('\nterrain generator (sim/terrain/v2)');
initWasmSync(readFileSync(join(root, 'sim/terrain/v2/terrain.wasm')));
for (const size of ['tiny', 'medium']) {
  for (const seed of [1, 2, 4242]) {
    const js = worldHash(seed, 'js', size), wasm = worldHash(seed, 'wasm', size);
    check(`seed ${seed} ${size}: JS = WASM`, js.all === wasm.all,
      js.all === wasm.all ? `map hash ${js.all}, ${js.nRivers} rivers`
        : Object.keys(js).filter((k) => js[k] !== wasm[k] && k !== 'engine').join(', ') + ' differ');
  }
}

// ---------- 6. the routed map: the same network however many workers route it (plans/done/terrain-integration-plan.md 3.7) ----------
// The browser routes in 1–4 workers, with or without a shared queue, and the links arrive in any order; the game lays
// them in the order of their ids (sim/terrain/map.js installLinks). Every way must give the same map hash.
console.log('\nrouted map (sim/terrain/map.js)');
for (const seed of [1, 4242]) {
  const t0 = Date.now();
  const ref = buildMapSync(seed, 'tiny', 'wasm'), refHash = mapHash(ref);
  check(`seed ${seed} tiny: the network is routed`, refHash.links > 0 && refHash.roadCells > 0, `${refHash.links} links, ${refHash.roadCells} road cells, ${Date.now() - t0} ms`);
  for (const [parts, queued] of [[1, false], [2, false], [4, false], [2, true], [4, true]]) {
    const h = mapHash(installLinks(createMapWorld(seed, 'tiny', 'wasm'), routeInParts(seed, 'tiny', 'wasm', parts, queued)));
    check(`seed ${seed} tiny: ${parts} worker${parts > 1 ? 's' : ''}${queued ? ' with the shared queue' : ''}: the same map`, h.hash === refHash.hash, `${h.hash} / ${refHash.hash}`);
  }
  const round = mapHash(installLinks(createMapWorld(seed, 'tiny', 'wasm'), unpackLinks(structuredClone(packLinks(exportLinks(ref))))));
  check(`seed ${seed} tiny: the cached form gives the same map`, round.hash === refHash.hash);
  if (seed === 1) {
    const js = mapHash(buildMapSync(seed, 'tiny', 'js'));
    check(`seed ${seed} tiny: JS = WASM, the routed map`, js.hash === refHash.hash, `${js.hash} / ${refHash.hash}`);
  }
  console.log(`     map hash: ${refHash.hash}  (seed ${seed}, tiny)`);
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall determinism checks passed');
