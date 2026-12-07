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
import * as THREE from 'three';

/** Spawn weights of the traffic models. */
const MODELS = { 'car-sedan': 3, 'car-hatchback': 3, 'car-suv': 2, 'car-pickup': 2, 'car-van': 1.5, 'bus-city': 0.6, 'bus-coach': 0.5 };
const BUS = new Set(['bus-city', 'bus-coach']);
/** Lane: distance of the driving line from the road centreline (m); road surface height (m). */
const LANE = 1.15, ROAD_Y = 0.3;
/** Speeds (m/s): on the open road, inside settlements; acceleration (m/s²). */
const SPEED_ROAD = 16, SPEED_BUS = 13, SPEED_TOWN = 8, ACCEL = 3;
/** Following: keep this gap (m, bumper to bumper) to the vehicle ahead; look this far ahead (m). */
const GAP = 3, LOOK_AHEAD = 16;
/** Half the length of a vehicle (m), for bumper-to-bumper gaps. */
const HALF_LENGTH = (slug) => (BUS.has(slug) ? 6.3 : slug === 'car-pickup' || slug === 'car-van' ? 2.7 : 2.4);
const FADE_TIME = 1.2;
const CELL = 5;
/** Vehicles per render distance: one per this many metres of render distance. */
const PER_METRE = 1 / 11;

/** Dithered fade: per-instance aFade (0..1); fragments are discarded on a screen-space noise below it. */
function fadeMaterial(src) {
  const m = src.clone();
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute float aFade;\nvarying float vFade;\n#include <common>')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', 'varying float vFade;\n#include <common>')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n'
        + 'if (vFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vFade) discard;');
  };
  m.customProgramCacheKey = () => 'traffic-fade';
  return m;
}

/** The k-th matrix of a reusable pool, created on first use. @param {THREE.Matrix4[]} pool @param {number} k */
function matrixFrom(pool, k) {
  return pool[k] ?? (pool[k] = new THREE.Matrix4());
}

class Fleet {
  /** One InstancedMesh per material group of a model, with a per-instance fade attribute. */
  constructor(groups, parent, cap) {
    this.cap = cap;
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.fade.setUsage(THREE.DynamicDrawUsage);
    this.meshes = groups.map(({ geometry, material }) => {
      const g = geometry.clone();
      g.setAttribute('aFade', this.fade);
      const mesh = new THREE.InstancedMesh(g, fadeMaterial(material), cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;   // the instances move every frame
      mesh.count = 0;
      parent.add(mesh);
      return mesh;
    });
    this.parent = parent;
  }

  /** @param {{ m: THREE.Matrix4, fade: number }[]} list */
  write(list) {
    const n = Math.min(list.length, this.cap);
    for (const mesh of this.meshes) {
      for (let k = 0; k < n; k++) mesh.setMatrixAt(k, list[k].m);
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let k = 0; k < n; k++) this.fade.setX(k, list[k].fade);
    this.fade.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.meshes) {
      this.parent.remove(mesh);
      mesh.geometry.dispose();
      /** @type {THREE.Material} */ (mesh.material).dispose();
      mesh.dispose();
    }
  }
}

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
    this.ctx = ctx;
    this.cap = 64;
    /** @type {Map<string, Fleet>} */
    this.fleets = new Map();
    for (const slug of Object.keys(MODELS)) {
      const proto = ctx.lib.get(slug);
      if (proto) this.fleets.set(slug, new Fleet(proto.groups, ctx.root, this.cap));
    }
    /** @type {any[]} */
    this.vehicles = [];
    this.spawnTimer = 0;
    this.nextId = 1;
    this.rand = Math.random;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.one = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
    /** reused instance matrices, so drawing allocates nothing per frame @type {THREE.Matrix4[]} */
    this.pool = [];
  }

  get map() { return this.ctx.sim.settlements; }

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
    const near = map.paths.filter((l) => l.path.some((c, k) => k % 8 === 0
      && Math.hypot((c.i + 0.5) * CELL - target.x, (c.j + 0.5) * CELL - target.z) < R * 0.9));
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
   * @param {number} dt seconds
   * @param {{ running: boolean, target: THREE.Vector3, renderDistance: number }} opts
   */
  update(dt, { running, target, renderDistance }) {
    if (!this.fleets.size) return;
    const R = renderDistance;
    const want = Math.min(this.cap, Math.round(R * PER_METRE));
    if (running) {
      dt = Math.min(dt, 0.1);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.vehicles.filter((v) => v.fadeDir > 0).length < want) {
        this.spawnTimer = 0.35;
        this.spawn(target, R);
      }
      for (const v of this.vehicles) this.drive(v, dt, target, R);
      this.vehicles = this.vehicles.filter((v) => !(v.fadeDir < 0 && v.fade <= 0));
    }
    this.draw();
  }

  drive(v, dt, target, R) {
    v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / FADE_TIME));
    const inTown = v.townAt.some(([a, b]) => v.pos >= a - 15 && v.pos <= b + 15);
    let top = inTown ? SPEED_TOWN : BUS.has(v.slug) ? SPEED_BUS : SPEED_ROAD;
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
      this.arrive(v);
      v.pos = Math.min(over, v.line.len);
    }
    this.place(v);
    if (Math.hypot(v.x - target.x, v.z - target.z) > R + 40) v.fadeDir = -1;
  }

  draw() {
    /** @type {Map<string, { m: THREE.Matrix4, fade: number }[]>} */
    const lists = new Map([...this.fleets.keys()].map((k) => [k, []]));
    let used = 0;
    for (const v of this.vehicles) {
      if (!v.line) continue;
      this.q.setFromAxisAngle(this.up, Math.atan2(-v.hx, -v.hz));
      const m = matrixFrom(this.pool, used++).compose(this.p.set(v.x, ROAD_Y, v.z), this.q, this.one);
      lists.get(v.slug)?.push({ m, fade: v.fade });
    }
    for (const [slug, list] of lists) this.fleets.get(slug)?.write(list);
  }

  dispose() {
    for (const f of this.fleets.values()) f.dispose();
    this.fleets.clear();
    this.vehicles = [];
  }
}

/** The same dithered fade with one uniform per material (for the single animated copies of the aeroplanes). */
function fadeUniformMaterial(src) {
  const m = src.clone();
  const fade = { value: 0 };
  m.userData.fade = fade;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', 'uniform float uFade;\n#include <common>')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n'
        + 'if (uFade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > uFade) discard;');
  };
  m.customProgramCacheKey = () => 'air-fade';
  return m;
}

/** Aircraft: spawn weights, cruising speed (m/s). */
const PLANES = { 'plane-small': { w: 2, speed: 32 }, 'plane-medium': { w: 1.5, speed: 55 }, 'plane-large': { w: 1, speed: 70 } };
/** Cruising level: the lowest point of the model this high (m); below the default camera (~74 m), above the wind
 *  turbines (40 m). Over a settlement taller than this the aeroplane climbs to its height + CLEARANCE. */
const FLIGHT_Y = 45, CLEARANCE = 20;
/** Climb / descent rate (m/s); how far ahead (s of flight) the route is checked for tall settlements. */
const CLIMB = 10, LOOK_AHEAD_S = 12;
const MAX_PLANES = 3;

/**
 * Air traffic (decorations, never saved): a few aeroplanes crossing the view in a straight line at FLIGHT_Y above
 * the ground. Each one fades in near the edge of the render distance, flies across a chord of the visible area and
 * fades out beyond it. Over the skyscraper cities it climbs in time and comes down again behind them, nose
 * slightly up or down meanwhile. Owned by World, next to TrafficLayer.
 */
export class AirTrafficLayer {
  /** @param {{ lib: import('../assets/ModelLibrary.js').ModelLibrary, root: THREE.Group,
   *   heightAt?: (x: number, z: number) => number }} ctx heightAt: settlement roof height under a point (m) */
  constructor(ctx) {
    this.ctx = ctx;
    /** Static models: one instanced fleet each. Models with a clip (spinning propellers, spec/animations.md) get their
     *  own copy and mixer per aeroplane instead (at most MAX_PLANES of them). */
    /** @type {Map<string, Fleet>} */
    this.fleets = new Map();
    /** @type {Set<string>} */
    this.slugs = new Set();
    for (const slug of Object.keys(PLANES)) {
      const proto = ctx.lib.get(slug);
      if (!proto) continue;
      this.slugs.add(slug);
      if (!proto.clips.length) this.fleets.set(slug, new Fleet(proto.groups, ctx.root, MAX_PLANES));
    }
    /** @type {{ slug: string, x: number, z: number, hx: number, hz: number, speed: number, fade: number, fadeDir: number,
     *   y: number, vy: number, check: number, want: number, obj?: THREE.Object3D, mixer?: THREE.AnimationMixer, mats?: THREE.Material[] }[]} */
    this.planes = [];
    this.timer = 3;
    this.rand = Math.random;
    this.q = new THREE.Quaternion();
    this.up = new THREE.Vector3(0, 1, 0);
    this.one = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
    this.e = new THREE.Euler();
    /** reused instance matrices, so drawing allocates nothing per frame @type {THREE.Matrix4[]} */
    this.pool = [];
  }

  pickModel() {
    const list = Object.entries(PLANES).filter(([slug]) => this.slugs.has(slug));
    let r = this.rand() * list.reduce((a, [, d]) => a + d.w, 0);
    for (const [slug, d] of list) { r -= d.w; if (r <= 0) return slug; }
    return list[0][0];
  }

  /** A straight crossing: through a random point near the target, entering from just inside the render distance. */
  spawn(target, R) {
    const slug = this.pickModel();
    const a = this.rand() * Math.PI * 2, hx = Math.sin(a), hz = Math.cos(a);
    const off = (this.rand() - 0.5) * R;   // sideways offset of the chord from the target
    const back = Math.sqrt(Math.max(0, R * R - off * off)) * 0.95;
    /** @type {any} */
    const plane = { slug, hx, hz, x: target.x - hz * off - hx * back, z: target.z + hx * off - hz * back,
      speed: PLANES[slug].speed * (0.9 + this.rand() * 0.2), fade: 0, fadeDir: 1, y: 0, vy: 0, check: 0, want: FLIGHT_Y };
    plane.want = this.wantY(plane);
    plane.y = plane.want;
    const proto = this.ctx.lib.get(slug);
    if (proto?.clips.length) {
      const obj = this.ctx.lib.cloneScene(slug);
      plane.mats = [];
      obj.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map((m) => fadeUniformMaterial(m)) : fadeUniformMaterial(o.material);
        plane.mats.push(...[].concat(o.material));
        o.frustumCulled = false;   // the propellers move
      });
      plane.obj = obj;
      plane.mixer = new THREE.AnimationMixer(obj);
      plane.mixer.clipAction(proto.clips[0]).play();
      this.ctx.root.add(obj);
    }
    this.planes.push(plane);
  }

  /** Flight level needed from here to LOOK_AHEAD_S seconds ahead: above every tall settlement on the way. */
  wantY(v) {
    const h = this.ctx.heightAt;
    if (!h) return FLIGHT_Y;
    let top = 0;
    const reach = v.speed * LOOK_AHEAD_S;
    for (let d = 0; d <= reach; d += 20) top = Math.max(top, h(v.x + v.hx * d, v.z + v.hz * d));
    return Math.max(FLIGHT_Y, top + CLEARANCE);
  }

  /** Removes an animated aeroplane's copy (its geometry is shared with the library, only the materials are its own). */
  drop(v) {
    if (!v.obj) return;
    v.obj.removeFromParent();
    v.mixer?.stopAllAction();
    for (const m of v.mats ?? []) m.dispose();
    v.obj = undefined;
  }

  /**
   * @param {number} dt seconds
   * @param {{ running: boolean, target: THREE.Vector3, renderDistance: number }} opts
   */
  update(dt, { running, target, renderDistance }) {
    if (!this.slugs.size) return;
    const R = renderDistance;
    if (running) {
      dt = Math.min(dt, 0.1);
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 6 + this.rand() * 14;
        if (this.planes.length < MAX_PLANES) this.spawn(target, R);
      }
      for (const v of this.planes) {
        v.x += v.hx * v.speed * dt;
        v.z += v.hz * v.speed * dt;
        v.check -= dt;
        if (v.check <= 0) { v.check = 0.25; v.want = this.wantY(v); }
        // climb early enough (the look-ahead covers the whole climb), come down gently behind the obstacle
        v.vy = THREE.MathUtils.clamp(v.want - v.y, -CLIMB * 0.6, CLIMB);
        v.y += v.vy * dt;
        // fly away from the target beyond the render distance: fade out
        const d = Math.hypot(v.x - target.x, v.z - target.z);
        const leaving = (v.x - target.x) * v.hx + (v.z - target.z) * v.hz > 0;
        if (d > R * 1.15 && (leaving || v.fade >= 1)) v.fadeDir = -1;
        v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / (FADE_TIME * 2)));
        v.mixer?.update(dt);
      }
      this.planes = this.planes.filter((v) => {
        const gone = v.fadeDir < 0 && v.fade <= 0;
        if (gone) this.drop(v);
        return !gone;
      });
    }
    /** @type {Map<string, { m: THREE.Matrix4, fade: number }[]>} */
    const lists = new Map([...this.fleets.keys()].map((k) => [k, []]));
    let used = 0;
    for (const v of this.planes) {
      // heading, then the nose up/down along the climb (pitch around the aeroplane's own x axis)
      this.q.setFromEuler(this.e.set(Math.atan2(v.vy, v.speed), Math.atan2(-v.hx, -v.hz), 0, 'YXZ'));
      if (v.obj) {
        v.obj.position.set(v.x, v.y, v.z);
        v.obj.quaternion.copy(this.q);
        for (const m of v.mats ?? []) m.userData.fade.value = v.fade;
        continue;
      }
      lists.get(v.slug)?.push({ m: matrixFrom(this.pool, used++).compose(this.p.set(v.x, v.y, v.z), this.q, this.one), fade: v.fade });
    }
    for (const [slug, list] of lists) this.fleets.get(slug)?.write(list);
  }

  dispose() {
    for (const f of this.fleets.values()) f.dispose();
    this.fleets.clear();
    for (const v of this.planes) this.drop(v);
    this.planes = [];
  }
}
