// One tile of the 2D map (map2d.js): the heights (with a 1 pixel border for the shading), its coloured pixels and, per
// pixel, the class and the landscape type for the measurements. Pure (no DOM), so the view workers (meshWorker.js)
// compute the tiles off the main thread. Presentation only: it reads game/src/sim/terrain/v2/.
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { biomeOf, BIOMES } from '../../../game/src/sim/terrain/v2/biome.js';
import { BIOME_COLOR } from './colors.js';
import { wasmTile } from '../../../game/src/sim/terrain/v2/wasm.js';

export const TILE = 128;   // pixels per tile side

/**
 * @param {import('../../../game/src/sim/terrain/v2/world.js').World} t @param {number} mpp metres per pixel @param {number} tx @param {number} tz
 * @returns {{ rgba: Uint8ClampedArray, heights: Float32Array, kind: Uint8Array, biomeIx: Uint8Array }}
 */
export function computeTileArrays(t, mpp, tx, tz) {
  // the Rust engine computes the same tile (terrain-wasm/src/world.rs tile)
  if (t.engine === 'wasm') return wasmTile(t.wasmHandle, mpp, tx, tz, t.rules.area, t.cfg.snowLine);
    const N = TILE + 2;
    const x0 = tx * TILE * mpp, z0 = tz * TILE * mpp;
    const heights = new Float32Array(N * N);
    const A = t.rules.area, rim = 1000;
    // zoomed in: the exact heights; zoomed out (a pixel ≥ 20 m): the fast approximation
    const sample = mpp < 20 ? t.rawAt : t.rawApprox;
    for (let y = 0; y < N; y++) {
      const z = z0 + (y - 1 + 0.5) * mpp, zIn = z >= A.z0 - rim && z <= A.z1 + rim;
      for (let x = 0; x < N; x++) {
        const wx = x0 + (x - 1 + 0.5) * mpp;
        // only the playing area and a 1 km rim are generated (decision 2026-12-14); outside stays empty (NaN)
        heights[y * N + x] = zIn && wx >= A.x0 - rim && wx <= A.x1 + rim ? sample(wx, z) : NaN;
      }
    }
    const data = new Uint8ClampedArray(TILE * TILE * 4);
    const lakes = t.lakesIn(x0, z0, x0 + TILE * mpp, z0 + TILE * mpp);
    const rivers = t.riversIn ? t.riversIn(x0, z0, x0 + TILE * mpp, z0 + TILE * mpp).length > 0 : false;
    const at = (x, y) => heights[(y + 1) * N + (x + 1)];
    const perCell = CELL / mpp;
    // per pixel: the class for the measurements (0 outside, 1 sea, 2 lake, 3 land) and the biome index
    const kind = new Uint8Array(TILE * TILE), biomeIx = new Uint8Array(TILE * TILE);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const h = at(x, y), level = Math.floor(h + 0.5), p = (y * TILE + x) * 4;
        if (Number.isNaN(h)) { data[p] = 0x1c; data[p + 1] = 0x22; data[p + 2] = 0x2c; data[p + 3] = 255; continue; }
        const gx = at(x + 1, y) - at(x - 1, y), gz = at(x, y + 1) - at(x, y - 1);
        const steep = (Math.sqrt(gx * gx + gz * gz) / 2) * perCell;
        const wx = x0 + (x + 0.5) * mpp, wz = z0 + (y + 0.5) * mpp;
        const biome = biomeOf(level, steep, t.moistureAt(wx, wz), t.cfg.snowLine);
        let [r, g, b] = BIOME_COLOR[biome];
        const lake = level > 0 && lakes.length ? t.lakeAt(wx, wz) : null;
        const river = level > 0 && rivers ? t.riverSurfaceAt(wx, wz) : null;
        if (river !== null && level < river) {
          kind[y * TILE + x] = 2;   // inland water (counted with the lakes)
          r = 0x4a; g = 0x86; b = 0xb8;
        } else if (lake && level < lake.surface) {
          kind[y * TILE + x] = 2;
          const d = Math.min(1, (lake.surface - h) / 20); r = 0x4f - 0x20 * d; g = 0x88 - 0x30 * d; b = 0xb8 - 0x30 * d;
        } else if (level <= 0) {
          kind[y * TILE + x] = 1;
          const d = Math.min(1, -h / 120); r = 0x4f - 0x20 * d; g = 0x88 - 0x30 * d; b = 0xb8 - 0x30 * d;
        } else {
          kind[y * TILE + x] = 3;
          biomeIx[y * TILE + x] = BIOMES.indexOf(biome);
          const shade = Math.max(0.55, Math.min(1.3, 1 + ((at(x - 1, y - 1) - at(x + 1, y + 1)) / (mpp * 2)) * 2.2));
          r *= shade; g *= shade; b *= shade;
          const c0 = Math.floor(h / 100);
          if (c0 !== Math.floor(at(x + 1, y) / 100) || c0 !== Math.floor(at(x, y + 1) / 100)) { r *= 0.7; g *= 0.7; b *= 0.7; }
        }
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
    return { rgba: data, heights, kind, biomeIx };
}
