// HTML helpers for the Phaser UI: a text field laid over the canvas, and copying to the clipboard.
// Phaser has no text input, so a real <input> gives typing, selection, caret and paste for free. It lives in
// #ui-layer (same CSS-pixel coordinates as the Phaser game) and is restyled to match the Ui toolkit.
import { T } from './Ui.js';
import { uiScale } from './uiScale.js';

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * A single-line text field over the Phaser canvas. Remove it with `field.remove()` before the screen rebuilds.
 * @param {number} x @param {number} y @param {number} w @param {number} h CSS pixels, like the Ui toolkit
 * @param {{ value?: string, size?: number, inputMode?: string, maxLength?: number, onInput?: (v: string) => void, onEnter?: () => void }} [opt]
 */
export function textField(x, y, w, h, { value = '', size = T.f.lg, inputMode = 'text', maxLength = 64, onInput = () => {}, onEnter = () => {} } = {}) {
  const el = document.createElement('input');
  el.type = 'text';
  el.value = value;
  el.maxLength = maxLength;
  el.inputMode = inputMode;
  el.autocomplete = 'off';
  el.spellcheck = false;
  // x, y, w, h and size are logical UI pixels (ui/uiScale.js); the field sits in CSS pixels over the canvas.
  // place() runs again whenever a screen that keeps the field rebuilds (a resize moves its row and its buttons).
  const place = (px, py, pw, ph) => {
    const s = uiScale();
    Object.assign(el.style, {
      left: `${Math.round(px * s)}px`, top: `${Math.round(py * s)}px`, width: `${Math.round(pw * s)}px`, height: `${Math.round(ph * s)}px`,
      padding: `0 ${Math.round(12 * s)}px`, font: `bold ${Math.round(size * s)}px ${T.font}`,
    });
  };
  Object.assign(el.style, {
    position: 'absolute', boxSizing: 'border-box', color: T.c.text, background: hex(T.panel2),
    border: `2px solid ${hex(T.line)}`, borderRadius: '6px', outline: 'none', zIndex: '5',
  });
  place(x, y, w, h);
  el.addEventListener('focus', () => { if (!el.dataset.bad) el.style.borderColor = hex(T.accent); });
  el.addEventListener('blur', () => { if (!el.dataset.bad) el.style.borderColor = hex(T.line); });
  el.addEventListener('input', () => onInput(el.value));
  // Keys typed into the field are not game shortcuts; Enter confirms, Esc leaves the field.
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') onEnter();
    if (e.key === 'Escape') el.blur();
  });
  el.addEventListener('keyup', (e) => e.stopPropagation());
  document.getElementById('ui-layer').appendChild(el);
  return {
    el,
    get value() { return el.value; },
    set value(v) { el.value = v; },
    /** Moves and resizes the field (logical UI pixels, like textField). */
    place,
    /** Red border for an invalid value. */
    setInvalid(bad) {
      if (bad) el.dataset.bad = '1'; else delete el.dataset.bad;
      el.style.borderColor = bad ? hex(T.bad) : hex(document.activeElement === el ? T.accent : T.line);
    },
    remove() { el.remove(); },
  };
}

/** Copies text to the clipboard; resolves to false if the browser refused. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
