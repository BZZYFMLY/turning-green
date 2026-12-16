// Layout of the TECH TREE page (spec/dashboard.md#tech-tree): a layered graph drawing.
//  1. Columns: a technology stands right of all its named prerequisites, and never left of its tier.
//     So a technology that needs one of its own tier (OIL REFINERY after the OIL DRILLING RIG) gets a new column.
//  2. A prerequisite line that skips columns passes each column in between through a gap of its own between two
//     cards (a "dummy" in the column order), so it never runs behind a card.
//  3. The order in each column is sorted by the mean position of the neighbours (barycentre sweeps, left to right
//     and back); the order with the fewest crossings wins.
//  4. Between two columns every line runs right, then up or down on a lane of its own, then right. Lines from the
//     same card share their lane; the lane order is the one with the fewest crossings.
// Pure: no Phaser, coordinates from (0, 0); the page adds its offset. scripts/techTreeLayout.mjs prints the crossings.

export const NODE_W = 280, NODE_H = 50;
export const COL_GAP = 150;       // room for the lanes between two columns
export const ROW_GAP = 34;        // between two cards (room for lines passing between them)
export const PASS_GAP = 16;       // between a passing line and its neighbours
export const HEADER_H = 40;       // the column labels above the cards
const LANE_STEP = 12;
const SWEEPS = 8;

/**
 * @param {{ slug: string, tier: number, prereq: string[] }[]} techs
 * @returns {{
 *   nodes: Record<string, { x: number, y: number, w: number, h: number, col: number }>,
 *   columns: { x: number, tiers: number[] }[],
 *   edges: { p: string, b: string, points: [number, number][] }[],
 *   width: number, height: number,
 * }}
 */
export function layoutTechTree(techs) {
  const bySlug = new Map(techs.map((b) => [b.slug, b]));
  const named = (b) => b.prereq.filter((p) => bySlug.has(p));

  // ---- 1. columns ----
  /** @type {Map<string, number>} */
  const col = new Map();
  const colOf = (slug, seen = new Set()) => {
    if (col.has(slug)) return col.get(slug);
    if (seen.has(slug)) throw new Error(`tech tree cycle at ${slug}`);
    seen.add(slug);
    const b = bySlug.get(slug);
    const c = Math.max(b.tier, ...named(b).map((p) => colOf(p, seen) + 1));
    col.set(slug, c);
    return c;
  };
  techs.forEach((b) => colOf(b.slug));
  const nCols = Math.max(...col.values()) + 1;

  // ---- 2. items per column: cards and passing lines ----
  /** @typedef {{ id: string, node: boolean, slug?: string, preds: string[], succs: string[] }} Item */
  /** @type {Map<string, Item>} */
  const items = new Map();
  const cols = Array.from({ length: nCols }, () => /** @type {string[]} */ ([]));
  const add = (id, c, node, slug) => { items.set(id, { id, node, slug, preds: [], succs: [] }); cols[c].push(id); };
  techs.forEach((b) => add(b.slug, col.get(b.slug), true, b.slug));
  const link = (a, z) => { items.get(a).succs.push(z); items.get(z).preds.push(a); };
  /** The chain of item ids of each edge, card to card. */
  const chains = [];
  for (const b of techs) {
    for (const p of named(b)) {
      const chain = [p];
      for (let c = col.get(p) + 1; c < col.get(b.slug); c++) {
        const id = `${p}>${b.slug}@${c}`;
        add(id, c, false);
        chain.push(id);
      }
      chain.push(b.slug);
      for (let k = 1; k < chain.length; k++) link(chain[k - 1], chain[k]);
      chains.push({ p, b: b.slug, chain });
    }
  }

  // ---- 3. order: barycentre sweeps, keep the order with the fewest crossings ----
  const index = new Map();
  const reindex = () => cols.forEach((ids) => ids.forEach((id, k) => index.set(id, k)));
  reindex();
  const crossingsBetween = (c) => {
    const segs = [];
    for (const a of cols[c]) for (const z of items.get(a).succs) segs.push([index.get(a), index.get(z)]);
    let n = 0;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        if ((segs[i][0] - segs[j][0]) * (segs[i][1] - segs[j][1]) < 0) n++;
      }
    }
    return n;
  };
  const totalCrossings = () => { let n = 0; for (let c = 0; c + 1 < nCols; c++) n += crossingsBetween(c); return n; };
  const sortBy = (c, neighbours) => {
    const ids = cols[c];
    const key = new Map(ids.map((id, k) => {
      const ns = neighbours(items.get(id));
      // No neighbour on that side: keep its place relative to the column's length.
      return [id, ns.length ? ns.reduce((s, n) => s + index.get(n), 0) / ns.length : k];
    }));
    // Columns differ in length: compare on the neighbour column's scale.
    ids.sort((x, y) => key.get(x) - key.get(y) || index.get(x) - index.get(y));
    ids.forEach((id, k) => index.set(id, k));
  };
  let best = cols.map((ids) => ids.slice()), bestN = totalCrossings();
  for (let s = 0; s < SWEEPS; s++) {
    for (let c = 1; c < nCols; c++) sortBy(c, (it) => it.preds);
    for (let c = nCols - 2; c >= 0; c--) sortBy(c, (it) => it.succs);
    const n = totalCrossings();
    if (n < bestN) { bestN = n; best = cols.map((ids) => ids.slice()); }
  }
  best.forEach((ids, c) => { cols[c] = ids; });
  // Cards without any line (the scrubbers) go to the bottom of their column, out of the way.
  const lonely = (id) => { const it = items.get(id); return it.node && !it.preds.length && !it.succs.length; };
  cols.forEach((ids, c) => { cols[c] = [...ids.filter((id) => !lonely(id)), ...ids.filter(lonely)]; });

  // ---- 3b. local search on the drawn lines: swap neighbours in a column while the crossings drop ----
  let result = route(cols);
  let score = countCrossings(result.edges);
  for (let pass = 0, better = true; better && pass < 20; pass++) {
    better = false;
    // Move each item to every other place of its column; keep a move that lowers the crossings.
    cols.forEach((ids) => {
      const movable = ids.filter((id) => !lonely(id)).length;
      for (let k = 0; k < movable; k++) {
        for (let to = 0; to < movable; to++) {
          if (to === k) continue;
          const [id] = ids.splice(k, 1);
          ids.splice(to, 0, id);
          const r = route(cols), n = countCrossings(r.edges);
          if (n < score) { score = n; result = r; better = true; break; }
          ids.splice(to, 1);
          ids.splice(k, 0, id);
        }
      }
    });
  }
  return result;

  /** Positions, lanes and lines for a column order. @param {string[][]} cols */
  function route(cols) {
  // ---- vertical placement: each column centred ----
  const heightOf = (id) => (items.get(id).node ? NODE_H : 0);
  const gapBetween = (a, z) => (items.get(a).node && items.get(z).node ? ROW_GAP : PASS_GAP);
  const colHeight = (ids) => ids.reduce((h, id, k) => h + heightOf(id) + (k ? gapBetween(ids[k - 1], id) : 0), 0);
  const bodyH = Math.max(...cols.map(colHeight));
  const colX = (c) => c * (NODE_W + COL_GAP);
  /** y of the line through an item (card centre or passing line). */
  const lineY = new Map();
  /** @type {Record<string, { x: number, y: number, w: number, h: number, col: number }>} */
  const nodes = {};
  cols.forEach((ids, c) => {
    let y = HEADER_H + PASS_GAP + (bodyH - colHeight(ids)) / 2;
    ids.forEach((id, k) => {
      if (k) y += gapBetween(ids[k - 1], id);
      const it = items.get(id);
      if (it.node) nodes[id] = { x: colX(c), y, w: NODE_W, h: NODE_H, col: c };
      lineY.set(id, y + heightOf(id) / 2);
      y += heightOf(id);
    });
    // A passing line keeps the height it comes in at when that is still clear of its neighbours: no small steps.
    ids.forEach((id, k) => {
      const it = items.get(id);
      if (it.node) return;
      const want = lineY.get(it.preds[0]);
      const edge = (j, side) => (j < 0 || j >= ids.length ? -side * Infinity
        : lineY.get(ids[j]) + side * (heightOf(ids[j]) / 2 + 8));
      if (want > edge(k - 1, 1) && want < edge(k + 1, -1)) lineY.set(id, want);
    });
  });

  // ---- 4. lanes between two columns ----
  /** lane x of the segment leaving item `a` in its gap */
  const laneX = new Map();
  for (let c = 0; c + 1 < nCols; c++) {
    const x0 = colX(c) + NODE_W, x1 = colX(c + 1);
    // One group per source item with at least one bend.
    const groups = [];
    for (const a of cols[c]) {
      const ya = lineY.get(a);
      const ys = items.get(a).succs.map((z) => lineY.get(z)).filter((y) => Math.abs(y - ya) > 0.5);
      if (ys.length) groups.push({ a, ya, lo: Math.min(ya, ...ys), hi: Math.max(ya, ...ys), ys });
    }
    if (!groups.length) continue;
    const step = Math.min(LANE_STEP, (x1 - x0 - 40) / Math.max(1, groups.length - 1));
    const xs = (n) => Array.from({ length: n }, (_, k) => (x0 + x1) / 2 + (k - (n - 1) / 2) * step);
    // Crossings of a lane order: a horizontal piece of one group against the vertical of another.
    const cost = (order) => {
      const x = xs(order.length);
      let n = 0;
      order.forEach((g, i) => order.forEach((h, j) => {
        if (i === j) return;
        // g's horizontals: from x0 to g's lane at ya; from g's lane to x1 at each target y.
        const hits = (y, from, to) => y > h.lo + 0.5 && y < h.hi - 0.5 && x[j] > Math.min(from, to) && x[j] < Math.max(from, to);
        if (hits(g.ya, x0, x[i])) n++;
        for (const y of g.ys) if (hits(y, x[i], x1)) n++;
      }));
      return n;
    };
    // Start: lines going down on the left (lowest source leftmost), lines going up on the right; then swap neighbours.
    const down = (g) => g.hi > g.ya + 0.5 && !(g.lo < g.ya - 0.5);
    const order = [...groups.filter(down).sort((g, h) => h.ya - g.ya), ...groups.filter((g) => !down(g)).sort((g, h) => g.ya - h.ya)];
    let n = cost(order);
    for (let pass = 0, better = true; better && pass < 50; pass++) {
      better = false;
      for (let k = 0; k + 1 < order.length; k++) {
        [order[k], order[k + 1]] = [order[k + 1], order[k]];
        const m = cost(order);
        if (m < n) { n = m; better = true; } else [order[k], order[k + 1]] = [order[k + 1], order[k]];
      }
    }
    xs(order.length).forEach((x, k) => laneX.set(order[k].a, x));
  }

  // ---- edges as polylines, card to card ----
  const edges = chains.map(({ p, b, chain }) => {
    /** @type {[number, number][]} */
    const pts = [];
    for (let k = 0; k + 1 < chain.length; k++) {
      const a = chain[k], z = chain[k + 1], c = col.get(p) + k;
      const ya = lineY.get(a), yz = lineY.get(z);
      const x0 = colX(c) + NODE_W, x1 = colX(c + 1);
      if (k === 0) pts.push([x0, ya]);
      else pts.push([colX(c), ya], [x0, ya]);   // across the column the line passes
      if (Math.abs(yz - ya) > 0.5) { const lx = laneX.get(a); pts.push([lx, ya], [lx, yz]); }
      pts.push([x1, yz]);
    }
    return { p, b, points: simplify(pts) };
  });

  const columns = cols.map((ids, c) => ({
    x: colX(c),
    tiers: [...new Set(ids.filter((id) => items.get(id).node).map((id) => bySlug.get(id).tier))].sort((a, z) => a - z),
  }));
  return { nodes, columns, edges, width: colX(nCols - 1) + NODE_W, height: HEADER_H + bodyH + 2 * PASS_GAP };
  }
}

/** Crossings between the drawn lines (axis-parallel pieces; touching ends and shared pieces do not count). */
export function countCrossings(edges) {
  const pieces = [];
  edges.forEach((e, k) => {
    for (let i = 0; i + 1 < e.points.length; i++) pieces.push({ k, e, a: e.points[i], z: e.points[i + 1] });
  });
  const horiz = pieces.filter((s) => s.a[1] === s.z[1] && s.a[0] !== s.z[0]);
  const vert = pieces.filter((s) => s.a[0] === s.z[0] && s.a[1] !== s.z[1]);
  let n = 0;
  for (const h of horiz) {
    const hx0 = Math.min(h.a[0], h.z[0]), hx1 = Math.max(h.a[0], h.z[0]), y = h.a[1];
    for (const v of vert) {
      if (v.k === h.k) continue;
      // Lines of the same source share their first pieces; lines into the same target share their last ones.
      if (v.e.p === h.e.p || v.e.b === h.e.b) continue;
      const vy0 = Math.min(v.a[1], v.z[1]), vy1 = Math.max(v.a[1], v.z[1]), x = v.a[0];
      if (x > hx0 + 0.5 && x < hx1 - 0.5 && y > vy0 + 0.5 && y < vy1 - 0.5) n++;
    }
  }
  return n;
}

/** Drops repeated points and the middle of three points on one straight line (a zero-length piece breaks a stroke). */
function simplify(pts) {
  const out = [];
  for (const q of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last[0] - q[0]) < 0.01 && Math.abs(last[1] - q[1]) < 0.01) continue;
    const prev = out[out.length - 2];
    if (prev && ((prev[0] === last[0] && last[0] === q[0]) || (prev[1] === last[1] && last[1] === q[1]))) out[out.length - 1] = q;
    else out.push(q);
  }
  return out;
}
