// @ts-check
// Showing the CrazyGames profile picture safely.
// 1. The server takes the picture from the VERIFIED token only (verify-crazygames-token.js) and puts it into the
//    session (e.g. a `picture` claim). The client never chooses its own picture URL.
// 2. Stored profiles may only carry the session's own picture. Firebase Realtime Database rule example:
//      "profiles": { "$uid": { "photo": {
//        ".validate": "newData.isString() && newData.val().length <= 500 && newData.val() === auth.token.picture" } } }
//    (with your own server: compare it to the session's picture before writing).
// 3. The client draws only allowlisted hosts. images.crazygames.com sends Access-Control-Allow-Origin: *, so it can be
//    loaded as a WebGL / canvas texture with crossOrigin = 'anonymous'.

/** The URL if it is a CrazyGames avatar, else null. @param {unknown} url */
export function safePhoto(url) {
  return typeof url === 'string' && url.length <= 500 && /^https:\/\/images\.crazygames\.com\/[-\w./%]+$/.test(url) ? url : null;
}

/**
 * An <img> of the avatar, or a coloured placeholder with the name's initial when there is none.
 * @param {string | null | undefined} url @param {string} name @param {number} size px
 */
export function avatarElement(url, name, size = 32) {
  const safe = safePhoto(url);
  if (safe) {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.src = safe;
    img.width = img.height = size;
    img.style.borderRadius = '50%';
    return img;
  }
  const div = document.createElement('div');
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  Object.assign(div.style, {
    width: `${size}px`, height: `${size}px`, borderRadius: '50%', background: `hsl(${hash % 360} 55% 45%)`,
    color: '#fff', display: 'grid', placeItems: 'center', font: `bold ${Math.round(size / 2)}px sans-serif`,
  });
  div.textContent = (name.trim()[0] ?? '?').toUpperCase();
  return div;
}

// Phaser: load it as a texture at runtime.
//   scene.load.setCORS('anonymous');
//   scene.load.image(`avatar-${uid}`, safePhoto(url));
//   scene.load.once('complete', () => scene.add.image(x, y, `avatar-${uid}`).setDisplaySize(32, 32));
//   scene.load.start();
