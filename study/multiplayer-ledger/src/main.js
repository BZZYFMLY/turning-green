// Runs the determinism bot on the main thread and in a Web Worker and compares with the hash from Node.
// The simulation is the production one (game/src/sim), imported directly: there is no copy to keep in step.
import { playBot, BOT_WORLD } from '../../../game/scripts/detBot.js';
import { prepareTerrain } from './terrain.js';
import { restore, runLog, stateHash, TICKS_PER_DAY } from '../../../game/src/sim/replay.js';
import { newGameState } from '../../../game/src/sim/simulation.js';
import { EXPECTED, SEED, HOURS, EXPECTED_4, HOURS_4 } from './expected.js';

const rows = document.getElementById('rows');
document.getElementById('expected').textContent = `${EXPECTED} (1 játékos), ${EXPECTED_4} (4 játékos)`;
document.getElementById('ua').textContent = navigator.userAgent;

function row(name, final, dayHashes, ms, reference, expected = EXPECTED) {
  const same = final === expected && (!reference || dayHashes.every((h, k) => h === reference[k]));
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${name}</td><td><code>${final}</code></td><td>${dayHashes.length}</td><td>${Math.round(ms)} ms</td>`
    + `<td class="${same ? 'ok' : 'bad'}">${same ? 'EGYEZIK' : 'ELTÉR'}</td>`;
  rows.append(tr);
  return same;
}

function runInWorker(players = 1, hours = HOURS) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { resolve(e.data); w.terminate(); };
    w.onerror = (e) => { reject(e); w.terminate(); };
    w.postMessage({ seed: SEED, hours, players });
  });
}

document.getElementById('run').addEventListener('click', async (ev) => {
  const btn = /** @type {HTMLButtonElement} */ (ev.currentTarget);
  btn.disabled = true;
  rows.innerHTML = '';
  await new Promise((r) => setTimeout(r, 30));
  await prepareTerrain();

  let t = performance.now();
  const bot = playBot(SEED, HOURS);
  const okBot = row('Bot, fő szál', stateHash(bot.sim), bot.hashes, performance.now() - t);

  t = performance.now();
  const replay = restore(newGameState(SEED, undefined, BOT_WORLD));
  const hashes = [];
  runLog(replay, bot.log, bot.end, { onTick: (tick) => { if (tick % TICKS_PER_DAY === 0) hashes.push(stateHash(replay)); } });
  const okReplay = row('Napló lejátszása, fő szál', stateHash(replay), hashes, performance.now() - t, bot.hashes);

  t = performance.now();
  const w = await runInWorker();
  const okWorker = row('Napló lejátszása, Web Worker', w.final, w.hashes, performance.now() - t, bot.hashes);

  t = performance.now();
  const w4 = await runInWorker(4, HOURS_4);
  const okWorker4 = row('4 játékos, napló lejátszása, Web Worker', w4.final, w4.hashes, performance.now() - t, w4.botHashes, EXPECTED_4);

  const all = okBot && okReplay && okWorker && okWorker4;
  document.title = all ? 'OK – determinism' : 'FAIL – determinism';
  console.log(`[ledger-study] ${all ? 'OK' : 'FAIL'} main=${stateHash(bot.sim)} worker=${w.final} expected=${EXPECTED} four=${w4.final} expected4=${EXPECTED_4}`);
  btn.disabled = false;
});
