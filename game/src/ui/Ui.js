// Small UI toolkit on top of Phaser game objects. A Ui instance tracks what it created,
// so a screen can be rebuilt on resize (clear() + build again) without leaking objects.
import Phaser from 'phaser';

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
  c: { text: '#e8f1fb', dim: '#8fa9c7', accent: '#8fd3ff', good: '#7cf29c', bad: '#ff6b6b', warn: '#ffc857', dark: '#0b1d33' },
  font: '"Segoe UI", Roboto, Arial, sans-serif',
};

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

  text(x, y, str, { size = 16, color = T.c.text, bold = false, align = 'left', wrap = 0, origin = [0, 0] } = {}) {
    const t = this.scene.add.text(x, y, str, {
      fontFamily: T.font, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : 'normal', align,
      wordWrap: wrap ? { width: wrap } : undefined,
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
  button(x, y, w, h, label, onClick, { style = 'outline', size = 16, enabled = true, selected = false, icon = null } = {}) {
    const g = this.graphics();
    const t = this.text(x + w / 2 + (icon ? 12 : 0), y + h / 2, label, { size, bold: true, origin: [0.5, 0.5] });
    let ic = null;
    if (icon) ic = this.image(x + w / 2 - t.width / 2 - 8, y + h / 2, icon, size + 6);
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
      zone: z, label: t,
      setLabel: (s) => { t.setText(s); },
      setEnabled: (b) => { on = b; z.input.cursor = b ? 'pointer' : 'default'; draw(); },
      setSelected: (b) => { sel = b; draw(); },
    };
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
  choice(x, y, w, options, value, onChange, { h = 30, size = 13 } = {}) {
    const gap = 4;
    const bw = (w - gap * (options.length - 1)) / options.length;
    const buttons = options.map((opt, i) => this.button(x + i * (bw + gap), y, bw, h, opt, () => {
      buttons.forEach((b, k) => b.setSelected(k === i));
      onChange(opt);
    }, { style: 'outline', size, selected: opt === value }));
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
    if (title) this.text(x + 24, y + 18, title, { size: 22, bold: true, color: T.c.accent });
    return { x, y, w, h };
  }
}
