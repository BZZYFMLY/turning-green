// The map provider of the Node scripts (sim/terrain/provider.js): the Simulation asks it for the map of a seed.
//   useFlatTerrain(): a flat, empty map (sim/terrain/flatTerrain.js) for the rule tests that are not about the terrain;
//   useRealTerrain(): the real map, routed here with the Rust / WASM engine (about a second for 'tiny').
import { readFileSync } from 'node:fs';
import { setTerrainProvider } from '../src/sim/terrain/provider.js';
import { FlatTerrain } from '../src/sim/terrain/flatTerrain.js';
import { Terrain } from '../src/sim/terrain/Terrain.js';
import { buildMapSync } from '../src/sim/terrain/map.js';
import { initWasmSync } from '../src/sim/terrain/v2/wasm.js';

const memo = new Map();
const once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };

export function useFlatTerrain() {
  setTerrainProvider((seed, size) => once(`flat|${seed}|${size}`, () => new FlatTerrain(seed, size)));
}

/** @param {'wasm' | 'js'} [engine] */
export function useRealTerrain(engine = 'wasm') {
  if (engine === 'wasm') initWasmSync(readFileSync(new URL('../src/sim/terrain/v2/terrain.wasm', import.meta.url)));
  setTerrainProvider((seed, size) => once(`${engine}|${seed}|${size}`, () => new Terrain(buildMapSync(seed, size, engine), { size, engine })));
}

/** The real map of a seed directly (also when the provider is the flat one). */
export function realTerrain(seed, size, engine = 'wasm') {
  initWasmSync(readFileSync(new URL('../src/sim/terrain/v2/terrain.wasm', import.meta.url)));
  return once(`${engine}|${seed}|${size}`, () => new Terrain(buildMapSync(seed, size, engine), { size, engine }));
}
