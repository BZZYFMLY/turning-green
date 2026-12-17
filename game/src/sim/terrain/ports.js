// @ts-check
// The road ports of a placed model (settlement or building) in world cells: the cell just outside each road end, its
// outward direction and the road end on the footprint's edge in metres. The same as v2/settlements.js portsOf.
import footprints from '../../config/footprints.js';
import { CELL } from './v2/terrain.js';
import { turn, dirOf } from './v2/settlements.js';

/** @param {string} slug @param {number} i @param {number} j @param {number} w @param {number} d @param {number} rot */
export function portsOf(slug, i, j, w, d, rot) {
  const cx = (i + w / 2) * CELL, cz = (j + d / 2) * CELL;
  return (footprints.ports[slug] ?? []).map((p) => {
    const pos = turn(p.x, p.z, rot), dir = turn(p.dx, p.dz, rot);
    return {
      i: Math.floor((cx + pos.x + dir.x * CELL / 2) / CELL),
      j: Math.floor((cz + pos.z + dir.z * CELL / 2) / CELL),
      dir: dirOf(dir.x, dir.z),
      x: cx + pos.x, z: cz + pos.z,
    };
  });
}
