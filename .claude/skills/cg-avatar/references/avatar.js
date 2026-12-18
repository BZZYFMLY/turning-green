// @ts-check
// Showing the CrazyGames profile picture safely.
// 1. The server takes the picture from the VERIFIED token only (cg-account-login/references/verify-crazygames-token.js)
//    and keeps it in the session. The client never chooses its own picture URL.
// 2. Stored profiles may only carry the session's own picture: the server (or the database's access rules) refuses a
//    profile write whose photo differs from the session's picture.
// 3. The client draws only allowlisted hosts. images.crazygames.com sends Access-Control-Allow-Origin: *, so it can be
//    loaded as a WebGL / canvas texture with crossOrigin = 'anonymous'.
// In case of Phaser: scene.load.setCORS('anonymous'); scene.load.image(key, url); scene.load.start(), then use the key.

/** The URL if it is a CrazyGames avatar, else null. @param {unknown} url */
export function safePhoto(url) {
  return typeof url === 'string' && url.length <= 500 && /^https:\/\/images\.crazygames\.com\/[-\w./%]+$/.test(url) ? url : null;
}

/** A stable placeholder colour and initial for a name. @param {string} name */
export function placeholder(name) {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return { color: `hsl(${hash % 360} 55% 45%)`, initial: (name.trim()[0] ?? '?').toUpperCase() };
}

/**
 * Loads an avatar as an image usable on a canvas or as a WebGL texture; resolves null (→ placeholder) when the URL
 * is not allowed or the image fails. Cached per URL. @param {string | null | undefined} url
 * @returns {Promise<HTMLImageElement | null>}
 */
const cache = new Map();
export function loadAvatar(url) {
  const safe = safePhoto(url);
  if (!safe) return Promise.resolve(null);
  if (!cache.has(safe)) {
    cache.set(safe, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve(img);
      img.onerror = () => { cache.delete(safe); resolve(null); };   // retry next time
      img.src = safe;
    }));
  }
  return cache.get(safe);
}

/**
 * Draws a round avatar (or the placeholder) on a 2D canvas.
 * @param {CanvasRenderingContext2D} ctx @param {HTMLImageElement | null} img @param {string} name
 * @param {number} x @param {number} y @param {number} size
 */
export function drawAvatar(ctx, img, name, x, y, size) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  if (img) ctx.drawImage(img, x, y, size, size);
  else {
    const p = placeholder(name);
    ctx.fillStyle = p.color;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(size / 2)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.initial, x + size / 2, y + size / 2);
  }
  ctx.restore();
}
