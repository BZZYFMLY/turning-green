// The UI scale (plans/responsive-ui-plan.md): the whole Phaser interface is laid out in logical pixels and drawn at
// s CSS pixels per logical pixel. The scenes see the logical size (this.scale.width / height) and need no changes of
// their own for the scale; on a small window (CrazyGames' 900 × 450 frame) everything shrinks together, on a large one
// it grows. Below S_MIN the layouts themselves must fit (the logical size is then at least 1125 × 562).
//
//   s = clamp(min(width / BASE_W, height / BASE_H), S_MIN, S_MAX)      width, height: the window in CSS pixels
//
// Wired in main.js (Phaser's parent size is divided by s), ui/hidpi.js (the canvas is stretched back to CSS size),
// ui/domInput.js (HTML fields over the canvas) and the Three.js canvases (world, cards).

/** The logical size at which s = 1: about the size the interface was designed for. */
export const BASE_W = 1400, BASE_H = 720;
/** Text stays readable down to this (a 14 px label is 11.2 CSS px); smaller windows need compact layouts instead. */
export const S_MIN = 0.8;
/** Full HD: the interface grows, but not so much that it crowds the world. */
export const S_MAX = 1.2;

let current = 1;

/** The scale for a window of the given CSS size. @param {number} w @param {number} h */
export function scaleFor(w, h) {
  if (!(w > 0 && h > 0)) return 1;
  const s = Math.min(w / BASE_W, h / BASE_H);
  return Math.round(Math.min(S_MAX, Math.max(S_MIN, s)) * 1000) / 1000;
}

/** CSS pixels per logical UI pixel, as last set by the scale manager (main.js). */
export const uiScale = () => current;

/** @param {number} s */
export function setUiScale(s) { current = s; }
