// @ts-check
// The buildings standing on the map: the start buildings and whatever the players build later. They change during
// a game (built, demolished), so everything that must keep off them reads this registry instead of a fixed list:
// the vegetation scatters nothing in their cells, the build probe refuses them. Listeners hear every change (the
// view scatters the cells of a new or demolished building again: the vegetation comes back after a demolition).

/**
 * @typedef {{ id: number, slug: string, i: number, j: number, w: number, d: number }} Building
 *   i, j: the first cell of its footprint, w × d cells
 */

export function createBuildings() {
  /** @type {Map<number, Building>} */
  const list = new Map();
  /** @type {((b: Building, change: 'add' | 'remove') => void)[]} */
  const listeners = [];
  let next = 1;
  const emit = (b, change) => { for (const f of listeners) f(b, change); };
  return {
    /** Places a building on the cells i..i+w-1 × j..j+d-1. @returns {number} its id */
    add(slug, i, j, w, d) {
      const b = { id: next++, slug, i, j, w, d };
      list.set(b.id, b);
      emit(b, 'add');
      return b.id;
    },
    /** Demolishes a building. @param {number} id */
    remove(id) {
      const b = list.get(id);
      if (!b) return;
      list.delete(id);
      emit(b, 'remove');
    },
    /** The buildings overlapping the cells i0..i0+cw-1 × j0..j0+cd-1. @returns {Building[]} */
    in(i0, j0, cw, cd) {
      const out = [];
      for (const b of list.values()) if (b.i < i0 + cw && b.i + b.w > i0 && b.j < j0 + cd && b.j + b.d > j0) out.push(b);
      return out;
    },
    /** @returns {Building[]} */
    all: () => [...list.values()],
    /** @param {(b: Building, change: 'add' | 'remove') => void} f */
    onChange(f) { listeners.push(f); },
  };
}
