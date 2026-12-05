// Asset wiki (spec/Wiki_page.md): every asset with a slowly turning live 3D model and its numbers.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { BUILDINGS } from '../config/buildings.js';
import { describe } from '../ui/describe.js';
import { services } from '../services.js';
import { S, nameOf } from '../strings.js';
import { settings } from '../state/settingsStore.js';

const ORDER = [...BUILDINGS.filter((b) => b.kind !== 'decoration').sort((a, b) => a.tier - b.tier), ...BUILDINGS.filter((b) => b.kind === 'decoration')];

export class WikiScene extends Phaser.Scene {
  constructor() { super('Wiki'); }

  create() {
    this.ui = new Ui(this);
    this.selected = ORDER[0].slug;
    this.scroll = 0;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.input.keyboard.on('keydown-ESC', () => this.back());
    this.input.on('wheel', (p, _o, _dx, dy) => {
      if (p.x < this.listW + 40) { this.scroll = Phaser.Math.Clamp(this.scroll + Math.sign(dy) * 3, 0, Math.max(0, ORDER.length - this.visibleRows)); this.needsBuild = true; }
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.offLang(); this.scale.off('resize', this.onResize); services.cards.hide(); });
  }

  back() { this.scene.start('MainMenu'); }

  update(_t, dt) {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
    services.cards.render(dt);
  }

  build() {
    const ui = this.ui;
    ui.clear();
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const pad = 28;
    ui.text(pad, pad, S.wikiPage.title, { size: 28, bold: true, color: T.c.accent });
    ui.button(W - pad - 120, pad - 4, 120, 40, `< ${S.back}`, () => this.back(), { style: 'outline' });

    // List
    const top = pad + 64, rowH = 34;
    this.listW = Math.min(300, Math.round(W * 0.28));
    this.visibleRows = Math.max(1, Math.floor((H - top - pad) / rowH));
    ui.rect(pad, top, this.listW, this.visibleRows * rowH, T.panel, 0.92, { radius: 8 });
    ORDER.slice(this.scroll, this.scroll + this.visibleRows).forEach((b, k) => {
      const y = top + k * rowH;
      const sel = b.slug === this.selected;
      if (sel) ui.rect(pad + 4, y + 2, this.listW - 8, rowH - 4, T.panel3, 1, { radius: 6 });
      ui.image(pad + 22, y + rowH / 2, `icon-${b.slug}`, 22);
      ui.text(pad + 42, y + rowH / 2, nameOf(b.slug), { size: 15, bold: sel, color: sel ? T.c.accent : T.c.text, origin: [0, 0.5] });
      ui.text(pad + this.listW - 12, y + rowH / 2, b.kind === 'decoration' ? S.wikiPage.deco : S.wikiPage.tier(b.tier), { size: 12, color: T.c.dim, origin: [1, 0.5] });
      ui.zone(pad, y, this.listW, rowH).on('pointerup', () => { this.selected = b.slug; this.needsBuild = true; });
    });
    if (ORDER.length > this.visibleRows) ui.text(pad, top + this.visibleRows * rowH + 4, S.wikiPage.more, { size: 12, color: T.c.dim });

    // Detail: live model + numbers from the config tables
    const dx = pad * 2 + this.listW, dw = W - dx - pad;
    ui.rect(dx, top, dw, H - top - pad, T.panel, 0.92, { radius: 8 });
    const info = describe(this.selected);
    const size = Math.min(Math.round(dw * 0.5), H - top - pad - 40, 460);
    ui.rect(dx + 20, top + 20, size, size, T.panel2, 1, { radius: 8 });
    services.cards.setCards([{ slug: this.selected, x: dx + 20, y: top + 20, w: size, h: size }]);
    const tx = dx + 40 + size;
    const textW = dx + dw - tx - 20;
    let ty = top + 24;
    const stacked = textW < 240;
    const lx = stacked ? dx + 20 : tx;
    if (stacked) ty = top + size + 36;
    ui.text(lx, ty, info.title.toUpperCase(), { size: 24, bold: true, color: T.c.accent });
    ty += 44;
    for (const [k, v] of info.lines) {
      if (k) ui.text(lx, ty, k.toUpperCase(), { size: 12, bold: true, color: T.c.dim });
      const t = ui.text(lx + (k ? 130 : 0), ty - 2, v, { size: 16, wrap: (stacked ? dw - 40 : textW) - 130 });
      ty += Math.max(30, t.height + 10);
    }
  }
}
