// Builds the 3D view's terrain nodes (meshBuild.js) and the 2D map's tiles (mapTile.js) off the main thread: the same
// world from the seed, the tuning and
// the engine, the roads passed on by the page in the order it got them (so the road levels at crossings are the
// same as the page's), and the vertex arrays of the requested nodes, transferred back without a copy.
import { createWorld } from '../../../game/src/sim/terrain/v2/world.js';
import { initWasm } from '../../../game/src/sim/terrain/v2/wasm.js';
import wasmUrl from '../../../game/src/sim/terrain/v2/terrain.wasm?url';
import { buildNodeArrays, flattenPads } from '../../../game/src/world/terrain/meshBuild.js';
import { computeTileArrays } from '../../../game/src/world/terrain/mapTile.js';

let world = null, key = '';
/** the placed buildings' footprints and base levels (flattenPads), as the page sends them */
let pads = [];
// the messages are handled one after the other (loading the module is asynchronous)
let chain = Promise.resolve();
onmessage = (e) => { chain = chain.then(() => handle(e.data)); };

async function handle(m) {
  if (m.world) {
    if (m.world.engine === 'wasm') await initWasm(() => fetch(wasmUrl));
    world = createWorld(m.world.seed, m.world.cfg, m.world.size, m.world.engine);
    if (m.world.shared) world.shareLevels(m.world.shared);
    key = m.world.key;
    pads = [];
    return;
  }
  if (!world || m.key !== key) return;
  if (m.pads) {
    pads.push(...m.pads);
    return;
  }
  if (m.roads) {
    for (const l of m.roads) world.settlements.addRoad(l);   // (with the Rust engine: into Rust, which grades to them)
    return;
  }
  if (m.build) {
    const t0 = performance.now();
    const { pos, nor, col, rock } = buildNodeArrays(world, m.i0, m.j0, m.cells);
    flattenPads(pos, nor, m.i0, m.j0, m.cells, pads);
    postMessage({ key, id: m.id, pos, nor, col, rock, ms: performance.now() - t0 }, [pos.buffer, nor.buffer, col.buffer, rock.buffer]);
  }
  if (m.tile) {
    const a = computeTileArrays(world, m.mpp, m.tx, m.tz);
    postMessage({ key, id: m.id, ...a }, [a.rgba.buffer, a.heights.buffer, a.kind.buffer, a.biomeIx.buffer]);
  }
}
