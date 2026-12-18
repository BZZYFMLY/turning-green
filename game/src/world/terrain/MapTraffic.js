// @ts-nocheck (moved from the study as it is; plans/done/terrain-integration-plan.md 6.)
// Traffic on the map (decorations, as the game's: spec/buildings-and-tech-tree.md "Közúti forgalom", "Teherforgalom",
// "Légi forgalom"), on the generated terrain: the vehicles follow the road levels, the settlement pads and the ground.
// - Cars and buses (game/src/world/TrafficLayer.js): around the camera target on the roads between the settlements,
//   in through the streets of every settlement on the way to its centre, out on another road; right-hand lane,
//   rounded corners, following, giving way to the right. They never take an industrial road.
// - Trucks, tankers and semi-trucks: at the road ports of the industrial buildings (game/src/sim/terrain/v2/industry.js), from building
//   to building over the industrial and the settlement roads; the truck and the semi-truck sometimes to a settlement.
// - Aeroplanes: straight crossings, 45 m above the ground (and over the settlements), as the game's AirTrafficLayer.
// - Ships: the passenger ship and the container ship on the open sea only; the smaller boats on the sea, up and
//   down the rivers wide enough for them, and round the lakes big enough for them (map-water-decor-plan.md M8–M9).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import footprints from '../../config/footprints.js';
import { CELL } from '../../sim/terrain/v2/terrain.js';
import { DX, DZ, dirOf, turn, ROAD_KIND } from '../../sim/terrain/v2/settlements.js';
import { outletsOf } from './MapModels.js';
import { loadGltf } from './models.js';


// ---- the game's numbers (game/src/world/TrafficLayer.js, AirTrafficLayer.js) ----
const CARS = { 'car-sedan': 3, 'car-hatchback': 3, 'car-suv': 2, 'car-pickup': 2, 'car-van': 1.5, 'bus-city': 0.6, 'bus-coach': 0.5 };
const BUS = new Set(['bus-city', 'bus-coach']);
/** the truck models face +z, the cars -z */
const TRUCKS = { truck: { w: 3, half: 3.75, town: true }, 'tanker-truck': { w: 2, half: 5.3, town: false }, 'semi-truck': { w: 1.5, half: 8.8, town: true } };
const TRUCKS_PER_BUILDING = 0.75, MAX_TRUCKS = 24, TOWN_CHANCE = 0.35, WAIT_MIN = 3, WAIT_SPAN = 4, SPEED_TRUCK = 12, SEARCH_LIMIT = 40000;
const LANE = 1.15, ROAD_Y = 0.3;
const SPEED_ROAD = 16, SPEED_BUS = 13, SPEED_TOWN = 8, ACCEL = 3, GAP = 3, LOOK_AHEAD = 16;
const HALF_LENGTH = (slug) => (slug in TRUCKS ? TRUCKS[slug].half : BUS.has(slug) ? 6.3 : slug === 'car-pickup' || slug === 'car-van' ? 2.7 : 2.4);
const PER_METRE = 1 / 11, CAR_CAP = 64;
const PLANES = { 'plane-small': { w: 2, speed: 32 }, 'plane-medium': { w: 1.5, speed: 55 }, 'plane-large': { w: 1, speed: 70 } };
const FLIGHT_Y = 45, CLEARANCE = 20, CLIMB = 10, LOOK_AHEAD_S = 12, MAX_PLANES = 3;
const FADE_TIME = 1.2;
// ---- ships (the study's proposal): speed m/s, length m, the narrowest river they take (half width, m), sea only ----
const SHIPS = {
  'passenger-ship': { w: 1, speed: 6, len: 50, sea: true },
  'cargo-ship': { w: 1.2, speed: 5, len: 60, sea: true },
  'river-boat': { w: 1.2, speed: 4.5, len: 26, river: 12 },
  'boat-small': { w: 2, speed: 5, len: 6, river: 5 },
  sailboat: { w: 1.5, speed: 4, len: 10, river: 7 },
  'sailboat-small': { w: 1.5, speed: 3, len: 4.6, river: 4 },
  'fishing-barge': { w: 1, speed: 3.5, len: 12, river: 7 },
};
const MAX_BIG_SHIPS = 2, MAX_BOATS = 7, SEA_Y = 0.35;
/** A lake takes a boat when its radius is at least this many boat lengths; a boat keeps this far inside the shore (lakeS). */
const LAKE_LENGTHS = 7, LAKE_INSIDE = 0.82;
/** metres: how far the road traffic lives around the target; the ships and aeroplanes a bit farther */
const RENDER = 900;

const key = (i, j) => `${i},${j}`;
const pick = (rand, entries) => { if (!entries.length) return null; let r = rand() * entries.reduce((a, [, w]) => a + w, 0); for (const [k, w] of entries) { r -= w; if (r <= 0) return k; } return entries[0][0]; };

/** Driving line of a centreline (game/src/world/TrafficLayer.js drivingLine): offset to the right, corners rounded. */
export function drivingLine(raw, lane = LANE) {
  const pts = [];
  for (const p of raw) { const last = pts[pts.length - 1]; if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.05) continue; pts.push(p); }
  const P = pts.filter((p, k) => {
    if (k === 0 || k === pts.length - 1) return true;
    const a = pts[k - 1], b = pts[k + 1];
    return Math.abs((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) > 1e-3 || (p.x - a.x) * (b.x - p.x) + (p.z - a.z) * (b.z - p.z) < 0;
  });
  const dir = (a, b) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.x - a.x) / l, z: (b.z - a.z) / l, l }; };
  const right = (d) => ({ x: -d.z, z: d.x });
  const out = [];
  for (let k = 0; k < P.length; k++) {
    const p = P[k];
    const din = k > 0 ? dir(P[k - 1], p) : null, dout = k < P.length - 1 ? dir(p, P[k + 1]) : null;
    if (!din || !dout) { const r = right(/** @type {any} */ (din ?? dout)); out.push({ x: p.x + r.x * lane, z: p.z + r.z * lane }); continue; }
    const ri = right(din), ro = right(dout), dot = din.x * dout.x + din.z * dout.z;
    if (dot < -0.5) {
      for (let q = 0; q <= 6; q++) { const t = (q / 6) * Math.PI; out.push({ x: p.x + din.x * 1.6 * Math.sin(t) + ri.x * lane * Math.cos(t), z: p.z + din.z * 1.6 * Math.sin(t) + ri.z * lane * Math.cos(t) }); }
      continue;
    }
    const c = { x: p.x + (ri.x + ro.x) * lane, z: p.z + (ri.z + ro.z) * lane };
    const r = Math.min(4.5, din.l / 2, dout.l / 2);
    const a = { x: c.x - din.x * r, z: c.z - din.z * r }, b = { x: c.x + dout.x * r, z: c.z + dout.z * r };
    for (let q = 0; q <= 5; q++) { const t = q / 5, u = 1 - t; out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z }); }
  }
  const n = out.length, x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n);
  for (let k = 0; k < n; k++) { x[k] = out[k].x; z[k] = out[k].z; s[k] = k ? s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1]) : 0; }
  return { x, z, s, len: n ? s[n - 1] : 0 };
}

/** The same dithered fade with one uniform per material (the single animated copies of the aeroplanes). */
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

/** Dithered fade per instance (game/src/world/fleet.js). */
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

/**
 * The meshes of a model merged where they can be: the opaque, untextured ones of the same surface (emission, roughness,
 * metalness, side) into one geometry, each mesh's colour in its vertex colours. A truck of a hundred parts then draws
 * in a few calls instead of a hundred (plans/done/terrain-integration-plan.md 10. step 6). The others stay as they are.
 * @param {THREE.Object3D} scene @returns {{ geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[] }[]}
 */
function mergedParts(scene) {
  scene.updateMatrixWorld(true);
  const groups = new Map(), parts = [];
  scene.traverse((o) => {
    const mesh = /** @type {THREE.Mesh} */ (o);
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const m = /** @type {any} */ (mesh.material);
    if (Array.isArray(m) || m.map || m.transparent || !m.isMeshStandardMaterial || !g.attributes.normal) { parts.push({ geometry: g, material: m }); return; }
    const key = `${m.emissive.getHex()}|${Math.round(m.roughness * 4)}|${Math.round(m.metalness * 4)}|${m.side}`;
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { material: m, list: [] }));
    const flat = g.index ? g.toNonIndexed() : g;
    const n = flat.attributes.position.count, col = new Float32Array(n * 3), vc = m.vertexColors ? flat.attributes.color : null;
    for (let k = 0; k < n; k++) {
      col[k * 3] = m.color.r * (vc ? vc.getX(k) : 1);
      col[k * 3 + 1] = m.color.g * (vc ? vc.getY(k) : 1);
      col[k * 3 + 2] = m.color.b * (vc ? vc.getZ(k) : 1);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', flat.attributes.position);
    out.setAttribute('normal', flat.attributes.normal);
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    e.list.push(out);
  });
  for (const e of groups.values()) {
    const geometry = e.list.length === 1 ? e.list[0] : mergeGeometries(e.list);
    if (!geometry) continue;
    const material = e.material.clone();
    material.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    parts.push({ geometry, material });
  }
  return parts;
}

/** One instanced mesh per (merged) part of a model, with a per-instance fade (game/src/world/fleet.js). */
class Fleet {
  constructor(scene, parent, cap) {
    this.cap = cap;
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    this.fade.setUsage(THREE.DynamicDrawUsage);
    this.meshes = [];
    for (const { geometry: g, material } of mergedParts(scene)) {
      g.setAttribute('aFade', this.fade);
      const mat = Array.isArray(material) ? material.map(fadeMaterial) : fadeMaterial(material);
      const mesh = new THREE.InstancedMesh(g, mat, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      parent.add(mesh);
      this.meshes.push(mesh);
    }
    this.used = 0;
  }
  begin() { this.used = 0; }
  push(m, fade) {
    if (this.used >= this.cap) return;
    for (const mesh of this.meshes) mesh.setMatrixAt(this.used, m);
    this.fade.setX(this.used++, fade);
  }
  end() {
    // an empty fleet is not drawn at all (three.js would still set up every one of its meshes: most of the traffic's
    // draw calls and a third of a slow machine's frame, plans/done/terrain-integration-plan.md 10. step 6)
    for (const mesh of this.meshes) { mesh.count = this.used; mesh.visible = this.used > 0; if (this.used) mesh.instanceMatrix.needsUpdate = true; }
    if (this.used) this.fade.needsUpdate = true;
  }
}

export class TrafficLayer {
  /** @param {THREE.Object3D} parent */
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    parent.add(this.group);
    this.disposed = false;
    /** the game's industry (setIndustry): its road cells, its buildings' ports and the corner levels of its roads */
    this.sites = null;
    this.indCorners = null;
    /** @type {any} the world's SmokeSystem (the exhausts and funnels), set by the owner */
    this.smoke = null;
    /** @type {Map<string, Fleet>} */
    this.fleets = new Map();
    const caps = { ...Object.fromEntries(Object.keys(CARS).map((s) => [s, CAR_CAP])), ...Object.fromEntries(Object.keys(TRUCKS).map((s) => [s, MAX_TRUCKS])),
      ...Object.fromEntries(Object.keys(PLANES).map((s) => [s, MAX_PLANES])), ...Object.fromEntries(Object.keys(SHIPS).map((s) => [s, MAX_BOATS])) };
    /** @type {Map<string, any>} the models with a clip (the aeroplanes' Prop_Spin, spec/animations.md): a copy and
     *  a mixer per vehicle instead of an instanced fleet */
    this.animated = new Map();
    for (const [slug, cap] of Object.entries(caps)) {
      loadGltf(slug).then((g) => {
        if (this.disposed) return;
        if (g.animations?.length) { this.animated.set(slug, g); return; }
        const f = new Fleet(g.scene, this.group, cap); f.outlets = outletsOf(g.scene); this.fleets.set(slug, f);
      }).catch(() => {});
    }
    this.rand = Math.random;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
    this.world = null;
    this.time = 0;
    /** @type {number[]} the road vehicles drawn this frame, 7 numbers each (draw(): their blob shadows, gfx.js) */
    this.spots = [];
  }

  setWorld(world) {
    for (const v of [...(this.vehicles ?? []), ...(this.ships ?? [])]) this.unsmoke(v);
    for (const v of this.planes ?? []) this.drop(v);
    this.world = world;
    this.vehicles = [];
    this.planes = [];
    this.ships = [];
    this.nextId = 1;
    this.spawnTimer = 0; this.truckTimer = 0; this.planeTimer = 3; this.shipTimer = 0;
    /** connection masks of the settlement roads and of the industrial roads (cell key -> mask) */
    this.roads = new Map();
    this.ind = new Map();
    /** settlement id -> its roads; settlement port cell -> { s, port }; the settlement roads (with a bounding box) */
    this.linksOf = new Map();
    this.townPorts = new Map();
    this.links = [];
    this.seen = 0;
    this.corners = new Map();
    this.streetCache = new Map();
  }

  /**
   * The game's industrial roads (sim/industry.js; the study's come in the world's paths instead): the road cells with
   * their connection masks, the industrial buildings' road ports ({ port: { i, j, dir } } each) and the corner levels
   * of a road cell as drawn (SettlementLayer.extraCorners).
   * @param {Map<string, number>} roads @param {{ port: { i: number, j: number, dir: number } }[]} sites
   * @param {(i: number, j: number) => number[] | null} corners
   */
  setIndustry(roads, sites, corners) {
    this.ind = new Map(roads);
    this.sites = sites;
    this.indCorners = corners;
    this.corners.clear();
  }

  /** The industrial buildings with a road port (the game's, or the study's industry). */
  sitesNow() { return this.sites ?? this.world.industry?.sites ?? []; }

  // ---------- the road network ----------
  /** Takes in the roads the world got since the last frame (settlement and industrial). */
  ingest() {
    const sm = this.world.settlements;
    if (this.seen === sm.paths.length) return;
    this.corners.clear();   // (a new road may change the levels where it meets the others)
    for (; this.seen < sm.paths.length; this.seen++) {
      const l = sm.paths[this.seen], map = l.industrial ? this.ind : this.roads, P = l.path;
      const set = (c, d) => { const k = key(c.i, c.j); map.set(k, (map.get(k) ?? 0) | (1 << d)); };
      if (!l.industrial) { set(P[0], (l.pa.dir + 2) % 4); set(P[P.length - 1], (l.pb.dir + 2) % 4); }
      for (let k = 0; k + 1 < P.length; k++) {
        const d = dirOf(P[k + 1].i - P[k].i, P[k + 1].j - P[k].j);
        set(P[k], d); set(P[k + 1], (d + 2) % 4);
      }
      if (l.industrial) continue;
      // (the links from the route workers carry only their path: the settlements and ports at its two ends)
      if (!l.a || !l.b || l.pa.i === undefined) {
        const end = (c) => {
          const s = sm.settlementsIn(c.i - 1, c.j - 1, 3, 3)[0];
          if (!s) return null;
          const port = s.ports.reduce((b, q) => (Math.abs(q.i - c.i) + Math.abs(q.j - c.j) < Math.abs(b.i - c.i) + Math.abs(b.j - c.j) ? q : b));
          return { s, port };
        };
        const ea = end(P[0]), eb = end(P[P.length - 1]);
        if (!ea || !eb) continue;
        l.a = ea.s; l.pa = ea.port; l.b = eb.s; l.pb = eb.port;
      }
      l.box = P.reduce((b, c) => ({ i0: Math.min(b.i0, c.i), j0: Math.min(b.j0, c.j), i1: Math.max(b.i1, c.i), j1: Math.max(b.j1, c.j) }), { i0: Infinity, j0: Infinity, i1: -Infinity, j1: -Infinity });
      this.links.push(l);
      for (const s of [l.a, l.b]) { if (!this.linksOf.has(s.id)) this.linksOf.set(s.id, []); this.linksOf.get(s.id).push(l); }
      this.townPorts.set(key(l.pa.i, l.pa.j), { s: l.a, port: l.pa });
      this.townPorts.set(key(l.pb.i, l.pb.j), { s: l.b, port: l.pb });
    }
  }

  /** A tunnel cell's road level as its four corners (marked as a tunnel), or null. */
  tunnelCorners(i, j) {
    const sm = this.world.settlements;
    if (sm.roadKindAt(i, j) !== ROAD_KIND.tunnel) return null;
    const r = sm.roadsIn(i, j, 1, 1, true)[0];
    if (!r) return null;
    const c = [r.level, r.level, r.level, r.level];
    c.tunnel = true;
    return c;
  }
  /** Whether a point is in a tunnel (its road cell's corners say so; yAt has looked them up). */
  inTunnel(x, z) {
    return !!this.corners.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))?.tunnel;
  }

  /** The road surface (bilinear in the cell's corner levels), a settlement's pad, or the ground under a point. */
  yAt(x, z) {
    const w = this.world, i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = key(i, j);
    if (this.roads.has(k) || this.ind.has(k)) {
      let c = this.corners.get(k);
      if (!c) { c = (this.ind.has(k) && this.indCorners?.(i, j)) || (w.settlements.roadCorners(i, j) ?? this.tunnelCorners(i, j) ?? [w.levelAt(i, j), w.levelAt(i + 1, j), w.levelAt(i, j + 1), w.levelAt(i + 1, j + 1)]); this.corners.set(k, c); }
      const u = x / CELL - i, v = z / CELL - j;
      return (c[0] + (c[1] - c[0]) * u) * (1 - v) + (c[2] + (c[3] - c[2]) * u) * v + ROAD_Y;
    }
    const s = w.settlements.settlementsIn(i, j, 1, 1)[0];
    if (s) return s.pad + ROAD_Y;
    return w.heightAt(x, z) + 0.05;
  }

  // ---------- settlement streets (game/src/sim/settlements.js streets, streetRoute) ----------
  streets(s) {
    let g = this.streetCache.get(s.id);
    if (g) return g;
    const cx = (s.i + s.w / 2) * CELL, cz = (s.j + s.d / 2) * CELL;
    const segs = (footprints.streets[s.slug] ?? []).map(([x0, z0, x1, z1]) => { const a = turn(x0, z0, s.r), b = turn(x1, z1, s.r); return [cx + a.x, cz + a.z, cx + b.x, cz + b.z]; });
    const nodes = [];
    const nodeAt = (x, z) => { let k = nodes.findIndex((n) => Math.abs(n.x - x) < 0.6 && Math.abs(n.z - z) < 0.6); if (k < 0) { k = nodes.length; nodes.push({ x, z }); } return k; };
    const onSeg = segs.map(() => []);
    segs.forEach((g1, a) => {
      onSeg[a].push(nodeAt(g1[0], g1[1]), nodeAt(g1[2], g1[3]));
      segs.forEach((g2, b) => {
        if (b <= a) return;
        const h1 = Math.abs(g1[1] - g1[3]) < 0.01, h2 = Math.abs(g2[1] - g2[3]) < 0.01;
        if (h1 === h2) return;
        const [h, v] = h1 ? [g1, g2] : [g2, g1], x = v[0], z = h[1];
        if (x >= Math.min(h[0], h[2]) - 0.6 && x <= Math.max(h[0], h[2]) + 0.6 && z >= Math.min(v[1], v[3]) - 0.6 && z <= Math.max(v[1], v[3]) + 0.6) {
          const k = nodeAt(x, z); onSeg[a].push(k); onSeg[b].push(k);
        }
      });
    });
    const adj = nodes.map(() => []);
    segs.forEach((g1, a) => {
      const horiz = Math.abs(g1[1] - g1[3]) < 0.01;
      const list = [...new Set(onSeg[a])].sort((p, q) => (horiz ? nodes[p].x - nodes[q].x : nodes[p].z - nodes[q].z));
      for (let k = 0; k + 1 < list.length; k++) { adj[list[k]].push(list[k + 1]); adj[list[k + 1]].push(list[k]); }
    });
    if (!nodes.length) nodes.push({ x: cx, z: cz }), adj.push([]);
    const nearest = (x, z) => nodes.reduce((best, n, k) => ((n.x - x) ** 2 + (n.z - z) ** 2 < (nodes[best].x - x) ** 2 + (nodes[best].z - z) ** 2 ? k : best), 0);
    g = { nodes, adj, portNode: s.ports.map((p) => nearest(p.x, p.z)), centre: nearest(cx, cz) };
    this.streetCache.set(s.id, g);
    return g;
  }
  streetRoute(g, from, to) {
    const dist = g.nodes.map(() => Infinity), prev = g.nodes.map(() => -1), done = g.nodes.map(() => false);
    dist[from] = 0;
    for (;;) {
      let u = -1;
      for (let k = 0; k < dist.length; k++) if (!done[k] && dist[k] < Infinity && (u < 0 || dist[k] < dist[u])) u = k;
      if (u < 0 || u === to) break;
      done[u] = true;
      for (const v of g.adj[u]) { const nd = dist[u] + Math.hypot(g.nodes[u].x - g.nodes[v].x, g.nodes[u].z - g.nodes[v].z); if (nd < dist[v]) { dist[v] = nd; prev[v] = u; } }
    }
    if (dist[to] === Infinity) return [from, to];
    const out = [];
    for (let k = to; k >= 0; k = prev[k]) out.push(k);
    return out.reverse();
  }
  portIndex(s, port) { return s.ports.findIndex((p) => p.i === port.i && p.j === port.j); }
  route(s, from, port) { const g = this.streets(s); return this.streetRoute(g, from, g.portNode[this.portIndex(s, port)] ?? g.centre).map((k) => g.nodes[k]); }

  // ---------- cars and buses ----------
  roadPoints(link, from) { const cells = link.a.id === from.id ? link.path : [...link.path].reverse(); return cells.map((c) => ({ x: (c.i + 0.5) * CELL, z: (c.j + 0.5) * CELL })); }
  portOf(link, s) { return link.a.id === s.id ? link.pa : link.pb; }
  other(link, s) { return link.a.id === s.id ? link.b : link.a; }
  leg(s, fromNode, link) { const port = this.portOf(link, s); return [...this.route(s, fromNode, port), { x: port.x, z: port.z }, ...this.roadPoints(link, s)]; }
  nextLink(s, came) {
    const links = this.linksOf.get(s.id) ?? [];
    const options = links.length > 1 ? links.filter((l) => l !== came) : links;
    if (!options.length) return null;
    return pick(this.rand, options.map((l) => [l, 1 / Math.max(50, l.path.length)]));
  }
  setPath(v, raw, dest, link) { v.line = drivingLine(raw); v.pos = 0; v.seg = 0; v.dest = dest; v.link = link; v.townAt = this.townStretches(v.line); }
  townStretches(line) {
    const out = [], n = line.x.length;
    let start = -1;
    for (let k = 0; k < n; k++) {
      const i = Math.floor(line.x[k] / CELL), j = Math.floor(line.z[k] / CELL);
      const inTown = this.world.settlements.settlementsIn(i - 3, j - 3, 7, 7).length > 0;
      if (inTown && start < 0) start = line.s[k];
      if (!inTown && start >= 0) { out.push([start, line.s[k]]); start = -1; }
    }
    if (start >= 0) out.push([start, line.len]);
    return out;
  }
  arrive(v) {
    const s = v.dest, next = this.nextLink(s, v.link);
    if (!next) { v.fadeDir = -1; return; }
    const g = this.streets(s), inPort = this.portOf(v.link, s);
    const lastCell = v.link.a.id === s.id ? v.link.path[0] : v.link.path[v.link.path.length - 1];
    const inNode = g.portNode[this.portIndex(s, inPort)] ?? g.centre;
    const raw = [{ x: (lastCell.i + 0.5) * CELL, z: (lastCell.j + 0.5) * CELL }, { x: inPort.x, z: inPort.z },
      ...this.streetRoute(g, inNode, g.centre).map((k) => g.nodes[k]), ...this.leg(s, g.centre, next).slice(1)];
    this.setPath(v, raw, this.other(next, s), next);
  }
  spawnCar(target, R) {
    const ti = target.x / CELL, tj = target.z / CELL, rc = (R * 0.9) / CELL;
    const near = this.links.filter((l) => l.box.i1 >= ti - rc && l.box.i0 <= ti + rc && l.box.j1 >= tj - rc && l.box.j0 <= tj + rc
      && l.path.some((c, k) => k % 8 === 0 && Math.hypot((c.i + 0.5) * CELL - target.x, (c.j + 0.5) * CELL - target.z) < R * 0.9));
    if (!near.length) return;
    const link = near[Math.floor(this.rand() * near.length)];
    const forward = this.rand() < 0.5, from = forward ? link.a : link.b, to = forward ? link.b : link.a;
    const slug = pick(this.rand, Object.entries(CARS).filter(([s]) => this.fleets.has(s)));
    if (!slug) return;
    const v = { id: this.nextId++, slug, speed: 0, fade: 0, fadeDir: 1, x: 0, z: 0, hx: 0, hz: -1, line: null, pos: 0, dest: to, link, townAt: [] };
    if (this.rand() < 0.3 && Math.hypot((from.i + from.w / 2) * CELL - target.x, (from.j + from.d / 2) * CELL - target.z) < R) {
      const g = this.streets(from);
      this.setPath(v, this.leg(from, Math.floor(this.rand() * g.nodes.length), link), to, link);
    } else {
      const pts = this.roadPoints(link, from);
      const ok = pts.map((p, k) => k).filter((k) => Math.hypot(pts[k].x - target.x, pts[k].z - target.z) < R * 0.9);
      if (!ok.length) return;
      this.setPath(v, pts.slice(Math.max(0, ok[Math.floor(this.rand() * ok.length)] - 1)), to, link);
      v.speed = BUS.has(slug) ? SPEED_BUS : SPEED_ROAD;
    }
    if (!v.line || v.line.len < 1) return;
    this.place(v);
    if (this.vehicles.some((o) => Math.hypot(o.x - v.x, o.z - v.z) < 14)) return;
    this.vehicles.push(v);
  }
  place(v) {
    const L = v.line, n = L.x.length;
    let k = v.seg ?? 0;
    if (k >= n - 1 || L.s[k] > v.pos) k = 0;
    while (k < n - 2 && L.s[k + 1] < v.pos) k++;
    v.seg = k;
    const t = Math.min(1, Math.max(0, (v.pos - L.s[k]) / (L.s[k + 1] - L.s[k] || 1)));
    v.x = L.x[k] + (L.x[k + 1] - L.x[k]) * t;
    v.z = L.z[k] + (L.z[k + 1] - L.z[k]) * t;
    const hx = L.x[k + 1] - L.x[k], hz = L.z[k + 1] - L.z[k], hl = Math.hypot(hx, hz);
    if (hl > 1e-4) { v.hx = hx / hl; v.hz = hz / hl; }
  }
  countActive(trucks) { let n = 0; for (const v of this.vehicles) if (v.fadeDir > 0 && !!v.truck === trucks) n++; return n; }
  drive(v, dt, target, R) {
    v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / FADE_TIME));
    if (v.wait > 0) {
      v.wait -= dt; v.speed = 0;
      if (v.wait <= 0) this.nextTrip(v, R);
      if (Math.hypot(v.x - target.x, v.z - target.z) > R + 40) v.fadeDir = -1;
      return;
    }
    const inTown = v.townAt.some(([a, b]) => v.pos >= a - 15 && v.pos <= b + 15);
    let top = inTown ? SPEED_TOWN : v.truck ? SPEED_TRUCK : BUS.has(v.slug) ? SPEED_BUS : SPEED_ROAD;
    v.ghost = Math.max(0, (v.ghost ?? 0) - dt);
    let blocked = false;
    v.blocker = null;
    if (!v.ghost) {
      const myHalf = HALF_LENGTH(v.slug);
      for (const o of this.vehicles) {
        if (o === v || o.fade <= 0) continue;
        const dx = o.x - v.x, dz = o.z - v.z;
        const ahead = dx * v.hx + dz * v.hz + (v.id > o.id ? 0.02 : -0.02);
        if (ahead <= 0) continue;
        const gap = ahead - myHalf - HALF_LENGTH(o.slug);
        if (gap > LOOK_AHEAD) continue;
        const right = -dx * v.hz + dz * v.hx, dot = o.hx * v.hx + o.hz * v.hz;
        if (dot < -0.5) continue;
        if (dot > 0.5) {
          if (Math.abs(right) > 1.8) continue;
          top = Math.min(top, gap < GAP ? 0 : Math.min(top, o.speed + (gap - GAP) * 0.8));
        } else {
          if (Math.abs(right) > HALF_LENGTH(o.slug) + 3.5) continue;
          if (Math.abs(right) < 2.4 || right > 0) top = Math.min(top, gap < GAP + 3 ? 0 : top * 0.5);
        }
        if (top === 0) { blocked = true; v.blocker = o; break; }
      }
    }
    v.stuck = blocked && v.speed < 0.5 ? (v.stuck ?? 0) + dt : 0;
    if (v.stuck > 4) { let o = v.blocker; for (let k = 0; o && k < 12; k++, o = o.blocker) if (o === v) { v.ghost = 2.5; break; } v.stuck = 0; }
    v.speed += Math.max(-ACCEL * 3 * dt, Math.min(ACCEL * dt, top - v.speed));
    v.pos += v.speed * dt;
    if (v.pos >= v.line.len) {
      if (v.fadeDir < 0) { v.fade = 0; return; }
      const over = v.pos - v.line.len;
      if (v.truck) { v.pos = v.line.len; this.place(v); this.truckArrive(v, R); return; }
      this.arrive(v);
      v.pos = Math.min(over, v.line.len);
    }
    this.place(v);
    if (Math.hypot(v.x - target.x, v.z - target.z) > R + 40) v.fadeDir = -1;
  }

  // ---------- trucks ----------
  /** The industrial buildings whose port is on the road network, within reach: { unit (site index), port }. */
  truckSites(target, R) {
    const out = [];
    this.sitesNow().forEach((s, unit) => {
      const k = key(s.port.i, s.port.j);
      if (!this.ind.has(k) && !this.roads.has(k)) return;
      const port = this.portPoint(s);
      if (Math.hypot(port.x - target.x, port.z - target.z) <= R * 0.9) out.push({ unit, port });
    });
    return out;
  }
  /** A building's port: its cell, and the point at the building's front edge where the trucks stop. */
  portPoint(s) { return { i: s.port.i, j: s.port.j, dir: s.port.dir, x: (s.port.i + 0.5) * CELL, z: s.port.j * CELL + 0.5 }; }
  spawnTruck(sites, R) {
    const site = sites[Math.floor(this.rand() * sites.length)];
    const slug = pick(this.rand, Object.entries(TRUCKS).filter(([s]) => this.fleets.has(s)).map(([s, t]) => [s, t.w]));
    if (!slug) return;
    const { port } = site;
    if (this.vehicles.some((o) => Math.hypot(o.x - port.x, o.z - port.z) < 14)) return;
    const v = { id: this.nextId++, slug, truck: true, speed: 0, fade: 0, fadeDir: 1, x: port.x, z: port.z, hx: DX[port.dir], hz: DZ[port.dir],
      line: null, pos: 0, dest: null, link: null, townAt: [], wait: 0, at: { unit: site.unit, port }, tail: null };
    this.nextTrip(v, R);
    if (!v.line || v.fadeDir < 0) return;
    this.place(v);
    this.vehicles.push(v);
  }
  search(startKey, maxDepth) {
    const mask = (k) => (this.roads.get(k) ?? 0) | (this.ind.get(k) ?? 0);
    const prev = new Map([[startKey, null]]), order = [startKey], depth = new Map([[startKey, 0]]);
    for (let h = 0; h < order.length && order.length < SEARCH_LIMIT; h++) {
      const k = order[h], m = mask(k), dk = depth.get(k);
      if (dk >= maxDepth) continue;
      const [i, j] = k.split(',').map(Number);
      for (let d = 0; d < 4; d++) {
        if (!(m & (1 << d))) continue;
        const nk = key(i + DX[d], j + DZ[d]);
        if (prev.has(nk) || !(mask(nk) & (1 << ((d + 2) % 4)))) continue;
        prev.set(nk, k); depth.set(nk, dk + 1); order.push(nk);
      }
    }
    return { prev, order, depth };
  }
  pathTo(prev, k) {
    const out = [];
    for (let c = k; c; c = prev.get(c) ?? null) { const [i, j] = c.split(',').map(Number); out.push({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }); }
    return out.reverse();
  }
  nextTrip(v, R) {
    const at = v.at, sites = this.sitesNow();
    let out;
    if (at.unit !== undefined) out = [{ x: at.port.x, z: at.port.z }];
    else out = [...this.route(at.s, this.streets(at.s).centre, at.port), { x: at.port.x, z: at.port.z }];
    const startKey = key(at.port.i, at.port.j);
    const { prev, order, depth } = this.search(startKey, Math.ceil((2 * R) / CELL));
    const portCell = new Map(sites.map((s, unit) => [key(s.port.i, s.port.j), unit]));
    const plants = [], towns = [];
    for (const k of order) {
      const d = depth.get(k), unit = portCell.get(k);
      if (unit !== undefined && unit !== at.unit) plants.push({ k, d, unit, port: this.portPoint(sites[unit]) });
      const t = this.townPorts.get(k);
      if (t && t.s.id !== at.s?.id) towns.push({ k, d, ...t });
    }
    const choose = (list) => pick(this.rand, list.map((o) => [o, 1 / Math.max(10, o.d)]));
    const toTown = TRUCKS[v.slug].town && towns.length && (this.rand() < TOWN_CHANCE || !plants.length);
    const goal = toTown ? choose(towns) : plants.length ? choose(plants) : null;
    if (!goal) { v.fadeDir = -1; v.wait = 0; return; }
    const cells = this.pathTo(prev, goal.k);
    let arrive;
    if (goal.unit !== undefined) { arrive = [{ x: goal.port.x, z: goal.port.z }]; v.next = { unit: goal.unit, port: goal.port }; }
    else {
      const g = this.streets(goal.s), inNode = g.portNode[this.portIndex(goal.s, goal.port)] ?? g.centre;
      arrive = [{ x: goal.port.x, z: goal.port.z }, ...this.streetRoute(g, inNode, g.centre).map((k) => g.nodes[k])];
      v.next = { s: goal.s, port: goal.port };
    }
    const raw = [...(v.tail ?? []), ...out, ...cells, ...arrive];
    v.line = drivingLine(raw);
    v.townAt = this.townStretches(v.line);
    v.tail = raw.slice(-2);
    v.seg = 0;
    let best = 0, bestD = Infinity;
    for (let k = 0; k < Math.min(v.line.x.length, 24); k++) { const dd = Math.hypot(v.line.x[k] - v.x, v.line.z[k] - v.z); if (dd < bestD) { bestD = dd; best = k; } }
    v.pos = v.tail && bestD < 4 ? v.line.s[best] : 0;
  }
  truckArrive(v, R) {
    v.at = v.next;
    if (v.at?.unit !== undefined) v.wait = WAIT_MIN + this.rand() * WAIT_SPAN;
    else this.nextTrip(v, R);
  }

  // ---------- aeroplanes ----------
  /** Ground (or a settlement's top) under a point. */
  topAt(x, z) {
    const w = this.world, s = w.settlements.settlementsIn(Math.floor(x / CELL), Math.floor(z / CELL), 1, 1)[0];
    const ground = Math.max(0, w.heightAt(x, z));
    return s ? Math.max(ground + FLIGHT_Y, s.pad + (footprints.models[s.slug]?.h ?? 0) + CLEARANCE) : ground + FLIGHT_Y;
  }
  wantY(v) {
    let top = 0;
    for (let d = 0; d <= v.speed * LOOK_AHEAD_S; d += 20) top = Math.max(top, this.topAt(v.x + v.hx * d, v.z + v.hz * d));
    return top;
  }
  spawnPlane(target, R) {
    const slug = pick(this.rand, Object.entries(PLANES).filter(([s]) => this.fleets.has(s) || this.animated.has(s)).map(([s, p]) => [s, p.w]));
    if (!slug) return;
    const a = this.rand() * Math.PI * 2, hx = Math.sin(a), hz = Math.cos(a);
    const off = (this.rand() - 0.5) * R, back = Math.sqrt(Math.max(0, R * R - off * off)) * 0.95;
    const v = { slug, hx, hz, x: target.x - hz * off - hx * back, z: target.z + hx * off - hz * back, speed: PLANES[slug].speed * (0.9 + this.rand() * 0.2), fade: 0, fadeDir: 1, y: 0, vy: 0, check: 0, want: 0 };
    v.want = this.wantY(v); v.y = v.want;
    const g = this.animated.get(slug);
    if (g) {
      // its own copy (the geometry shared, the materials its own for the fade) and mixer: the propellers spin
      const obj = g.scene.clone();
      v.mats = [];
      obj.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = Array.isArray(o.material) ? o.material.map(fadeUniformMaterial) : fadeUniformMaterial(o.material);
        v.mats.push(...[].concat(o.material));
        o.frustumCulled = false;   // the propellers move
      });
      v.obj = obj;
      v.mixer = new THREE.AnimationMixer(obj);
      v.mixer.clipAction(g.animations.find((c) => c.name === 'Prop_Spin') ?? g.animations[0]).play();
      this.group.add(obj);
    }
    this.planes.push(v);
  }
  /** An animated aeroplane's copy goes (its geometry is the loaded model's, only the materials are its own). */
  drop(v) {
    if (!v.obj) return;
    v.obj.removeFromParent();
    v.mixer.stopAllAction();
    v.mixer.uncacheRoot(v.obj);
    for (const m of v.mats) m.dispose();
    v.obj = null;
  }
  flyPlanes(dt, target, R) {
    this.planeTimer -= dt;
    if (this.planeTimer <= 0) { this.planeTimer = 6 + this.rand() * 14; if (this.planes.length < MAX_PLANES) this.spawnPlane(target, R); }
    for (const v of this.planes) {
      v.x += v.hx * v.speed * dt; v.z += v.hz * v.speed * dt;
      v.check -= dt;
      if (v.check <= 0) { v.check = 0.25; v.want = this.wantY(v); }
      v.vy = THREE.MathUtils.clamp(v.want - v.y, -CLIMB * 0.6, CLIMB);
      v.y += v.vy * dt;
      const d = Math.hypot(v.x - target.x, v.z - target.z), leaving = (v.x - target.x) * v.hx + (v.z - target.z) * v.hz > 0;
      if (d > R * 1.15 && (leaving || v.fade >= 1)) v.fadeDir = -1;
      v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / (FADE_TIME * 2)));
      v.mixer?.update(dt);
    }
    this.planes = this.planes.filter((v) => { const gone = v.fadeDir < 0 && v.fade <= 0; if (gone) this.drop(v); return !gone; });
  }

  // ---------- ships ----------
  /** Open sea under a point, at least `depth` m deep. */
  seaAt(x, z, depth) {
    const w = this.world;
    return w.heightAt(x, z) < -depth && !(w.riverSurfaceAt?.(x, z) > 0);
  }
  /** Water a ship may sail on: its own lake (well inside the shore), or the open sea. */
  waterAt(v, x, z, depth) {
    return v.lake ? this.world.lakeS(v.lake, x, z) < LAKE_INSIDE : this.seaAt(x, z, depth);
  }
  /** Room for a ship heading (hx, hz): water ahead over its look-ahead, and to both sides. */
  seaFree(v, hx, hz) {
    const S = SHIPS[v.slug], depth = S.sea ? 5 : 1.2, look = S.len * (S.sea ? 3 : 4), side = S.len * (S.sea ? 0.6 : 0.8);
    for (const d of [S.len * 0.6, look * 0.5, look]) {
      const x = v.x + hx * d, z = v.z + hz * d;
      if (!this.waterAt(v, x, z, depth)) return false;
      if (d === look && (!this.waterAt(v, x - hz * side, z + hx * side, depth) || !this.waterAt(v, x + hz * side, z - hx * side, depth))) return false;
    }
    return true;
  }
  /** A ship on the sea (a free spot in reach), or a boat up or down a river. */
  spawnShip(target, R, big) {
    const list = Object.entries(SHIPS).filter(([s, S]) => this.fleets.has(s) && !!S.sea === big);
    const slug = pick(this.rand, list.map(([s, S]) => [s, S.w]));
    if (!slug) return;
    const S = SHIPS[slug];
    // small boats: a lake or a river two times in three (when one big enough is in reach), else the sea
    if (!S.sea) {
      const r = this.rand();
      if (r < 0.33 && this.spawnLakeBoat(slug, target, R)) return;
      if (r >= 0.33 && r < 0.66 && this.spawnRiverBoat(slug, target, R)) return;
    }
    for (let tries = 0; tries < 30; tries++) {
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * R * 0.9;
      const x = target.x + Math.cos(a) * r, z = target.z + Math.sin(a) * r;
      const h = this.rand() * Math.PI * 2;
      const v = { slug, x, z, hx: Math.sin(h), hz: Math.cos(h), want: h, head: h, speed: S.speed * (0.85 + this.rand() * 0.3), fade: 0, fadeDir: 1, y: SEA_Y, bob: this.rand() * 10 };
      if (!this.seaAt(x, z, S.sea ? 6 : 1.5) || !this.seaFree(v, v.hx, v.hz)) continue;
      if (this.ships.some((o) => Math.hypot(o.x - x, o.z - z) < 150)) continue;
      this.ships.push(v);
      return;
    }
  }
  /** A boat on a lake in reach that is big enough for it, sailing round it (it turns away from the shore). */
  spawnLakeBoat(slug, target, R) {
    const S = SHIPS[slug], w = this.world;
    if (!w.lakesIn || !w.lakeS) return false;
    const lakes = w.lakesIn(target.x - R, target.z - R, target.x + R, target.z + R)
      .filter((l) => l.r >= S.len * LAKE_LENGTHS && Math.hypot(l.x - target.x, l.z - target.z) < R * 0.9 + l.r);
    if (!lakes.length) return false;
    const l = lakes[Math.floor(this.rand() * lakes.length)];
    for (let tries = 0; tries < 20; tries++) {
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * l.r * 0.6;
      const x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r, h = this.rand() * Math.PI * 2;
      const v = { slug, lake: l, x, z, hx: Math.sin(h), hz: Math.cos(h), want: h, head: h, speed: S.speed * (0.6 + this.rand() * 0.3), fade: 0, fadeDir: 1, y: l.surface + SEA_Y, bob: this.rand() * 10 };
      if (w.lakeS(l, x, z) >= LAKE_INSIDE || Math.hypot(x - target.x, z - target.z) > R * 0.9) continue;
      if (this.ships.some((o) => Math.hypot(o.x - x, o.z - z) < S.len * 4)) continue;
      // a heading with room ahead (a small lake: any free one)
      let ok = this.seaFree(v, v.hx, v.hz);
      for (let d = 30; d < 360 && !ok; d += 30) {
        const hd = h + d * Math.PI / 180;
        if (this.seaFree(v, Math.sin(hd), Math.cos(hd))) { v.want = v.head = hd; v.hx = Math.sin(hd); v.hz = Math.cos(hd); ok = true; }
      }
      if (!ok) continue;
      this.ships.push(v);
      return true;
    }
    return false;
  }
  spawnRiverBoat(slug, target, R) {
    const S = SHIPS[slug], w = this.world;
    const rivers = w.riversIn?.(target.x - R, target.z - R, target.x + R, target.z + R) ?? [];
    const options = [];
    for (const r of rivers) {
      const P = r.pts;
      for (let k = 0; k + 4 < P.length; k += 4) if (P[k + 3] >= S.river && Math.hypot(P[k] - target.x, P[k + 1] - target.z) < R * 0.9) options.push({ r, k: k / 4 });
    }
    if (!options.length) return false;
    const o = options[Math.floor(this.rand() * options.length)], P = o.r.pts, n = P.length / 4;
    const down = this.rand() < 0.5, step = down ? 1 : -1;
    // the river's points from here on, while it stays wide enough (at most 3 km), smoothed (Chaikin), on the right
    let raw = [];
    for (let k = o.k, len = 0; k >= 0 && k < n && P[k * 4 + 3] >= S.river && len < 3000; k += step) {
      const p = { x: P[k * 4], z: P[k * 4 + 1], y: P[k * 4 + 2], hw: P[k * 4 + 3] };
      const last = raw[raw.length - 1];
      if (last) len += Math.hypot(p.x - last.x, p.z - last.z);
      raw.push(p);
    }
    if (raw.length < 3) return false;
    for (let it = 0; it < 3; it++) {
      const sm = [raw[0]];
      for (let k = 0; k + 1 < raw.length; k++) {
        const a = raw[k], b = raw[k + 1], mix = (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, hw: a.hw + (b.hw - a.hw) * t });
        sm.push(mix(0.25), mix(0.75));
      }
      sm.push(raw[raw.length - 1]);
      raw = sm;
    }
    const n2 = raw.length, x = new Float32Array(n2), z = new Float32Array(n2), y = new Float32Array(n2), s = new Float32Array(n2);
    for (let k = 0; k < n2; k++) {
      const a = raw[Math.max(0, k - 1)], b = raw[Math.min(n2 - 1, k + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const off = Math.min(raw[k].hw * 0.35, 25);   // keep right (of the way the boat goes)
      x[k] = raw[k].x - ((b.z - a.z) / l) * off; z[k] = raw[k].z + ((b.x - a.x) / l) * off; y[k] = raw[k].y;
      s[k] = k ? s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1]) : 0;
    }
    const v = { slug, river: { x, z, y, s, len: s[n2 - 1] }, pos: 0, seg: 0, x: x[0], z: z[0], y: y[0], hx: 0, hz: 1, speed: S.speed * (0.85 + this.rand() * 0.3), fade: 0, fadeDir: 1, bob: this.rand() * 10 };
    if (this.ships.some((q) => Math.hypot(q.x - v.x, q.z - v.z) < 80)) return true;
    this.ships.push(v);
    return true;
  }
  sail(dt, target, R) {
    this.shipTimer -= dt;
    if (this.shipTimer <= 0) {
      this.shipTimer = 1.5;
      const big = this.ships.filter((v) => SHIPS[v.slug].sea && v.fadeDir > 0).length, small = this.ships.filter((v) => !SHIPS[v.slug].sea && v.fadeDir > 0).length;
      if (big < MAX_BIG_SHIPS && this.rand() < 0.4) this.spawnShip(target, R, true);
      else if (small < MAX_BOATS) this.spawnShip(target, R, false);
    }
    for (const v of this.ships) {
      v.fade = Math.min(1, Math.max(0, v.fade + (v.fadeDir * dt) / (FADE_TIME * 2)));
      v.bob += dt;
      if (v.river) {
        const L = v.river;
        v.pos += v.speed * dt;
        if (v.pos >= L.len) { v.pos = L.len; v.fadeDir = -1; }
        let k = v.seg;
        while (k < L.x.length - 2 && L.s[k + 1] < v.pos) k++;
        v.seg = k;
        const t = Math.min(1, (v.pos - L.s[k]) / (L.s[k + 1] - L.s[k] || 1));
        v.x = L.x[k] + (L.x[k + 1] - L.x[k]) * t; v.z = L.z[k] + (L.z[k + 1] - L.z[k]) * t; v.y = L.y[k] + (L.y[k + 1] - L.y[k]) * t;
        // the heading towards a point a boat length ahead (smooth through the bends)
        let a = k;
        while (a < L.x.length - 1 && L.s[a] < v.pos + SHIPS[v.slug].len) a++;
        const hx = L.x[a] - v.x, hz = L.z[a] - v.z, hl = Math.hypot(hx, hz);
        if (hl > 0.5) { v.hx = hx / hl; v.hz = hz / hl; }
      } else {
        const S = SHIPS[v.slug];
        // the coast ahead: turn to the nearest free heading (big ships slowly)
        v.check = (v.check ?? 0) - dt;
        if (v.check <= 0) {
          v.check = 0.5;
          if (!this.seaFree(v, Math.sin(v.want), Math.cos(v.want))) {
            let found = false;
            for (let d = 15; d <= 180 && !found; d += 15) for (const sg of [1, -1]) {
              const h = v.head + sg * d * Math.PI / 180;
              if (this.seaFree(v, Math.sin(h), Math.cos(h))) { v.want = h; found = true; break; }
            }
            if (!found && !v.lake) v.fadeDir = -1;
            if (!found && v.lake) v.want = v.head + Math.PI;   // boxed in on a lake: about turn
          }
        }
        const rate = (S.sea ? 3 : 12) * Math.PI / 180;
        let dh = v.want - v.head;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        v.head += Math.max(-rate * dt, Math.min(rate * dt, dh));
        v.hx = Math.sin(v.head); v.hz = Math.cos(v.head);
        const slow = Math.abs(dh) > 0.3 ? 0.6 : 1;
        v.x += v.hx * v.speed * slow * dt; v.z += v.hz * v.speed * slow * dt;
        v.y = v.lake ? v.lake.surface + SEA_Y : SEA_Y;
      }
      if (Math.hypot(v.x - target.x, v.z - target.z) > R * 1.1) v.fadeDir = -1;
    }
    this.ships = this.ships.filter((v) => { const gone = v.fadeDir < 0 && v.fade <= 0; if (gone) this.unsmoke(v); return !gone; });
  }

  // ---------- every frame ----------
  /** @param {number} dt seconds @param {THREE.Vector3} target @param {number} [renderDistance] m: the view's (as the game's) */
  update(dt, target, renderDistance = RENDER) {
    if (!this.world) return;
    this.ingest();
    dt = Math.min(dt, 0.5);
    this.time += dt;
    const R = renderDistance, steps = Math.ceil(dt / 0.1 - 1e-9);
    for (let n = 0; n < steps; n++) {
      const h = dt / steps;
      this.spawnTimer -= h;
      if (this.spawnTimer <= 0 && this.countActive(false) < Math.min(CAR_CAP, Math.round(R * PER_METRE))) { this.spawnTimer = 0.35; this.spawnCar(target, R); }
      this.truckTimer -= h;
      if (this.truckTimer <= 0) {
        this.truckTimer = 0.5;
        const sites = this.truckSites(target, R);
        if (sites.length && this.countActive(true) < Math.min(MAX_TRUCKS, Math.round(sites.length * TRUCKS_PER_BUILDING))) this.spawnTruck(sites, R);
      }
      for (const v of this.vehicles) this.drive(v, h, target, R);
      this.vehicles = this.vehicles.filter((v) => { const gone = v.fadeDir < 0 && v.fade <= 0; if (gone) this.unsmoke(v); return !gone; });
    }
    this.flyPlanes(dt, target, R * 1.5);
    this.sail(dt, target, R * 1.6);
    this.draw();
  }

  draw() {
    for (const f of this.fleets.values()) f.begin();
    // the road vehicles' ground spots for their blob shadows (gfx.js): x, y, z, heading, length, width, fade
    const spots = this.spots;
    spots.length = 0;
    for (const v of this.vehicles) {
      if (!v.line) continue;
      // on the slope of the road: the height under the front and the back
      const half = HALF_LENGTH(v.slug) * 0.8;
      const yf = this.yAt(v.x + v.hx * half, v.z + v.hz * half), yb = this.yAt(v.x - v.hx * half, v.z - v.hz * half);
      // in a tunnel: out of sight (and its exhaust with it)
      this.yAt(v.x, v.z);
      if (this.inTunnel(v.x, v.z)) { for (const e of v.ems ?? []) e.alphaMul = 0; continue; }
      const pitch = Math.atan2(yf - yb, 2 * half);
      this.put(v.slug, v.x, (yf + yb) / 2 - ROAD_Y + 0.3, v.z, v.hx, v.hz, v.truck ? -pitch : pitch, v.truck ? Math.PI : 0, v.fade, v);
      if (this.fleets.has(v.slug)) spots.push(v.x, (yf + yb) / 2 - ROAD_Y + 0.3, v.z, Math.atan2(-v.hx, -v.hz), 2 * HALF_LENGTH(v.slug), v.truck || BUS.has(v.slug) ? 2.6 : 2.0, v.fade);
    }
    for (const v of this.planes) {
      if (!v.obj) { this.put(v.slug, v.x, v.y, v.z, v.hx, v.hz, Math.atan2(v.vy, v.speed), 0, v.fade); continue; }
      v.obj.position.set(v.x, v.y, v.z);
      v.obj.quaternion.setFromEuler(this.e.set(Math.atan2(v.vy, v.speed), Math.atan2(-v.hx, -v.hz), 0, 'YXZ'));
      for (const m of v.mats) m.userData.fade.value = v.fade;
    }
    for (const v of this.ships) this.put(v.slug, v.x, v.y + Math.sin(v.bob * 1.3) * 0.06, v.z, v.hx, v.hz, Math.sin(v.bob * 0.9) * 0.01, 0, v.fade, v);
    for (const f of this.fleets.values()) f.end();
  }
  put(slug, x, y, z, hx, hz, pitch, flip, fade, v = null) {
    const f = this.fleets.get(slug);
    if (!f) return;
    this.q.setFromEuler(this.e.set(pitch, Math.atan2(-hx, -hz) + flip, 0, 'YXZ'));
    f.push(this.m.compose(this.p.set(x, y, z), this.q, this.one), fade);
    // the exhausts and funnels (the models' Smoke_* nodes) smoke with the vehicle, fading with it
    if (v && this.smoke && f.outlets?.length) {
      v.mat = (v.mat ?? new THREE.Matrix4()).copy(this.m);
      v.ems ??= f.outlets.map((o) => this.smoke.add({ getPos: (out) => out.copy(o.local).applyMatrix4(v.mat), params: o.params }));
      for (const e of v.ems) e.alphaMul = fade;
    }
  }
  /** A vehicle gone: its outlets stop. */
  unsmoke(v) { for (const e of v.ems ?? []) this.smoke?.remove(e); v.ems = null; }

  /** Counts for the info panel. */
  stats() {
    if (!this.world) return '';
    const cars = this.vehicles.filter((v) => !v.truck).length, trucks = this.vehicles.length - cars;
    const sea = this.ships.filter((v) => !v.river).length;
    return `${cars} autó, ${trucks} teherautó, ${this.planes.length} repülő, ${sea} hajó a tengeren, ${this.ships.length - sea} a folyón`;
  }

  dispose() {
    this.disposed = true;
    for (const v of [...(this.vehicles ?? []), ...(this.ships ?? [])]) this.unsmoke(v);
    for (const v of this.planes ?? []) this.drop(v);
    for (const f of this.fleets.values()) for (const m of f.meshes) {
      m.removeFromParent(); m.dispose(); m.geometry.dispose();
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mt.dispose();
    }
    this.fleets.clear();
    this.group.removeFromParent();
  }
}
