// @ts-check
// Road traffic: cars and buses (decorations, never saved) driving between the settlements on the roads of the
// SettlementMap (spec/buildings-and-tech-tree.md#települések-és-utak). Owned by World.
//
// - Vehicles only exist around the camera target: they are spawned within the render distance (on a road between two
//   settlements, or inside a settlement on its way out), fade in, and fade out when they get too far.
// - A trip: from a settlement's edge (port) along the road to the other settlement, in through its streets to the
//   street node nearest its centre, out through the port of the next road. The next destination is a nearby
//   settlement joined by road, picked at random (closer ones more likely, the road it came on only if there is no other).
// - Right-hand traffic: the path is offset to the right of the road centreline; corners are rounded.
// - Fading is dithered (screen-door) per instance, so the vehicles stay opaque: no transparency sorting.
// - Trucks (spec "Teherforgalom", approved 2026-12-07): trucks, tankers and semi-trucks appear at the road ports of the
//   industrial buildings and drive between them on the industrial roads (IndustryRoads) and the settlement roads; the
//   truck and the semi-truck also go to a settlement reached by road and back. Cars and buses never take an
//   industrial road: they only follow the routed roads between the settlements.
import * as THREE from 'three';
import { DX, DZ } from '../sim/settlements.js';
import { CELL } from './grid.js';
import { Fleet, FADE_TIME, entryFrom } from './fleet.js';

/** Spawn weights of the traffic models. */
const MODELS = { 'car-sedan': 3, 'car-hatchback': 3, 'car-suv': 2, 'car-pickup': 2, 'car-van': 1.5, 'bus-city': 0.6, 'bus-coach': 0.5 };
const BUS = new Set(['bus-city', 'bus-coach']);
/** Trucks: spawn weight, half length (m, measured from the GLBs) and whether it also drives to settlements. The truck
 *  models face +z, the cars -z. */
const TRUCKS = {
  truck: { w: 3, half: 3.75, town: true },
  'tanker-truck': { w: 2, half: 5.3, town: false },
  'semi-truck': { w: 1.5, half: 8.8, town: true },
};
/** Trucks: per connected industrial building in view, at most; chance to head for a settlement; waiting time (s). */
const TRUCKS_PER_BUILDING = 0.75, MAX_TRUCKS = 24, TOWN_CHANCE = 0.35, WAIT_MIN = 3, WAIT_SPAN = 4;
const SPEED_TRUCK = 12;
/** Road cells a truck's route search may visit. */
const SEARCH_LIMIT = 40000;
/** Lane: distance of the driving line from the road centreline (m); road surface height (m). */
const LANE = 1.15, ROAD_Y = 0.3;
/** Speeds (m/s): on the open road, inside settlements; acceleration (m/s²). */
const SPEED_ROAD = 16, SPEED_BUS = 13, SPEED_TOWN = 8, ACCEL = 3;
/** Following: keep this gap (m, bumper to bumper) to the vehicle ahead; look this far ahead (m). */
const GAP = 3, LOOK_AHEAD = 16;
/** Half the length of a vehicle (m), for bumper-to-bumper gaps. */
const HALF_LENGTH = (slug) => (slug in TRUCKS ? TRUCKS[slug].half : BUS.has(slug) ? 6.3 : slug === 'car-pickup' || slug === 'car-van' ? 2.7 : 2.4);
/** Vehicles per render distance: one per this many metres of render distance. */
const PER_METRE = 1 / 11;

/**
 * Driving line of a centreline polyline: offset LANE to the right, corners rounded, U-turns as a small loop.
 * @param {{ x: number, z: number }[]} raw centreline points (axis-aligned legs)
 * @returns {{ x: Float32Array, z: Float32Array, s: Float32Array, len: number }}
 */
export function drivingLine(raw) {
  const pts = [];
  for (const p of raw) {
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.05) continue;
    pts.push(p);
  }
  // drop the middle of straight runs
  const P = pts.filter((p, k) => {
    if (k === 0 || k === pts.length - 1) return true;
    const a = pts[k - 1], b = pts[k + 1];
    return Math.abs((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) > 1e-3 || (p.x - a.x) * (b.x - p.x) + (p.z - a.z) * (b.z - p.z) < 0;
  });
  const dir = (a, b) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l, l }; };
  const right = (d) => ({ x: -d.z, z: d.x });
  /** @type {{ x: number, z: number }[]} */
  const out = [];
  for (let k = 0; k < P.length; k++) {
    const p = P[k];
    const din = k > 0 ? dir(P[k - 1], p) : null, dout = k < P.length - 1 ? dir(p, P[k + 1]) : null;
    if (!din || !dout) {
      const d = /** @type {{x:number,z:number}} */ (din ?? dout), r = right(d);
      out.push({ x: p.x + r.x * LANE, z: p.z + r.z * LANE });
      continue;
    }
    const ri = right(din), ro = right(dout);
    const dot = din.x * dout.x + din.z * dout.z;
    if (dot < -0.5) {   // U-turn (a dead end): a loop ahead of the point
      for (let q = 0; q <= 6; q++) {
        const t = (q / 6) * Math.PI;
        out.push({ x: p.x + din.x * 1.6 * Math.sin(t) + ri.x * LANE * Math.cos(t), z: p.z + din.z * 1.6 * Math.sin(t) + ri.z * LANE * Math.cos(t) });
      }
      continue;
    }
    // corner: the offset point, then rounded with a quadratic curve of radius r
    const c = { x: p.x + (ri.x + ro.x) * LANE, z: p.z + (ri.z + ro.z) * LANE };
    const r = Math.min(4.5, din.l / 2, dout.l / 2);
    const a = { x: c.x - din.x * r, z: c.z - din.z * r }, b = { x: c.x + dout.x * r, z: c.z + dout.z * r };
    for (let q = 0; q <= 5; q++) {
      const t = q / 5, u = 1 - t;
      out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z });
    }
  }
  const n = out.length;
  const x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    x[k] = out[k].x; z[k] = out[k].z;
    s[k] = k ? s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1]) : 0;
  }
  return { x, z, s, len: n ? s[n - 1] : 0 };
}

export class TrafficLayer {
  /**
   * @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, sim: import('../sim/simulation.js').Simulation,
   *   root: THREE.Group }} ctx
   */
  constructor(ctx) {
    /** @type {any} the flat map's layer (replaced in step 4 of plans/terrain-integration-plan.md) */
    this.ctx = ctx;
    this.cap = 64;
    /** @type {Map<string, Fleet>} */
    this.fleets = new Map();
    for (const slug of [...Object.keys(MODELS), ...Object.keys(TRUCKS)]) {
      const proto = ctx.lib.get(slug);
      if (proto) this.fleets.set(slug, new Fleet(proto.groups, ctx.root, this.cap));
    }
    /** @type {any[]} */
    this.vehicles = [];
    this.spawnTimer = 0;
    this.nextId = 1;
    this.rand = Math.random;
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.one = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
    /** reused instance entries, so drawing allocates nothing per frame @type {import('./fleet.js').FleetEntry[]} */
    this.pool = [];
    /** reused per-fleet instance lists @type {Map<string, import('./fleet.js').FleetEntry[]>} */
    this.lists = new Map([...this.fleets.keys()].map((k) => [k, []]));
  }

  get map() { return this.ctx.sim.settlements; }
  get industry() { return this.ctx.sim.industry; }

  pickModel() {
    const total = Object.values(MODELS).reduce((a, b) => a + b, 0);
    let r = this.rand() * total;
    for (const [slug, w] of Object.entries(MODELS)) { r -= w; if (r <= 0 && this.fleets.has(slug)) return slug; }
    return [...this.fleets.keys()][0];
  }

  /** Cell centres of a road, from settlement `from` to the other end. */
  roadPoints(link, from) {
    const cells = link.a === from ? link.path : [...link.path].reverse();
    return cells.map((c) => ({ x: (c.i + 0.5) * CELL, z: (c.j + 0.5) * CELL }));
  }

  portOf(link, s) { return link.a === s ? link.pa : link.pb; }

  /** Centreline from a street node of settlement s, out through the port of `link`, along the road. */
  leg(s, fromNode, link) {
    const g = this.map.streets(s);
    const port = this.portOf(link, s);
    const exitNode = g.portNode[s.ports.indexOf(port)];
    const nodes = this.map.streetRoute(g, fromNode, exitNode).map((k) => g.nodes[k]);
    return [...nodes, { x: port.x, z: port.z }, ...this.roadPoints(link, s)];
  }

  /** A next road from settlement s for a vehicle that came on `came` (closer destinations more likely). */
  nextLink(s, came) {
    const links = this.map.linksOf(s);
    const options = links.length > 1 ? links.filter((l) => l !== came) : links;
    if (!options.length) return null;
    const w = options.map((l) => 1 / Math.max(50, l.path.length));
    let r = this.rand() * w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < options.length; k++) { r -= w[k]; if (r <= 0) return options[k]; }
    return options[options.length - 1];
  }

  /** Sets a vehicle on a new centreline; the vehicle is heading for settlement `dest`, arriving by `link`. */
  setPath(v, raw, dest, link) {
    v.line = drivingLine(raw);
    v.pos = 0;
    v.dest = dest;
    v.link = link;
    v.townAt = this.townStretches(v.line);
  }

  /** Arc-length intervals of a driving line inside settlements (slower there). */
  townStretches(line) {
    const out = [];
    let start = -1;
    const n = line.x.length;
    for (let k = 0; k < n; k++) {
      const i = Math.floor(line.x[k] / CELL), j = Math.floor(line.z[k] / CELL);
      const inTown = this.map.settlementsIn(i - 3, j - 3, 7, 7).length > 0;
      if (inTown && start < 0) start = line.s[k];
      if (!inTown && start >= 0) { out.push([start, line.s[k]]); start = -1; }
    }
    if (start >= 0) out.push([start, line.len]);
    return out;
  }

  /** Arrived at the end of the road into `v.dest`: drive in to its centre and out on the next road. */
  arrive(v) {
    const s = v.dest;
    const next = this.nextLink(s, v.link);
    if (!next) { v.fadeDir = -1; return; }
    const g = this.map.streets(s);
    const inPort = this.portOf(v.link, s);
    const inNode = g.portNode[s.ports.indexOf(inPort)];
    const lastCell = v.link.a === s ? v.link.path[0] : v.link.path[v.link.path.length - 1];
    const raw = [{ x: (lastCell.i + 0.5) * CELL, z: (lastCell.j + 0.5) * CELL }, { x: inPort.x, z: inPort.z },
      ...this.map.streetRoute(g, inNode, g.centre).map((k) => g.nodes[k]),
      ...this.leg(s, g.centre, next).slice(1)];
    this.setPath(v, raw, next.a === s ? next.b : next.a, next);
  }

  /** A new vehicle near the camera: on a road between two settlements, or leaving a settlement. */
  spawn(target, R) {
    const map = this.map;
    // The routed roads grow with the explored map: their bounding boxes (cells) rule out the far ones cheaply.
    const ti = target.x / CELL, tj = target.z / CELL, rc = (R * 0.9) / CELL;
    const near = map.paths.filter((l) => l.box.i1 >= ti - rc && l.box.i0 <= ti + rc && l.box.j1 >= tj - rc && l.box.j0 <= tj + rc
      && l.path.some((c, k) => k % 8 === 0 && Math.hypot((c.i + 0.5) * CELL - target.x, (c.j + 0.5) * CELL - target.z) < R * 0.9));
    if (!near.length) return;
    const link = near[Math.floor(this.rand() * near.length)];
    const forward = this.rand() < 0.5;
    const from = forward ? link.a : link.b, to = forward ? link.b : link.a;
    const slug = this.pickModel();
    const v = { id: this.nextId++, slug, speed: 0, fade: 0, fadeDir: 1, x: 0, z: 0, hx: 0, hz: -1, line: null, pos: 0, dest: to, link, townAt: [] };
    if (this.rand() < 0.3 && Math.hypot((from.i + from.w / 2) * CELL - target.x, (from.j + from.d / 2) * CELL - target.z) < R) {
      // leaving a settlement: from a random street node
      const g = map.streets(from);
      this.setPath(v, this.leg(from, Math.floor(this.rand() * g.nodes.length), link), to, link);
    } else {
      // somewhere on the road within the render distance
      const pts = this.roadPoints(link, from);
      const ok = pts.map((p, k) => k).filter((k) => Math.hypot(pts[k].x - target.x, pts[k].z - target.z) < R * 0.9);
      if (!ok.length) return;
      const k0 = ok[Math.floor(this.rand() * ok.length)];
      this.setPath(v, pts.slice(Math.max(0, k0 - 1)), to, link);
      v.speed = BUS.has(slug) ? SPEED_BUS : SPEED_ROAD;
    }
    if (!v.line || v.line.len < 1) return;
    this.place(v);
    // not on top of another vehicle
    if (this.vehicles.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 14)) return;
    this.vehicles.push(v);
  }

  /** Position and heading on the driving line at v.pos. */
  place(v) {
    const L = v.line, n = L.x.length;
    let k = v.seg ?? 0;
    if (k >= n - 1 || L.s[k] > v.pos) k = 0;
    while (k < n - 2 && L.s[k + 1] < v.pos) k++;
    v.seg = k;
    const span = L.s[k + 1] - L.s[k] || 1;
    const t = Math.min(1, Math.max(0, (v.pos - L.s[k]) / span));
    v.x = L.x[k] + (L.x[k + 1] - L.x[k]) * t;
    v.z = L.z[k] + (L.z[k + 1] - L.z[k]) * t;
    const hx = L.x[k + 1] - L.x[k], hz = L.z[k + 1] - L.z[k], hl = Math.hypot(hx, hz);
    if (hl > 1e-4) { v.hx = hx / hl; v.hz = hz / hl; }
  }

  /**
   * @param {number} dt game seconds (real time times the game speed, spec/dashboard.md)
   * @param {{ running: boolean, target: THREE.Vector3, renderDistance: number }} opts
   */
  update(dt, { running, target, renderDistance }) {
    if (!this.fleets.size) return;
    if (running) {
      // At 2x / 5x a frame covers more game time: it is driven in steps of at most 0.1 s, so following and giving way
      // stay as exact as at 1x (and a long hitch is cut at 0.5 s).
      const total = Math.min(dt, 0.5), steps = Math.ceil(total / 0.1 - 1e-9);
      for (let n = 0; n < steps; n++) this.step(total / steps, target, renderDistance);
    }
    this.draw();
  }

  /** One step of the road traffic: spawning, then every vehicle drives. */
  step(dt, target, renderDistance) {
    const R = renderDistance;
    const want = Math.min(this.cap, Math.round(R * PER_METRE));
    {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.countActive(false) < want) {
        this.spawnTimer = 0.35;
        this.spawn(target, R);
      }
      this.truckTimer = (this.truckTimer ?? 0) - dt;
      if (this.truckTimer <= 0) {
        this.truckTimer = 0.5;
        const sites = this.truckSites(target, R);
        const trucks = Math.min(MAX_TRUCKS, Math.round(sites.length * TRUCKS_PER_BUILDING));
        if (sites.length && this.countActive(true) < trucks) this.spawnTruck(sites, R);
      }
      for (const v of this.vehicles) this.drive(v, dt, target, R);
      // drop the faded-out vehicles in place (no new array per step)
      let n = 0;
      for (const v of this.vehicles) if (!(v.fadeDir < 0 && v.fade <= 0)) this.vehicles[n++] = v;
      this.vehicles.length = n;
    }
  }

  /** Vehicles not fading out: trucks (true) or cars and buses (false). */
  countActive(trucks) {
    let n = 0;
    for (const v of this.vehicles) if (v.fadeDir > 0 && !!v.truck === trucks) n++;
    return n;
  }

  drive(v, dt, target, R) {
    v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / FADE_TIME));
    if (v.wait > 0) {   // a truck at a building: stands, then turns round on its next trip
      v.wait -= dt;
      v.speed = 0;
      if (v.wait <= 0) this.nextTrip(v, R);
      if (Math.hypot(v.x - target.x, v.z - target.z) > R + 40) v.fadeDir = -1;
      return;
    }
    const inTown = v.townAt.some(([a, b]) => v.pos >= a - 15 && v.pos <= b + 15);
    let top = inTown ? SPEED_TOWN : v.truck ? SPEED_TRUCK : BUS.has(v.slug) ? SPEED_BUS : SPEED_ROAD;
    // Keep clear of every vehicle in front (bumper to bumper, its length counted): follow one going the same way,
    // and at a crossing give way to the one coming from the right (right-hand rule). Oncoming traffic keeps its own
    // lane. Two vehicles blocking each other for long (a rare deadlock) let one of them pass for a moment.
    v.ghost = Math.max(0, (v.ghost ?? 0) - dt);
    let blocked = false;
    v.blocker = null;
    if (!v.ghost) {
      const myHalf = HALF_LENGTH(v.slug);
      for (const o of this.vehicles) {
        if (o === v || o.fade <= 0) continue;
        const dx = o.x - v.x, dz = o.z - v.z;
        // a tiny tie-break by id: two vehicles side by side or on the same spot (after merging into one street) are
        // never both "behind" each other, so one of them waits and they separate
        const ahead = dx * v.hx + dz * v.hz + (v.id > o.id ? 0.02 : -0.02);
        if (ahead <= 0) continue;
        const gap = ahead - myHalf - HALF_LENGTH(o.slug);
        if (gap > LOOK_AHEAD) continue;
        const right = -dx * v.hz + dz * v.hx;   // > 0: the other vehicle is on my right
        const dot = o.hx * v.hx + o.hz * v.hz;
        if (dot < -0.5) continue;                                 // oncoming, in the other lane
        if (dot > 0.5) {                                          // same way: follow
          if (Math.abs(right) > 1.8) continue;
          top = Math.min(top, gap < GAP ? 0 : Math.min(top, o.speed + (gap - GAP) * 0.8));
        } else {                                                  // crossing my path
          const inMyLane = Math.abs(right) < 2.4;
          const fromRight = right > 0;
          if (Math.abs(right) > HALF_LENGTH(o.slug) + 3.5) continue;
          if (inMyLane || fromRight) top = Math.min(top, gap < GAP + 3 ? 0 : top * 0.5);
        }
        if (top === 0) { blocked = true; v.blocker = o; break; }
      }
    }
    v.stuck = blocked && v.speed < 0.5 ? (v.stuck ?? 0) + dt : 0;
    if (v.stuck > 4) {
      // a real deadlock only if the waiting goes round in a circle back to this vehicle (a queue just waits)
      let o = v.blocker;
      for (let k = 0; o && k < 12; k++, o = o.blocker) if (o === v) { v.ghost = 2.5; break; }
      v.stuck = 0;
    }
    v.speed += Math.max(-ACCEL * 3 * dt, Math.min(ACCEL * dt, top - v.speed));
    v.pos += v.speed * dt;
    if (v.pos >= v.line.len) {
      if (v.fadeDir < 0) { v.fade = 0; return; }
      const over = v.pos - v.line.len;
      if (v.truck) {
        v.pos = v.line.len;
        this.place(v);
        this.truckArrive(v, R);
        return;
      }
      this.arrive(v);
      v.pos = Math.min(over, v.line.len);
    }
    this.place(v);
    if (Math.hypot(v.x - target.x, v.z - target.z) > R + 40) v.fadeDir = -1;
  }

  draw() {
    const lists = this.lists;
    for (const list of lists.values()) list.length = 0;
    let used = 0;
    for (const v of this.vehicles) {
      if (!v.line) continue;
      this.q.setFromAxisAngle(this.up, Math.atan2(-v.hx, -v.hz) + (v.truck ? Math.PI : 0));
      const e = entryFrom(this.pool, used++);
      e.m.compose(this.p.set(v.x, ROAD_Y, v.z), this.q, this.one);
      e.fade = v.fade;
      lists.get(v.slug)?.push(e);
    }
    for (const [slug, list] of lists) this.fleets.get(slug)?.write(list);
  }

  // ---------- trucks ----------
  /** Connected industrial buildings within the render distance: their unit id and the road port they use. */
  truckSites(target, R) {
    const { sim } = this.ctx;
    const out = [];
    for (const [id, ports] of this.industry.ports) {
      const port = ports.find((q) => this.industry.roads.has(`${q.i},${q.j}`));
      if (!port || Math.hypot(port.x - target.x, port.z - target.z) > R * 0.9) continue;
      if (sim.unit(id)) out.push({ unit: id, port });
    }
    return out;
  }

  pickTruck() {
    const list = Object.entries(TRUCKS).filter(([slug]) => this.fleets.has(slug));
    let r = this.rand() * list.reduce((a, [, t]) => a + t.w, 0);
    for (const [slug, t] of list) { r -= t.w; if (r <= 0) return slug; }
    return list[0][0];
  }

  /** A new truck at the road port of an industrial building in view, leaving for its first trip. */
  spawnTruck(sites, R) {
    const site = sites[Math.floor(this.rand() * sites.length)];
    const slug = this.pickTruck();
    if (!slug) return;
    const { port } = site;
    if (this.vehicles.some((o) => Math.hypot(o.x - port.x, o.z - port.z) < 14)) return;
    const v = { id: this.nextId++, slug, truck: true, speed: 0, fade: 0, fadeDir: 1, x: port.x, z: port.z, hx: DX[port.dir], hz: DZ[port.dir],
      line: null, pos: 0, dest: null, link: null, townAt: [], wait: 0, at: { unit: site.unit, port }, tail: null };
    this.nextTrip(v, R);
    if (!v.line) return;
    this.place(v);
    this.vehicles.push(v);
  }

  /**
   * Road cells reachable from a cell over the joined settlement and industrial roads (breadth first, along the
   * connection masks of both cells), at most maxDepth cells away.
   * @returns {{ prev: Map<string, string | null>, order: string[], depth: Map<string, number> }}
   */
  search(startKey, maxDepth) {
    const roads = this.map.roads, ind = this.industry.roads;
    const mask = (k) => (roads.get(k) ?? 0) | (ind.get(k) ?? 0);
    /** @type {Map<string, string | null>} */
    const prev = new Map([[startKey, null]]);
    const order = [startKey];
    const depth = new Map([[startKey, 0]]);
    for (let h = 0; h < order.length && order.length < SEARCH_LIMIT; h++) {
      const k = order[h], m = mask(k);
      const dk = /** @type {number} */ (depth.get(k));
      if (dk >= maxDepth) continue;
      const [i, j] = k.split(',').map(Number);
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const nk = `${i + DX[d]},${j + DZ[d]}`;
        if (prev.has(nk) || !(mask(nk) & (1 << ((d + 2) % 4)))) continue;
        prev.set(nk, k);
        depth.set(nk, dk + 1);
        order.push(nk);
      }
    }
    return { prev, order, depth };
  }

  /** Cell centres from the search start to a reached cell. */
  pathTo(prev, k) {
    const out = [];
    for (let c = k; c; c = prev.get(c) ?? null) {
      const [i, j] = c.split(',').map(Number);
      out.push({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL });
    }
    return out.reverse();
  }

  /**
   * The next trip of a truck from where it stands (v.at: an industrial building's port, or a settlement it reached):
   * to an industrial building reached by road (closer ones more likely), or for trucks and semi-trucks sometimes to a
   * settlement. Its line starts with the end of the previous one, so it turns round where it stopped.
   */
  nextTrip(v, R) {
    const at = v.at;
    /** the way out: to the start cell of the road search */
    let out, startKey;
    if (at.unit !== undefined) {
      out = [{ x: at.port.x, z: at.port.z }];
      startKey = `${at.port.i},${at.port.j}`;
    } else {
      const g = this.map.streets(at.s);
      const exit = g.portNode[at.s.ports.indexOf(at.port)];
      out = [...this.map.streetRoute(g, g.centre, exit).map((k) => g.nodes[k]), { x: at.port.x, z: at.port.z }];
      startKey = `${at.port.i},${at.port.j}`;
    }
    const { prev, order, depth } = this.search(startKey, Math.ceil((2 * R) / CELL));
    /** @type {{ k: string, d: number, unit?: number, port?: any, s?: any }[]} */
    const plants = [], towns = [];
    const townPorts = this.settlementPorts();
    for (const k of order) {
      const d = /** @type {number} */ (depth.get(k));
      const unit = this.industry.portCell.get(k);
      if (unit !== undefined && unit !== at.unit && this.ctx.sim.unit(unit)) {
        const port = this.industry.ports.get(unit)?.find((q) => `${q.i},${q.j}` === k);
        if (port) plants.push({ k, d, unit, port });
      }
      const t = townPorts.get(k);
      if (t && t.s !== at.s) towns.push({ k, d, ...t });
    }
    const pick = (list) => {
      const w = list.map((o) => 1 / Math.max(10, o.d));
      let r = this.rand() * w.reduce((a, b) => a + b, 0);
      for (let n = 0; n < list.length; n++) { r -= w[n]; if (r <= 0) return list[n]; }
      return list[list.length - 1];
    };
    const toTown = TRUCKS[v.slug].town && towns.length && (this.rand() < TOWN_CHANCE || !plants.length);
    const goal = toTown ? pick(towns) : plants.length ? pick(plants) : null;
    if (!goal) { v.fadeDir = -1; v.wait = 0; return; }
    const cells = this.pathTo(prev, goal.k);
    let arrive;
    if (goal.unit !== undefined) {
      arrive = [{ x: goal.port.x, z: goal.port.z }];
      v.next = { unit: goal.unit, port: goal.port };
    } else {
      const g = this.map.streets(goal.s);
      const inNode = g.portNode[goal.s.ports.indexOf(goal.port)];
      arrive = [{ x: goal.port.x, z: goal.port.z }, ...this.map.streetRoute(g, inNode, g.centre).map((k) => g.nodes[k])];
      v.next = { s: goal.s, port: goal.port };
    }
    const raw = [...(v.tail ?? []), ...out, ...cells, ...arrive];
    v.line = drivingLine(raw);
    v.townAt = this.townStretches(v.line);
    v.tail = raw.slice(-2);
    v.seg = 0;
    // continue from where the truck stands (the start of the new line is the end of the previous one)
    let best = 0, bestD = Infinity;
    for (let k = 0; k < Math.min(v.line.x.length, 24); k++) {
      const dd = Math.hypot(v.line.x[k] - v.x, v.line.z[k] - v.z);
      if (dd < bestD) { bestD = dd; best = k; }
    }
    v.pos = v.tail && v.line.s[best] !== undefined && bestD < 4 ? v.line.s[best] : 0;
  }

  /** Settlement road ports: port cell -> the settlement and its port. */
  settlementPorts() {
    const out = new Map();
    for (const l of this.map.paths) {
      out.set(`${l.pa.i},${l.pa.j}`, { s: l.a, port: l.pa });
      out.set(`${l.pb.i},${l.pb.j}`, { s: l.b, port: l.pb });
    }
    return out;
  }

  /** End of a truck's line: it stands a while at a building; in a settlement it turns round at once. */
  truckArrive(v, R) {
    v.at = v.next;
    if (v.at?.unit !== undefined && !this.ctx.sim.unit(v.at.unit)) { v.fadeDir = -1; return; }   // destroyed meanwhile
    if (v.at?.unit !== undefined) v.wait = WAIT_MIN + this.rand() * WAIT_SPAN;
    else this.nextTrip(v, R);
  }

  dispose() {
    for (const f of this.fleets.values()) f.dispose();
    this.fleets.clear();
    this.vehicles = [];
  }
}
