// The Web Worker side: plays the bot to get the log, then replays only the log, as a catching-up browser would
// (plans/multiplayer-plan-firebase-only.md, 4.3).
import { playBot } from '../../../game/scripts/detBot.js';
import { restore, runLog, stateHash, TICKS_PER_DAY } from '../../../game/src/sim/replay.js';
import { newGameState } from '../../../game/src/sim/simulation.js';

self.onmessage = (e) => {
  const { seed, hours, players = 1 } = e.data;
  const bot = playBot(seed, hours, players);
  const sim = restore(newGameState(seed, bot.players));
  const hashes = [];
  runLog(sim, bot.log, bot.end, { onTick: (t) => { if (t % TICKS_PER_DAY === 0) hashes.push(stateHash(sim)); } });
  self.postMessage({ final: stateHash(sim), hashes, botHashes: bot.hashes });
};
