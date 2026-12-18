// @ts-check
// In-game banners through the CrazyGames SDK (Full Launch only; in Basic Launch every request fails with
// bannersDisabled). Engine-neutral: a banner is an HTML <div> placed over the game canvas, sized and positioned by
// your UI code. In case of Phaser: add the div with scene.add.dom(...) or position it from the camera/scale manager.

import { crazyGames } from '../../cg-sdk-init/references/crazygames-platform.js';

/** Fixed sizes: leaderboard 728×90, medium 300×250, mobile 320×50, main 468×60, large mobile 320×100. */
export const BANNER_SIZES = { leaderboard: [728, 90], medium: [300, 250], mobile: [320, 50], main: [468, 60], largeMobile: [320, 100] };

/** Banners stop for the session after these errors (no retries, hide the space). */
const FINAL = new Set(['bannersDisabled', 'maxRefreshReached']);
let disabled = false;

/**
 * Creates (or reuses) a container and fills it with a fixed-size banner. Resolves true if a banner was shown.
 * The container must be fully visible inside the game window, or the SDK answers notVisible.
 * @param {string} id @param {keyof typeof BANNER_SIZES} size @param {{ left: number, top: number }} pos CSS px in the page
 */
export async function showBanner(id, size, pos) {
  const sdk = crazyGames();
  if (!sdk?.banner || disabled) return false;
  const [width, height] = BANNER_SIZES[size];
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    document.body.appendChild(el);
  }
  Object.assign(el.style, { position: 'absolute', left: `${pos.left}px`, top: `${pos.top}px`, width: `${width}px`, height: `${height}px`, display: '' });
  try {
    await sdk.banner.requestBanner({ id, width, height });
    return true;
  } catch (/** @type {any} */ e) {
    if (FINAL.has(e?.code)) disabled = true;
    el.style.display = 'none';           // unfilled, cooldown, notVisible…: keep the layout without an empty box
    return false;
  }
}

/**
 * A responsive banner: CrazyGames picks the largest size that fits the container (970×90 … 120×600).
 * @param {string} id an existing, visible container with a non-zero size
 */
export async function showResponsiveBanner(id) {
  const sdk = crazyGames();
  if (!sdk?.banner || disabled) return false;
  try {
    await sdk.banner.requestResponsiveBanner(id);
    return true;
  } catch (/** @type {any} */ e) {
    if (FINAL.has(e?.code)) disabled = true;
    return false;
  }
}

/** Hide and clear a banner when its screen closes (else the old banner flashes on the next request). @param {string} id */
export function hideBanner(id) {
  try { crazyGames()?.banner?.clearBanner(id); } catch { /* gone */ }
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
}

/** Clear every banner (e.g. when gameplay starts). */
export function hideAllBanners() {
  try { crazyGames()?.banner?.clearAllBanners(); } catch { /* gone */ }
}
