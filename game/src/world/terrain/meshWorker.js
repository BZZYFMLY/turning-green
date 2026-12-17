// Builds the terrain nodes of the game's view (meshBuild.js) off the main thread: the same world as the game's (the
// seed, the world size and the engine, with the prepared links installed in the order of their ids: map.js
// installLinks), the levelled pads of the buildings as the page sends them, and the vertex arrays of the requested
// nodes, transferred back without a copy; also the minimap's tiles (mapTile.js). Presentation only.
import { createMapWorld, installLinks, unpackLinks } from '../../sim/terrain/map.js';
import { initWasm } from '../../sim/terrain/v2/wasm.js';
import wasmUrl from '../../sim/terrain/v2/terrain.wasm?url';
import { buildNodeArrays, flattenPads } from './meshBuild.js';
import { computeTileArrays } from './mapTile.js';

let world = null, key = '';
/** the levelled pads of the buildings (flattenPads), as the page sends them */
let pads = [];
// the messages are handled one after the other (loading the engine is asynchronous)
let chain = Promise.resolve();
onmessage = (e) => { chain = chain.then(() => handle(e.data)).catch((err) => console.error('meshWorker', err)); };

async function handle(m) {
  if (m.world) {
    if (m.world.engine === 'wasm') await initWasm(() => fetch(wasmUrl));
    world = createMapWorld(m.world.seed, m.world.size, m.world.engine);
    if (m.world.links) installLinks(world, unpackLinks(m.world.links));
    key = m.world.key;
    pads = [];
    return;
  }
  if (!world || m.key !== key) return;
  if (m.pads) { pads.push(...m.pads); return; }
  if (m.roads) { for (const l of m.roads) world.settlements.addRoad(l); return; }
  if (m.build) {
    const { pos, nor, col, rock } = buildNodeArrays(world, m.i0, m.j0, m.cells);
    flattenPads(pos, nor, m.i0, m.j0, m.cells, pads);
    postMessage({ key, id: m.id, pos, nor, col, rock }, [pos.buffer, nor.buffer, col.buffer, rock.buffer]);
  }
  // a tile of the 2D map (the minimap, ui/Minimap.js): its pixels
  if (m.tile) {
    const { rgba } = computeTileArrays(world, m.mpp, m.tx, m.tz);
    postMessage({ key, id: m.id, rgba }, [rgba.buffer]);
  }
}
