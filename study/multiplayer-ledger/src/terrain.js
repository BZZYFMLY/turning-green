// The map provider of the study (game/src/sim/terrain/provider.js): the bot games run on the real map of their seed,
// routed here with the WASM engine, as game/scripts/terrainNode.js does in Node.
import { initWasm } from '../../../game/src/sim/terrain/v2/wasm.js';
import wasmUrl from '../../../game/src/sim/terrain/v2/terrain.wasm?url';
import { setTerrainProvider } from '../../../game/src/sim/terrain/provider.js';
import { buildMapSync } from '../../../game/src/sim/terrain/map.js';
import { Terrain } from '../../../game/src/sim/terrain/Terrain.js';

const memo = new Map();
export async function prepareTerrain() {
  await initWasm(() => fetch(wasmUrl));
  setTerrainProvider((seed, size) => {
    const key = `${seed}|${size}`;
    if (!memo.has(key)) memo.set(key, new Terrain(buildMapSync(seed, size, 'wasm'), { size, engine: 'wasm' }));
    return memo.get(key);
  });
}
