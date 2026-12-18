// @ts-check
// The minimap under the HUD bar on the left (plans/done/terrain-integration-plan.md 12.; spec/dashboard.md#minitérkép):
// the whole playing area at one fixed scale (the project's default, 2026-12-17: no zoom), its landscape, water and
// relief from the 2D map's tiles (world/terrain/mapTile.js, computed by the view's mesh workers), the settlements and
// the roads, every player's start in the player's colour, the own buildings, and the camera's view (a trapezoid) with
// its target. A click or a drag on it moves the camera there. Collapsible (the setting `minimap`, kept). Drawn on the
// Phaser canvas like the rest of the HUD; presentation only.
import * as THREE from 'three';
import { Ui, T } from './Ui.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { playerColor } from './players.js';
import { TILE } from '../world/terrain/mapTile.js';
import { CELL } from '../sim/terrain/v2/terrain.js';

/** Pixels of the map image along the playing area's longer side. */
const IMAGE_PX = 256;
const HEAD = 28;
const DEPTH = 34;
/** the view's outline over the rest of the minimap (the start markers), under the HUD's hints, panels and toasts (35+) */
const VIEW_DEPTH = DEPTH + 0.5;

/** The map images of this page, one per map (a new HUD of the same game keeps it). */
const images = new Map();

/**
 * The map image of a terrain: a canvas, drawn as its tiles arrive.
 * @param {import('../world/terrain/TerrainSurface.js').TerrainSurface} surface
 * @param {import('../sim/terrain/Terrain.js').Terrain} terrain
 */
function mapImage(surface, terrain) {
  const key = `${terrain.seed}|${terrain.size}|${terrain.mapVersion}`;
  let im = images.get(key);
  if (im) return im;
  const a = terrain.area;
  const x0 = a.i0 * CELL, z0 = a.j0 * CELL, wm = (a.i1 - a.i0) * CELL, dm = (a.j1 - a.j0) * CELL;
  const mpp = Math.max(wm, dm) / IMAGE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(wm / mpp);
  canvas.height = Math.ceil(dm / mpp);
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  ctx.fillStyle = '#1c222c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  im = { key, canvas, x0, z0, mpp, ready: false, version: 0 };
  images.set(key, im);
  for (const old of images.keys()) if (old !== key) images.delete(old);   // one map at a time
  const span = TILE * mpp;
  const tiles = [];
  for (let tz = Math.floor(z0 / span); tz * span < z0 + dm; tz++) {
    for (let tx = Math.floor(x0 / span); tx * span < x0 + wm; tx++) tiles.push([tx, tz]);
  }
  let left = tiles.length;
  const entry = im;
  for (const [tx, tz] of tiles) {
    surface.tile(mpp, tx, tz).then((rgba) => {
      if (rgba) ctx.putImageData(new ImageData(/** @type {any} */ (rgba), TILE, TILE), Math.round((tx * span - x0) / mpp), Math.round((tz * span - z0) / mpp));
      if (--left === 0) { drawNetwork(ctx, entry, terrain); entry.ready = true; }
      entry.version++;
    });
  }
  return im;
}

/** The roads and the settlements on the map image (once, after the tiles). */
function drawNetwork(ctx, im, terrain) {
  const px = (i) => ((i * CELL - im.x0) / im.mpp), pz = (j) => ((j * CELL - im.z0) / im.mpp);
  ctx.fillStyle = 'rgba(70, 64, 58, 0.75)';
  for (const e of terrain.links ?? []) {
    if (!e.data) continue;
    for (const c of e.data.path) ctx.fillRect(Math.floor(px(c.i)), Math.floor(pz(c.j)), 1, 1);
  }
  const a = terrain.area;
  ctx.fillStyle = '#e4dccd';
  ctx.strokeStyle = 'rgba(60, 50, 40, 0.9)';
  for (const s of terrain.settlementsIn(a.i0, a.j0, a.i1 - a.i0, a.j1 - a.j0)) {
    const x = px(s.i), z = pz(s.j), w = Math.max(2, s.w * CELL / im.mpp), d = Math.max(2, s.d * CELL / im.mpp);
    ctx.fillRect(x, z, w, d);
    ctx.strokeRect(x - 0.5, z - 0.5, w + 1, d + 1);
  }
}

/**
 * A convex polygon clipped to a rectangle (Sutherland–Hodgman). @param {number[][]} poly [[x, y], …]
 * @returns {number[][]}
 */
function clipToRect(poly, x0, y0, x1, y1) {
  /** @type {[(p: number[]) => boolean, (a: number[], b: number[]) => number[]][]} */
  const edges = [[(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]]];
  let out = poly;
  for (const [inside, cut] of edges) {
    const src = out;
    out = [];
    for (let n = 0; n < src.length; n++) {
      const a = src[n], b = src[(n + 1) % src.length];
      if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); } else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) break;
  }
  return out;
}

export class Minimap {
  /**
   * @param {Phaser.Scene} scene the HUD
   * @param {import('../session/GameSession.js').GameSession} session
   */
  constructor(scene, session) {
    this.scene = scene;
    this.session = session;
    const world = session.world;
    this.im = mapImage(/** @type {any} */ (world.surface), /** @type {any} */ (session.sim.terrain));
    this.texKey = `minimap:${this.im.key}`;
    this.shownVersion = -1;
    this.ui = new Ui(scene, DEPTH);
    /** @type {Phaser.GameObjects.Graphics | null} */
    this.g = null;
    /** @type {Phaser.GameObjects.Graphics | null} the view (own layer, VIEW_DEPTH) */
    this.gv = null;
    this.box = null;
    this.dragging = false;
    this.v = new THREE.Vector3();
  }

  get open() { return settings.get('minimap'); }

  /** The side of the map box (logical px): 160–240, following the window. */
  side() { return Math.round(Math.max(160, Math.min(240, Math.min(this.scene.scale.width, this.scene.scale.height) * 0.3))); }

  /** Lays the box out again (the HUD's build: a new window size or language). @param {number} top */
  layout(top) {
    this.clear();
    const ui = this.ui, scene = this.scene, x = 16, y = top + 8, w = this.side();
    const h = HEAD + (this.open ? w + 8 : 0);
    ui.rect(x, y, w + 16, h, T.navy, 0.85, { radius: 8 });
    ui.blocker(x, y, w + 16, h);   // the game below gets no click here
    ui.text(x + 12, y + 7, S.minimap.title, { size: T.f.s, bold: true, color: T.c.dim });
    ui.button(x + w - 18, y + 2, 28, 22, this.open ? '▾' : '▸', () => { settings.set('minimap', !this.open); this.layout(top); }, { style: 'plain', size: T.f.m, fit: false });
    if (!this.open) return;
    // the map, letterboxed in the square
    const c = this.im.canvas, k = w / Math.max(c.width, c.height);
    const mw = c.width * k, mh = c.height * k, mx = x + 8 + (w - mw) / 2, my = y + HEAD + (w - mh) / 2;
    this.box = { x: mx, y: my, w: mw, h: mh, k };
    if (!scene.textures.exists(this.texKey)) scene.textures.addCanvas(this.texKey, c);
    this.tex = /** @type {Phaser.Textures.CanvasTexture} */ (scene.textures.get(this.texKey));
    this.tex.refresh();
    this.shownVersion = this.im.version;
    ui.track(scene.add.image(mx, my, this.texKey).setOrigin(0).setDisplaySize(mw, mh));
    this.g = ui.graphics();
    this.gv = ui.graphics().setDepth(VIEW_DEPTH);
    const zone = ui.zone(mx, my, mw, mh);
    zone.on('pointerdown', (p) => { this.dragging = true; this.jump(p.x, p.y); });
    zone.on('pointermove', (p) => { if (this.dragging && p.isDown) this.jump(p.x, p.y); });
    zone.on('pointerup', () => { this.dragging = false; });
    zone.on('pointerout', () => { this.dragging = false; });
    this.drawn = '';
  }

  /** The camera to the point of the map under the pointer. */
  jump(sx, sy) {
    const b = this.box, world = this.session.world;
    if (!b) return;
    const x = this.im.x0 + ((sx - b.x) / b.k) * this.im.mpp, z = this.im.z0 + ((sy - b.y) / b.k) * this.im.mpp;
    this.session.toggleDashboard?.(false);
    world.lookAt({ x: x / CELL, z: z / CELL });
  }

  /** Every frame: the tiles that arrived, then the markers and the view when the camera moved. */
  update() {
    if (!this.box || !this.g) return;
    if (this.shownVersion !== this.im.version) { this.tex?.refresh(); this.shownVersion = this.im.version; this.drawn = ''; }
    const world = this.session.world, sim = this.session.sim, cam = world.camera, t = world.rig.target;
    const key = `${cam.position.x.toFixed(1)}|${cam.position.z.toFixed(1)}|${cam.position.y.toFixed(1)}|${t.x.toFixed(1)}|${t.z.toFixed(1)}|${sim.units.length}|${cam.aspect.toFixed(3)}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const b = this.box, im = this.im, g = this.g, gv = /** @type {Phaser.GameObjects.Graphics} */ (this.gv);
    const sx = (wx) => b.x + ((wx - im.x0) / im.mpp) * b.k, sz = (wz) => b.y + ((wz - im.z0) / im.mpp) * b.k;
    g.clear();
    gv.clear();
    // the own buildings
    const me = sim.viewer;
    g.fillStyle(0xffffff, 1);
    for (const u of sim.units) {
      if (u.owner !== me || u.attached) continue;
      g.fillRect(Math.round(sx(u.p.i * CELL)) - 1, Math.round(sz(u.p.j * CELL)) - 1, 2, 2);
    }
    // every player's start in the player's colour
    for (const c of sim.companies) {
      const hx = sx((c.p.home.i + 0.5) * CELL), hz = sz((c.p.home.j + 0.5) * CELL);
      g.fillStyle(0x000000, 0.6).fillCircle(hx, hz, 5);
      g.fillStyle(playerColor(sim, c.id), 1).fillCircle(hx, hz, 3.5);
    }
    // the view: where the screen's corners meet the ground (or the render distance, above the horizon)
    const reach = world.renderDistance * 1.4;
    const corner = (nx, ny) => {
      const v = this.v.set(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
      const dist = v.y < -1e-3 ? Math.min(reach, (t.y - cam.position.y) / v.y) : reach;
      return [sx(cam.position.x + v.x * dist), sz(cam.position.z + v.z * dist)];
    };
    // kept inside the map (a WebGL Phaser has no masks on Graphics): clipped to the box
    const pts = clipToRect([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], b.x, b.y, b.x + b.w, b.y + b.h);
    if (pts.length >= 3) {
      // the fill as points, every edge a line of its own (Phaser 4's stroked paths left out parts of the outline)
      gv.fillStyle(0xffffff, 0.12);
      gv.fillPoints(/** @type {Phaser.Math.Vector2[]} */ (/** @type {unknown} */ (pts.map(([x, y]) => ({ x, y })))), true);
      gv.lineStyle(1.5, 0xffffff, 0.95);
      for (let n = 0; n < pts.length; n++) { const a = pts[n], c = pts[(n + 1) % pts.length]; gv.lineBetween(a[0], a[1], c[0], c[1]); }
    }
    gv.fillStyle(0xffd24a, 1).fillCircle(sx(t.x), sz(t.z), 2.5);
  }

  clear() {
    this.ui.clear();
    this.g = null;
    /** @type {Phaser.GameObjects.Graphics | null} the view (own layer, VIEW_DEPTH) */
    this.gv = null;
    this.box = null;
  }

  destroy() { this.clear(); }
}
