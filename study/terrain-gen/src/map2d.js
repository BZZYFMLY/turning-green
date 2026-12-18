// The 2D map of the study (plans/done/map-generation-plan.md 3.2): a top view of several km with landscape colours,
// hill shading, contour lines every 100 m, the mountain chains, the homes with their guarantee zones and the 3D
// view's position. Built of cached tiles, computed a few per frame, so panning and zooming back are instant and the
// page stays responsive. Presentation only.
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { BIOMES } from '../../../game/src/sim/terrain/v2/biome.js';
import { TILE } from '../../../game/src/world/terrain/mapTile.js';
import { pool } from './workerPool.js';

const IN_FLIGHT = 6;       // tile requests waiting in the view workers at most
const MAX_TILES = 600;     // tiles kept (about 130 kB each)
const MAX_LEVEL = 10;      // the zoom ladder: 10 m … 577 m per pixel, steps of 1.5
const mppOf = (level) => 10 * 1.5 ** level;
const tileKey = (level, tx, tz) => `${level},${tx},${tz}`;
import { BIOME_COLOR, HOME_COLORS } from '../../../game/src/world/terrain/colors.js';

export class MapView {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {(p: { x: number, z: number }) => void} onPick
   * @param {(stats: object) => void} onStats
   */
  constructor(canvas, onPick, onStats) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onStats = onStats;
    this.cx = 5000; this.cz = 5000;
    this.level = 5;
    this.mpp = mppOf(this.level);   // metres per pixel
    /** @type {Map<string, { canvas: HTMLCanvasElement, heights: Float32Array, kind: Uint8Array, biomeIx: Uint8Array }>} */
    this.tiles = new Map();
    this.queue = [];
    this.running = false;
    /** the request ids waiting in the view workers, and the tiles asked for */
    this.inflight = new Set();
    this.asked = new Set();
    this.measured = '';
    this.view = { x: 0, z: 0, dir: { x: 0, z: 1 } };
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.cx, cz: this.cz, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = this.mpp * (this.canvas.width / canvas.clientWidth);
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) { this.cx = drag.cx - dx * k; this.cz = drag.cz - dy * k; this.fit(); this.redraw(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved) { this.redraw(); return; }
      const r = canvas.getBoundingClientRect(), k = this.canvas.width / r.width;
      const px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k;
      onPick({ x: this.cx + (px - this.canvas.width / 2) * this.mpp, z: this.cz + (py - this.canvas.height / 2) * this.mpp });
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.5 : 1 / 1.5); }, { passive: false });
  }

  /** @param {import('../../../game/src/sim/terrain/v2/terrain.js').Terrain} t */
  setTerrain(t) { this.t = t; this.tiles.clear(); this.queue = []; this.inflight.clear(); this.asked.clear(); this.measured = ''; this.fit(); this.redraw(); }

  /** Zoom by a step of the ladder (f > 1: out, f < 1: in), around the middle. */
  zoom(f) {
    this.level = Math.max(0, this.level + (f > 1 ? 1 : -1));
    this.fit();
    this.redraw();
  }

  /**
   * The generated map (the playing area and its 1 km rim, mapTile.js) always fills the window: no zooming out past
   * it, and the middle stays so far inside that no empty edge shows.
   */
  fit() {
    const W = this.canvas.width, H = this.canvas.height;
    if (this.t) {
      const A = this.t.rules.area, rim = 1000;
      const x0 = A.x0 - rim, z0 = A.z0 - rim, x1 = A.x1 + rim, z1 = A.z1 + rim;
      const most = Math.min((x1 - x0) / W, (z1 - z0) / H);
      while (this.level > 0 && mppOf(this.level) > most) this.level--;
      this.level = Math.min(this.level, MAX_LEVEL);
      this.mpp = mppOf(this.level);
      const hx = (W / 2) * this.mpp, hz = (H / 2) * this.mpp;
      this.cx = Math.min(x1 - hx, Math.max(x0 + hx, this.cx));
      this.cz = Math.min(z1 - hz, Math.max(z0 + hz, this.cz));
    } else {
      this.level = Math.min(this.level, MAX_LEVEL);
      this.mpp = mppOf(this.level);
    }
  }

  /** @param {number} px internal resolution (pixels per side) */
  setResolution(px) { this.canvas.width = this.canvas.height = px; this.fit(); this.redraw(); }

  setView(x, z, dir) { this.view = { x, z, dir }; this.drawOverlay(); }

  // ---- tiles: the map is built of TILE × TILE pixel tiles fixed to the world, one set per zoom level; a computed
  // tile is kept (until the terrain changes), so panning and zooming back show it at once and only new tiles are
  // computed, a few per frame, nearest to the middle first ----

  /** The tiles the view needs (with a ring around for panning), and the missing ones queued. */
  redraw() {
    if (!this.t) return;
    const W = this.canvas.width, H = this.canvas.height, span = TILE * this.mpp;
    const tx0 = Math.floor((this.cx - (W / 2) * this.mpp) / span) - 1, tx1 = Math.floor((this.cx + (W / 2) * this.mpp) / span) + 1;
    const tz0 = Math.floor((this.cz - (H / 2) * this.mpp) / span) - 1, tz1 = Math.floor((this.cz + (H / 2) * this.mpp) / span) + 1;
    const want = [];
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      if (this.tiles.has(tileKey(this.level, tx, tz))) continue;
      const mx = (tx + 0.5) * span - this.cx, mz = (tz + 0.5) * span - this.cz;
      // the visible ones first (the ring after them), nearest to the middle first
      const ring = tx === tx0 || tx === tx1 || tz === tz0 || tz === tz1 ? 1e12 : 0;
      want.push({ level: this.level, tx, tz, d: ring + mx * mx + mz * mz });
    }
    this.queue = want.sort((a, b) => a.d - b.d);
    this.drawOverlay();
    this.work();
  }

  /** Sends the queued tiles to the view workers (a few at a time), nearest to the middle first. */
  work() {
    while (this.queue.length && this.inflight.size < IN_FLIGHT) {
      const q = this.queue.shift();
      const key = tileKey(q.level, q.tx, q.tz);
      if (this.tiles.has(key) || this.asked.has(key)) continue;
      this.asked.add(key);
      const id = pool.run({ tile: true, mpp: mppOf(q.level), tx: q.tx, tz: q.tz }, (r) => this.onTile(key, r));
      this.inflight.add(id);
    }
    this.running = this.inflight.size > 0;
    if (!this.running) this.measureSoon();
  }

  /** A tile from a view worker: its canvas made and kept, the map drawn again. */
  onTile(key, r) {
    if (!this.inflight.delete(r.id) || r.key !== pool.key) return;
    this.asked.delete(key);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = TILE;
    /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).putImageData(new ImageData(r.rgba, TILE, TILE), 0, 0);
    this.tiles.set(key, { canvas, heights: r.heights, kind: r.kind, biomeIx: r.biomeIx });
    if (this.tiles.size > MAX_TILES) {
      // forget the oldest tiles of other zoom levels first (a Map keeps the insertion order)
      for (const [k] of this.tiles) { if (this.tiles.size <= MAX_TILES * 0.8) break; if (!k.startsWith(`${this.level},`)) this.tiles.delete(k); }
    }
    // drawn again at most once per frame
    if (!this.drawSoon) { this.drawSoon = true; requestAnimationFrame(() => { this.drawSoon = false; this.drawOverlay(); }); }
    this.work();
  }

  /** The tiles on the canvas: the computed ones of this zoom level; where one is missing, a neighbouring level's. */
  drawTiles() {
    const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
    ctx.imageSmoothingEnabled = false;
    const span = TILE * this.mpp;
    const tx0 = Math.floor((this.cx - (W / 2) * this.mpp) / span), tx1 = Math.floor((this.cx + (W / 2) * this.mpp) / span);
    const tz0 = Math.floor((this.cz - (H / 2) * this.mpp) / span), tz1 = Math.floor((this.cz + (H / 2) * this.mpp) / span);
    const ox = Math.round(W / 2 - this.cx / this.mpp), oz = Math.round(H / 2 - this.cz / this.mpp);
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      const tile = this.tiles.get(tileKey(this.level, tx, tz));
      if (tile) { ctx.drawImage(tile.canvas, ox + tx * TILE, oz + tz * TILE); continue; }
      // a stand-in, scaled: the coarser levels first (they cover the whole tile), then the finer ones
      for (const dl of [1, 2, 3, -1, -2]) {
        const lv = this.level + dl;
        if (lv < 0 || lv > MAX_LEVEL) continue;
        const m = mppOf(lv), sp = TILE * m;
        const wx0 = tx * span, wz0 = tz * span;
        let any = false;
        for (let ax = Math.floor(wx0 / sp); ax <= Math.floor((wx0 + span - 1e-6) / sp); ax++) {
          for (let az = Math.floor(wz0 / sp); az <= Math.floor((wz0 + span - 1e-6) / sp); az++) {
            const other = this.tiles.get(tileKey(lv, ax, az));
            if (!other) continue;
            any = true;
            // the part of the other tile inside this one, in the other tile's pixels, drawn at this level's scale
            const sx0 = Math.max(wx0, ax * sp), sz0 = Math.max(wz0, az * sp), sx1 = Math.min(wx0 + span, (ax + 1) * sp), sz1 = Math.min(wz0 + span, (az + 1) * sp);
            ctx.drawImage(other.canvas, (sx0 - ax * sp) / m, (sz0 - az * sp) / m, (sx1 - sx0) / m, (sz1 - sz0) / m,
              ox + sx0 / this.mpp, oz + sz0 / this.mpp, (sx1 - sx0) / this.mpp, (sz1 - sz0) / this.mpp);
          }
        }
        if (any) break;
      }
    }
  }

  /** The measurements once the view's tiles are ready (and only when the view changed). */
  measureSoon() {
    const key = `${this.level},${Math.round(this.cx)},${Math.round(this.cz)},${this.canvas.width}`;
    if (key === this.measured) return;
    this.measured = key;
    this.measure();
  }

  drawOverlay() {
    if (!this.t) return;
    const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
    ctx.fillStyle = '#223';
    ctx.fillRect(0, 0, W, H);
    this.drawTiles();
    const px = (x) => (x - this.cx) / this.mpp + W / 2, pz = (z) => (z - this.cz) / this.mpp + H / 2;
    // mountain chains
    const t = this.t, half = (W / 2) * this.mpp;
    ctx.strokeStyle = 'rgba(80,40,20,.55)';
    ctx.lineWidth = 1;
    for (const s of t.segmentsIn(this.cx - half, this.cz - half, this.cx + half, this.cz + half)) {
      ctx.beginPath(); ctx.moveTo(px(s.ax), pz(s.az)); ctx.lineTo(px(s.bx), pz(s.bz)); ctx.stroke();
    }
    // settlements (their footprint) and the roads routed so far
    const sm = t.settlements, ci = Math.floor((this.cx - half) / CELL), cj = Math.floor((this.cz - half) / CELL), n = Math.ceil((2 * half) / CELL);
    ctx.fillStyle = 'rgba(120,60,40,.9)';
    for (const s of sm.settlementsIn(ci, cj, n, n)) {
      ctx.fillRect(px(s.i * CELL), pz(s.j * CELL), Math.max(2, (s.w * CELL) / this.mpp), Math.max(2, (s.d * CELL) / this.mpp));
    }
    ctx.strokeStyle = 'rgba(60,50,45,.85)';
    ctx.lineWidth = this.mpp < 30 ? 2 : 1;
    // (every few cells only, about 2 px apart, and only the roads in view: hundreds of roads of a thousand cells)
    const every = Math.max(1, Math.floor(this.mpp / (CELL * 2)));
    const vx0 = this.cx - half, vz0 = this.cz - half, vx1 = this.cx + half, vz1 = this.cz + half;
    ctx.beginPath();
    for (const l of sm.paths) {
      const bb = /** @type {any} */ (l).bbox ??= l.path.reduce((b, c) => [Math.min(b[0], c.i), Math.min(b[1], c.j), Math.max(b[2], c.i), Math.max(b[3], c.j)], [Infinity, Infinity, -Infinity, -Infinity]);
      if ((bb[2] + 1) * CELL < vx0 || bb[0] * CELL > vx1 || (bb[3] + 1) * CELL < vz0 || bb[1] * CELL > vz1) continue;
      const P = l.path, last = P.length - 1;
      for (let k = 0; k <= last; k = k === last ? last + 1 : Math.min(last, k + every)) {
        const x = px((P[k].i + 0.5) * CELL), z = pz((P[k].j + 0.5) * CELL);
        if (k) ctx.lineTo(x, z); else ctx.moveTo(x, z);
      }
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    // the playing area (rules.area): outside it is darkened, its edge drawn
    if (t.rules.area) {
      const A = t.rules.area, x0 = px(A.x0), z0 = pz(A.z0), x1 = px(A.x1), z1 = pz(A.z1);
      ctx.fillStyle = 'rgba(10,15,25,.55)';
      ctx.beginPath(); ctx.rect(-1e5, -1e5, 2e5, 2e5); ctx.rect(x0, z0, x1 - x0, z1 - z0); ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.setLineDash([6, 4]); ctx.strokeRect(x0, z0, x1 - x0, z1 - z0); ctx.setLineDash([]);
    }
    // homes and their guarantee zones
    t.homes.forEach((h, k) => {
      ctx.strokeStyle = HOME_COLORS[k];
      ctx.fillStyle = HOME_COLORS[k];
      ctx.beginPath(); ctx.arc(px(h.x), pz(h.z), Math.max(2, t.cfg.homeZone / this.mpp), 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(px(h.x), pz(h.z), 2.5, 0, Math.PI * 2); ctx.fill();
    });
    for (const b of t.bumps) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(px(b.x), pz(b.z), b.r / this.mpp, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    // the 3D view
    const v = this.view;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px(v.x), pz(v.z), 5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px(v.x), pz(v.z)); ctx.lineTo(px(v.x) + v.dir.x * 16, pz(v.z) + v.dir.z * 16); ctx.stroke();
    ctx.lineWidth = 1;
    // scale bar
    const km = this.mpp * W > 30000 ? 5000 : this.mpp * W > 8000 ? 1000 : 200;
    ctx.fillStyle = '#fff';
    ctx.fillRect(8, H - 12, km / this.mpp, 3);
    ctx.font = '11px system-ui';
    ctx.fillText(km >= 1000 ? `${km / 1000} km` : `${km} m`, 8, H - 16);
  }

  /** Shares over the drawn area (3.2 Mérések), from the tiles' pixel classes. */
  measure() {
    const W = this.canvas.width, H = this.canvas.height, mpp = this.mpp;
    let n = 0, sea = 0, lake = 0, land = 0, mount = 0, max = -Infinity;
    const counts = {};
    const x0 = Math.round(this.cx / mpp - W / 2), z0 = Math.round(this.cz / mpp - H / 2);   // the view in pixels
    for (let py = z0; py < z0 + H; py++) {
      const tz = Math.floor(py / TILE), y = py - tz * TILE;
      for (let px = x0; px < x0 + W; px++) {
        const tx = Math.floor(px / TILE), x = px - tx * TILE;
        const tile = this.tiles.get(tileKey(this.level, tx, tz));
        if (!tile) continue;
        const k = tile.kind[y * TILE + x];
        if (!k) continue;   // outside the playing area: not generated, not measured
        n++;
        if (k === 1) { sea++; continue; }
        if (k === 2) { lake++; continue; }
        land++;
        const h = tile.heights[(y + 1) * (TILE + 2) + x + 1];
        if (Math.floor(h + 0.5) >= 150) mount++;
        if (h > max) max = h;
        const b = BIOMES[tile.biomeIx[y * TILE + x]];
        counts[b] = (counts[b] ?? 0) + 1;
      }
    }
    if (!n) return;
    this.onStats({ areaKm: (W * mpp) / 1000, sea: sea / n, lake: lake / n, land: land / n, mountain: land ? mount / land : 0, maxPeak: max, biomes: counts, landCount: land });
  }
}
