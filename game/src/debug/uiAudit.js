// UI audit (dev only, plans/done/responsive-ui-plan.md 3.5): checks every text the active scenes show.
//  - size:     no text under MIN_TEXT_CSS CSS pixels (font size × its scale × the UI scale);
//  - outside:  a text reaching past the canvas;
//  - overlap:  two texts of one scene and one layer (depth) covering each other.
// Texts with a mask (scrolling lists) are checked for size only: their visible part is decided by the mask.
// Texts far outside the view (the tech tree's own space, shown through a second camera) are skipped.
// scripts/uishots.mjs calls it through window.__tg.uiAudit() after every screen.
import { uiScale, MIN_TEXT_CSS } from '../ui/uiScale.js';

const FAR = 5000;          // tree space and other off-screen drawing (techTreePage: 20000)
const EDGE = 1;            // px of tolerance at the canvas edge
const MIN_OVERLAP = 0.2;   // share of the smaller box covered before two texts count as overlapping
// (text boxes carry the line's padding: two lines of one title set tight touch at their boxes, not at their letters)

/** @param {Phaser.Game} game */
export function uiAudit(game) {
  const s = uiScale();
  const W = game.scale.width, H = game.scale.height;
  const issues = [];
  let count = 0;
  for (const scene of game.scene.getScenes(true)) {
    if (!scene.sys.isVisible()) continue;
    const texts = [];
    const walk = (list, parentVisible = true) => {
      for (const o of list) {
        const visible = parentVisible && o.visible !== false && (o.alpha ?? 1) > 0.02;
        if (!visible) continue;
        if (o.type === 'Container' || o.type === 'Layer') walk(o.list ?? o.getChildren?.() ?? [], visible);
        else if (o.type === 'Text' && o.text && o.text.trim()) texts.push(o);
      }
    };
    walk(scene.children.list);
    const key = scene.scene.key;
    const boxes = [];
    for (const t of texts) {
      const b = t.getBounds();
      if (b.x > FAR || b.y > FAR) continue;
      count++;
      const label = `${key}: "${t.text.replace(/\s+/g, ' ').slice(0, 40)}"`;
      const px = parseFloat(String(t.style.fontSize)) * Math.abs(t.scaleY) * s;
      if (px < MIN_TEXT_CSS - 0.05) issues.push({ kind: 'size', text: label, css: Math.round(px * 10) / 10 });
      if (t.mask) continue;
      // A cropped text (a scrolled list clips its rows, ui/tutorialView.js clipY) shows only its crop rectangle.
      if (t.isCropped && t._crop) {
        const res = t.style.resolution || 1;
        b.y += (t._crop.y / res) * Math.abs(t.scaleY);
        b.height = (t._crop.height / res) * Math.abs(t.scaleY);
      }
      if (b.x < -EDGE || b.y < -EDGE || b.right > W + EDGE || b.bottom > H + EDGE) {
        issues.push({ kind: 'outside', text: label, box: [b.x, b.y, b.right, b.bottom].map(Math.round), canvas: [W, H] });
      }
      boxes.push({ t, b, label, depth: t.depth });
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const p = boxes[i], q = boxes[j];
        if (p.depth !== q.depth) continue;
        const w = Math.min(p.b.right, q.b.right) - Math.max(p.b.x, q.b.x);
        const h = Math.min(p.b.bottom, q.b.bottom) - Math.max(p.b.y, q.b.y);
        const smaller = Math.min(p.b.width * p.b.height, q.b.width * q.b.height);
        if (w > 0 && h > 0 && w * h > MIN_OVERLAP * smaller) issues.push({ kind: 'overlap', text: `${p.label} × ${q.label.slice(key.length + 2)}` });
      }
    }
  }
  return { scale: s, size: [W, H], texts: count, issues };
}
