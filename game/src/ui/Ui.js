// Small UI toolkit on top of Phaser game objects. A Ui instance tracks what it created,
// so a screen can be rebuilt on resize (clear() + build again) without leaking objects.
import Phaser from 'phaser';
import { uiResolution } from './hidpi.js';
import { readableSize } from './uiScale.js';

export const T = {
  navy: 0x0b1d33,
  panel: 0x10243d,
  panel2: 0x173352,
  panel3: 0x1f4168,
  line: 0x2d4c72,
  accent: 0x8fd3ff,
  accentDark: 0x0b1d33,
  good: 0x7cf29c,
  bad: 0xff6b6b,
  warn: 0xffc857,
  /**
   * Font size steps (plans/done/responsive-ui-plan.md 3.1, 7.4): every text in the scenes uses one of these, in logical
   * pixels. On a small window readableSize() raises the small ones so that none is under 11 CSS px.
   */
  f: { xs: 11, s: 12, sm: 13, m: 14, ml: 15, l: 16, lg: 18, xl: 20, xxl: 22, h2: 28, h1: 36, display: 40, hero: 44 },
  c: { text: '#e8f1fb', dim: '#8fa9c7', accent: '#8fd3ff', good: '#7cf29c', bad: '#ff6b6b', warn: '#ffc857', dark: '#0b1d33' },
  font: '"Segoe UI", Roboto, Arial, sans-serif',
};

/**
 * Cuts a text object's text to maxW with an ellipsis, for labels that cannot shrink any more (the readable minimum,
 * ui/uiScale.js). @param {Phaser.GameObjects.Text} t @param {number} maxW @param {string} [full] the uncut text
 */
export function clipText(t, maxW, full = t.text) {
  if (t.text !== full) t.setText(full);
  if (t.width <= maxW) return t;
  let n = full.length;
  while (n > 1 && t.width > maxW) t.setText(`${full.slice(0, --n).trimEnd()}…`);
  return t;
}

export const money = (v) => `$${Math.floor(v).toLocaleString('en-US')}`;
export const num = (v, digits = 0) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : v.toFixed(digits));

export class Ui {
  /** @param {Phaser.Scene} scene @param {number} depth */
  constructor(scene, depth = 0) {
    this.scene = scene;
    this.depth = depth;
    this.objects = [];
  }

  track(o) { o.setDepth?.(this.depth); this.objects.push(o); return o; }

  clear() {
    for (const o of this.objects) o.destroy();
    this.objects = [];
  }

  text(x, y, str, { size = T.f.l, color = T.c.text, bold = false, align = 'left', wrap = 0, origin = [0, 0], lineSpacing = 0 } = {}) {
    size = readableSize(size);   // never below 11 CSS px on the page (ui/uiScale.js)
    const t = this.scene.add.text(Math.round(x), Math.round(y), str, {
      fontFamily: T.font, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal', align, lineSpacing,
      wordWrap: wrap ? { width: wrap } : undefined,
      resolution: uiResolution(),   // text texture at the canvas pixel ratio, so it stays sharp
    });
    t.setOrigin(origin[0], origin[1]);
    return this.track(t);
  }

  rect(x, y, w, h, color, alpha = 1, { stroke = 0, strokeColor = T.line, radius = 0 } = {}) {
    const g = this.scene.add.graphics();
    g.fillStyle(color, alpha);
    if (radius) g.fillRoundedRect(x, y, w, h, radius); else g.fillRect(x, y, w, h);
    if (stroke) {
      g.lineStyle(stroke, strokeColor, 1);
      if (radius) g.strokeRoundedRect(x, y, w, h, radius); else g.strokeRect(x, y, w, h);
    }
    return this.track(g);
  }

  graphics() { return this.track(this.scene.add.graphics()); }

  image(x, y, key, size) {
    if (!this.scene.textures.exists(key)) return null;
    const im = this.scene.add.image(x, y, key);
    if (size) im.setDisplaySize(size, size);
    return this.track(im);
  }

  /** Invisible input area. */
  zone(x, y, w, h, { cursor = true } = {}) {
    const z = this.scene.add.zone(x, y, w, h).setOrigin(0);
    z.setInteractive({ useHandCursor: cursor });
    return this.track(z);
  }

  /** Blocks pointer input to the scenes below (dashboard/pause backgrounds); the own scene still gets it. */
  blocker(x, y, w, h) {
    const z = this.scene.add.zone(x, y, w, h).setOrigin(0).setInteractive();
    return this.track(z);
  }

  /**
   * @param {'filled'|'outline'|'plain'|'danger'} style
   * @returns {{ setLabel: (s: string) => void, setEnabled: (b: boolean) => void, zone: Phaser.GameObjects.Zone, label: Phaser.GameObjects.Text }}
   */
  button(x, y, w, h, label, onClick, { style = 'outline', size = T.f.l, enabled = true, selected = false, icon = null, fit = true } = {}) {
    const g = this.graphics();
    const tx = Math.round(x + w / 2 + (icon ? 12 : 0));
    const ty = Math.round(y + h / 2);
    const t = this.text(tx, ty, label, { size, bold: true, origin: [0.5, 0.5] });
    // Never narrower than its content: the label (and icon) must stay inside the button and its hover background.
    const need = t.width + (icon ? size + 14 : 0) + 24;
    if (fit && need > w) { w = Math.ceil(need); t.setX(Math.round(x + w / 2 + (icon ? 12 : 0))); }
    let ic = null;
    if (icon) ic = this.image(Math.round(x + w / 2 - t.width / 2 - 8), ty, icon, size + 6);
    const z = this.zone(x, y, w, h);
    let hover = false, on = enabled, sel = selected;
    const draw = () => {
      g.clear();
      const a = on ? 1 : 0.35;
      if (style === 'filled' || sel) {
        g.fillStyle(hover && on ? 0xb5e3ff : T.accent, a); g.fillRoundedRect(x, y, w, h, 6);
        t.setColor(T.c.dark);
      } else if (style === 'danger') {
        g.fillStyle(hover && on ? 0xff8a8a : T.bad, a); g.fillRoundedRect(x, y, w, h, 6);
        t.setColor(T.c.dark);
      } else if (style === 'outline') {
        g.fillStyle(hover && on ? T.panel3 : T.panel2, 0.9 * a); g.fillRoundedRect(x, y, w, h, 6);
        g.lineStyle(2, T.accent, a); g.strokeRoundedRect(x, y, w, h, 6);
        t.setColor(T.c.text);
      } else {
        if (hover && on) { g.fillStyle(T.panel3, 0.6); g.fillRoundedRect(x, y, w, h, 6); }
        t.setColor(hover && on ? T.c.accent : T.c.text);
      }
      t.setAlpha(on ? 1 : 0.5);
      ic?.setAlpha(on ? 1 : 0.5);
    };
    z.on('pointerover', () => { hover = true; draw(); });
    let pressed = false;
    z.on('pointerout', () => { hover = false; pressed = false; draw(); });
    z.on('pointerdown', (p) => { pressed = p.leftButtonDown(); });
    z.on('pointerup', (p) => { if (on && pressed) onClick(p); pressed = false; });
    draw();
    return {
      zone: z, label: t, width: w,
      setLabel: (s) => { t.setText(s); },
      setEnabled: (b) => { on = b; z.input.cursor = b ? 'pointer' : 'default'; draw(); },
      setSelected: (b) => { sel = b; draw(); },
    };
  }

  /**
   * Square button with a drawn emblem instead of a label.
   * @param {'pause'|'play'|'goto'|'eye'|'eyeOff'} kind goto: arrow (jump there); eye / eyeOff: shown / hidden (crossed out)
   */
  iconButton(x, y, size, kind, onClick, { title = '' } = {}) {
    const g = this.graphics();
    const z = this.zone(x, y, size, size);
    let hover = false, current = kind, pressed = false;
    const draw = () => {
      g.clear();
      g.fillStyle(hover ? T.panel3 : T.panel2, 0.95); g.fillRoundedRect(x, y, size, size, 6);
      g.lineStyle(2, T.accent, 1); g.strokeRoundedRect(x, y, size, size, 6);
      g.fillStyle(hover ? 0xffffff : T.accent, 1);
      const c = size / 2, s = size * 0.22;
      if (current === 'pause') {
        g.fillRect(x + c - s - 1, y + c - s * 1.3, s * 0.8, s * 2.6);
        g.fillRect(x + c + s * 0.2 + 1, y + c - s * 1.3, s * 0.8, s * 2.6);
      } else if (current === 'goto') {
        // Arrow pointing up-right: "take me there".
        const col = hover ? 0xffffff : T.accent;
        g.lineStyle(3, col, 1);
        g.lineBetween(x + c - s * 1.3, y + c + s * 1.3, x + c + s * 0.9, y + c - s * 0.9);
        g.fillStyle(col, 1);
        g.fillTriangle(x + c + s * 1.5, y + c - s * 1.5, x + c + s * 1.5, y + c + s * 0.2, x + c - s * 0.2, y + c - s * 1.5);
      } else if (current === 'eye' || current === 'eyeOff') {
        // The crossed-out eye has the open eye's colour too; the slash gets a dark edge so it stays readable.
        const off = current === 'eyeOff';
        const col = hover ? 0xffffff : T.accent;
        g.lineStyle(2, col, 1);
        g.strokeEllipse(x + c, y + c, s * 3.6, s * 2.2);
        g.fillStyle(col, 1); g.fillCircle(x + c, y + c, s * 0.7);
        if (off) {
          const x1 = x + c - s * 1.6, y1 = y + c + s * 1.6, x2 = x + c + s * 1.6, y2 = y + c - s * 1.6;
          g.lineStyle(6, hover ? T.panel3 : T.panel2, 1); g.lineBetween(x1, y1, x2, y2);
          g.lineStyle(2.5, col, 1); g.lineBetween(x1, y1, x2, y2);
        }
      } else {
        g.fillTriangle(x + c - s * 0.9, y + c - s * 1.3, x + c - s * 0.9, y + c + s * 1.3, x + c + s * 1.4, y + c);
      }
    };
    z.on('pointerover', () => { hover = true; draw(); });
    z.on('pointerout', () => { hover = false; pressed = false; draw(); });
    z.on('pointerdown', (p) => { pressed = p.leftButtonDown(); });
    z.on('pointerup', (p) => { if (pressed) onClick(p); pressed = false; });
    if (title) z.setData('title', title);
    draw();
    return { zone: z, setKind: (k) => { if (k !== current) { current = k; draw(); } } };
  }

  /** Horizontal slider 0..1 that can be clicked or dragged. */
  slider(x, y, w, value, onChange, { color = T.accent, h = 10 } = {}) {
    const g = this.graphics();
    let v = value;
    const draw = () => {
      g.clear();
      g.fillStyle(T.line, 1); g.fillRoundedRect(x, y, w, h, h / 2);
      g.fillStyle(color, 1); g.fillRoundedRect(x, y, Math.max(h, w * v), h, h / 2);
      g.fillStyle(0xffffff, 1); g.fillCircle(x + w * v, y + h / 2, h * 0.9);
    };
    const z = this.zone(x - 8, y - 10, w + 16, h + 20);
    const set = (p) => { v = Phaser.Math.Clamp((p.x - x) / w, 0, 1); draw(); onChange(v); };
    z.on('pointerdown', set);
    z.on('pointermove', (p) => { if (p.isDown) set(p); });
    draw();
    return { set: (nv) => { v = nv; draw(); } };
  }

  /** A row of fixed choices (e.g. OFF / LOW / MEDIUM). */
  choice(x, y, w, options, value, onChange, { h = 30, size = T.f.sm } = {}) {
    const gap = 4;
    const bw = (w - gap * (options.length - 1)) / options.length;
    // Equal widths; the font shrinks (down to 9 px) until the longest label fits, instead of buttons overlapping.
    const probe = this.scene.add.text(0, 0, options.reduce((a, b) => (b.length > a.length ? b : a), ''), { fontFamily: T.font, fontSize: `${size}px`, fontStyle: 'bold' });
    let fs = size;
    const min = readableSize(T.f.xs);
    while (fs > min && probe.width * (fs / size) > bw - 10) fs--;
    probe.destroy();
    const buttons = options.map((opt, i) => this.button(Math.round(x + i * (bw + gap)), y, bw, h, opt, () => {
      buttons.forEach((b, k) => b.setSelected(k === i));
      onChange(opt);
    }, { style: 'outline', size: fs, selected: opt === value, fit: false }));
    return buttons;
  }

  toggle(x, y, value, onChange, { labels = ['OFF', 'ON'] } = {}) {
    return this.choice(x, y, 140, labels, value ? labels[1] : labels[0], (o) => onChange(o === labels[1]));
  }

  /** Dimmed full-screen backdrop + panel; returns the panel rectangle. */
  modal(w, h, { title = '', dim = 0.55 } = {}) {
    const W = this.scene.scale.width, H = this.scene.scale.height;
    this.rect(0, 0, W, H, 0x000000, dim);
    this.blocker(0, 0, W, H);
    const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
    this.rect(x, y, w, h, T.panel, 0.98, { stroke: 2, strokeColor: T.line, radius: 10 });
    if (title) this.text(x + 24, y + 18, title, { size: T.f.xxl, bold: true, color: T.c.accent });
    return { x, y, w, h };
  }
}
