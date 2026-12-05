// @ts-check
// Grid conversions shared by the world, the ghost and the camera. Cells are 5 m (scripts/footprints.js).
import footprints from '../config/footprints.js';

export const CELL = footprints.cell;

/** World-space centre (x, z) of a footprint whose first cell is (i, j). */
export function footprintCenter(i, j, w, d) {
  return { x: (i + w / 2) * CELL, z: (j + d / 2) * CELL };
}

/** First cell of a w×d footprint centred as close as possible on world point (x, z). */
export function anchorAt(x, z, w, d) {
  return { i: Math.round(x / CELL - w / 2), j: Math.round(z / CELL - d / 2) };
}
