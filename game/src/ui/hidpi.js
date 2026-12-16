// High-DPI rendering for the Phaser UI canvas.
// Phaser 4 has no `resolution` game config: in RESIZE mode the canvas gets one backing pixel per CSS pixel, and on
// a screen with devicePixelRatio > 1 the browser stretches it, so text and lines look blurry.
// Phaser's whole world (game size, layout, cameras, input) is in logical UI pixels (ui/uiScale.js: CSS pixels / s).
// This layer only enlarges the
// canvas backing store to CSS size × DPR. The GL viewport and scissor are scaled by the same factor while the
// screen (default framebuffer) is bound; offscreen framebuffers (filters, render textures) are left untouched.
// Text objects are drawn into their own textures at uiResolution() (see Ui.text), so they stay sharp too.

import { uiScale } from './uiScale.js';

const MAX_RATIO = 3;

/** Backing pixels per CSS pixel: the device pixel ratio, capped to keep fill cost sane. */
const deviceRatio = () => Math.min(MAX_RATIO, Math.max(1, window.devicePixelRatio || 1));

/**
 * Backing pixels per logical UI pixel (ui/uiScale.js): text textures are drawn at this resolution, so they stay sharp
 * whatever the UI scale.
 */
export function uiResolution() {
  return Math.max(1, deviceRatio() * uiScale());
}

/** Installs high-DPI rendering on a booted WebGL Phaser game. Call once, after the renderer exists. */
export function installHiDpi(game) {
  const renderer = game.renderer;
  const gl = renderer?.gl;
  const canvas = game.canvas;
  if (!gl || !canvas) return;

  let rx = 1, ry = 1;          // backing pixels per CSS pixel, horizontally and vertically
  let screenBound = true;      // is the default framebuffer (the canvas) bound?
  const vp = [0, 0, canvas.width, canvas.height];
  const sc = [0, 0, canvas.width, canvas.height];

  const viewport = gl.viewport.bind(gl);
  const scissor = gl.scissor.bind(gl);
  const bindFramebuffer = gl.bindFramebuffer.bind(gl);

  const applyViewport = () => {
    const sx = screenBound ? rx : 1, sy = screenBound ? ry : 1;
    viewport(Math.round(vp[0] * sx), Math.round(vp[1] * sy), Math.round(vp[2] * sx), Math.round(vp[3] * sy));
  };
  const applyScissor = () => {
    const sx = screenBound ? rx : 1, sy = screenBound ? ry : 1;
    scissor(Math.round(sc[0] * sx), Math.round(sc[1] * sy), Math.round(sc[2] * sx), Math.round(sc[3] * sy));
  };

  // Phaser computes viewport and scissor in game (CSS) pixels; scale them when they target the screen.
  gl.viewport = (x, y, w, h) => { vp[0] = x; vp[1] = y; vp[2] = w; vp[3] = h; applyViewport(); };
  gl.scissor = (x, y, w, h) => { sc[0] = x; sc[1] = y; sc[2] = w; sc[3] = h; applyScissor(); };
  // Viewport and scissor are global GL state: switching between the screen and a framebuffer changes their scale.
  gl.bindFramebuffer = (target, fb) => {
    bindFramebuffer(target, fb);
    const screen = fb === null;
    if (screen !== screenBound) { screenBound = screen; applyViewport(); applyScissor(); }
  };
  // Phaser reads the drawing buffer size to place the screen scissor box: report it in game pixels.
  Object.defineProperty(gl, 'drawingBufferWidth', { configurable: true, get: () => renderer.width });
  Object.defineProperty(gl, 'drawingBufferHeight', { configurable: true, get: () => renderer.height });

  const apply = () => {
    // The game size is logical (ui/uiScale.js); on the page the canvas is s times that, at the device pixel ratio.
    const w = game.scale.width, h = game.scale.height, k = uiScale();
    const cw = w * k, ch = h * k;
    const ratio = deviceRatio();
    const pw = Math.max(1, Math.round(cw * ratio)), ph = Math.max(1, Math.round(ch * ratio));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    rx = pw / w; ry = ph / h;
    if (screenBound) { applyViewport(); applyScissor(); }
    // Phaser measured the canvas (canvasBounds, displayScale: pointer -> game coordinates) before this handler ran,
    // while its CSS size was still the previous one. Measure again, or pointers stay scaled by the old size (e.g. after
    // the small-window notice: every click lands far off its button).
    const s = game.scale;
    s.updateBounds();
    if (s.canvasBounds.width > 0 && s.canvasBounds.height > 0) {
      s.displayScale.set(s.baseSize.width / s.canvasBounds.width, s.baseSize.height / s.canvasBounds.height);
    }
  };

  // Phaser's RESIZE mode resets the canvas to CSS size on every refresh, then emits 'resize': enlarge it again.
  game.scale.on('resize', apply);

  // The ratio also changes without a resize (window moved to another monitor): watch it.
  let mq = null;
  const watchRatio = () => {
    mq?.removeEventListener('change', onRatio);
    mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener('change', onRatio);
  };
  function onRatio() { apply(); watchRatio(); }
  watchRatio();

  apply();
}
