// @ts-check
// The map as the industrial roads (sim/industry.js) see it: the settlement roads they join, and the cells a road may
// take (and the settlement ports they may end at). The rule is the study's (v2/industry.js cellLevel): dry land in the playing area, no settlement or farm field,
// at most 2 levels between a cell's corners; the road lies on the cell's mean level, and the woods cost more.
const SPAN = 2, WOOD_COST = 6;

/** @param {import('./provider.js').GameTerrain} t @returns {import('../industry.js').RoadMap} */
export function roadMapOf(t) {
  return {
    portsOf: (slug, i, j, w, d, rot) => t.portsOf(slug, i, j, w, d, rot),
    // the settlement roads, and the settlements' own road ports (where their streets leave them): a settlement the
    // network could not reach (an island, a pocket of land between the sea and a lake) is joined there
    roadsIn(i, j, w, d) {
      const out = t.roadsIn(i, j, w, d).map((r) => ({ i: r.i, j: r.j, level: r.level }));
      for (const s of t.settlementsIn(i, j, w, d)) {
        for (const q of t.portsOf(s.slug, s.i, s.j, s.w, s.d, s.r)) if (q.i >= i && q.i < i + w && q.j >= j && q.j < j + d) out.push({ i: q.i, j: q.j, level: undefined });
      }
      return out;
    },
    cell(i, j) {
      if (!t.inPlayArea(i, j)) return null;
      const lv = t.levelsIn(i, j, 1, 1);
      const lo = Math.min(lv[0], lv[1], lv[2], lv[3]), hi = Math.max(lv[0], lv[1], lv[2], lv[3]);
      if (hi - lo > SPAN || t.waterAt(i, j) || t.settlementAt(i, j) || t.fieldAt(i, j)) return null;
      const veg = t.vegAt(i, j);
      return { level: Math.floor((lv[0] + lv[1] + lv[2] + lv[3]) / 4 + 0.5), cost: veg === 'forest' || veg === 'denseForest' ? WOOD_COST : 0 };
    },
  };
}
