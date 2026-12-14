// The 2D map of the study (plans/map-generation-plan.md 3.2): a top view of several km with landscape colours,
// hill shading, contour lines every 100 m, the mountain chains, the homes with their guarantee zones and the 3D
// view's position. Drawn progressively (a few rows per frame) so the page stays responsive. Presentation only.
import { CELL } from './gen/terrain.js';
import { biomeOf } from './gen/biome.js';
import { BIOME_COLOR, HOME_COLORS } from './colors.js';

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
    this.mpp = 80;          // metres per pixel
    this.view = { x: 0, z: 0, dir: { x: 0, z: 1 } };
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.cx, cz: this.cz, moved: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = this.mpp * (this.canvas.width / canvas.clientWidth);
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) { this.cx = drag.cx - dx * k; this.cz = drag.cz - dy * k; this.drawOverlay(true); }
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

  /** @param {import('./gen/terrain.js').Terrain} t */
  setTerrain(t) { this.t = t; this.redraw(); }

  zoom(f) { this.mpp = Math.min(800, Math.max(10, this.mpp * f)); this.redraw(); }

  /** @param {number} px internal resolution (pixels per side) */
  setResolution(px) { this.canvas.width = this.canvas.height = px; this.redraw(); }

  setView(x, z, dir) { this.view = { x, z, dir }; this.drawOverlay(false); }

  redraw() {
    if (!this.t) return;
    const W = this.canvas.width, H = this.canvas.height;
    this.job = { row: -1, W, H, cx: this.cx, cz: this.cz, mpp: this.mpp, heights: new Float32Array((W + 2) * (H + 2)), token: {} };
    this.image = this.ctx.createImageData(W, H);
    const token = this.job.token;
    const step = () => {
      const job = this.job;
      if (!job || job.token !== token) return;
      const t0 = performance.now();
      while (job.row <= H && performance.now() - t0 < 12) {
        const y = job.row, z = job.cz + (y - H / 2 + 0.5) * job.mpp;
        for (let x = -1; x <= W; x++) job.heights[(y + 1) * (W + 2) + (x + 1)] = this.t.rawAt(job.cx + (x - W / 2 + 0.5) * job.mpp, z);
        job.row++;
      }
      if (job.row <= H) { this.paintRows(Math.max(0, job.row - 40), job.row - 1); requestAnimationFrame(step); }
      else { this.paintRows(0, H - 1); this.measure(); }
    };
    requestAnimationFrame(step);
  }

  /** Colours rows y0..y1 (they need the row below too, so the last row waits). */
  paintRows(y0, y1) {
    const job = this.job, { W, H, heights, mpp } = job, data = this.image.data, t = this.t;
    const at = (x, y) => heights[(y + 1) * (W + 2) + (x + 1)];
    const perCell = CELL / mpp;
    for (let y = y0; y <= Math.min(y1, H - 1); y++) {
      if (y + 1 >= job.row) break;
      for (let x = 0; x < W; x++) {
        const h = at(x, y), level = Math.floor(h + 0.5);
        const gx = at(x + 1, y) - at(x - 1, y), gz = at(x, y + 1) - at(x, y - 1);
        const steep = (Math.sqrt(gx * gx + gz * gz) / 2) * perCell;
        const wx = job.cx + (x - W / 2 + 0.5) * mpp, wz = job.cz + (y - H / 2 + 0.5) * mpp;
        const biome = biomeOf(level, steep, t.moistureAt(wx, wz), t.cfg.snowLine);
        let [r, g, b] = BIOME_COLOR[biome];
        if (level <= 0) { const d = Math.min(1, -h / 120); r = 0x4f - 0x20 * d; g = 0x88 - 0x30 * d; b = 0xb8 - 0x30 * d; }
        else {
          const shade = Math.max(0.55, Math.min(1.3, 1 + ((at(x - 1, y - 1) - at(x + 1, y + 1)) / (mpp * 2)) * 2.2));
          r *= shade; g *= shade; b *= shade;
          const c0 = Math.floor(h / 100);
          if (c0 !== Math.floor(at(x + 1, y) / 100) || c0 !== Math.floor(at(x, y + 1) / 100)) { r *= 0.7; g *= 0.7; b *= 0.7; }
        }
        const p = (y * W + x) * 4;
        data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
      }
    }
    this.drawOverlay(false);
  }

  drawOverlay(moving) {
    if (!this.image || !this.t) return;
    const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height, job = this.job;
    ctx.fillStyle = '#223';
    ctx.fillRect(0, 0, W, H);
    // while dragging, the last image moves with the pointer
    const ox = moving ? (job.cx - this.cx) / this.mpp : 0, oz = moving ? (job.cz - this.cz) / this.mpp : 0;
    ctx.putImageData(this.image, Math.round(ox), Math.round(oz));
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
    for (const l of sm.paths) {
      ctx.beginPath();
      l.path.forEach((c, k) => { const x = px((c.i + 0.5) * CELL), z = pz((c.j + 0.5) * CELL); if (k) ctx.lineTo(x, z); else ctx.moveTo(x, z); });
      ctx.stroke();
    }
    ctx.lineWidth = 1;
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

  /** Shares over the drawn area (3.2 Mérések). */
  measure() {
    const { W, H, heights, mpp } = this.job, t = this.t;
    let n = 0, sea = 0, land = 0, mount = 0, max = -Infinity;
    const counts = {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const h = heights[(y + 1) * (W + 2) + (x + 1)], level = Math.floor(h + 0.5);
      n++;
      if (level <= 0) { sea++; continue; }
      land++;
      if (level >= 150) mount++;
      if (h > max) max = h;
      const gx = heights[(y + 1) * (W + 2) + x + 2] - heights[(y + 1) * (W + 2) + x];
      const gz = heights[(y + 2) * (W + 2) + x + 1] - heights[y * (W + 2) + x + 1];
      const steep = (Math.sqrt(gx * gx + gz * gz) / 2) * (CELL / mpp);
      const wx = this.job.cx + (x - W / 2 + 0.5) * mpp, wz = this.job.cz + (y - H / 2 + 0.5) * mpp;
      const b = biomeOf(level, steep, t.moistureAt(wx, wz), t.cfg.snowLine);
      counts[b] = (counts[b] ?? 0) + 1;
    }
    this.onStats({ areaKm: (W * mpp) / 1000, sea: sea / n, land: land / n, mountain: land ? mount / land : 0, maxPeak: max, biomes: counts, landCount: land });
  }
}
