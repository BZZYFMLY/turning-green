// A player's picture (Google profile picture in the Firebase build, CrazyGames avatar in the CrazyGames package) in a ring of the player's colour (lobby, HUD player list, RANKING, account corner).
// Without a picture, or until it has loaded, the plain colour dot is shown. The picture is cut round on a canvas once
// and kept as a texture of the game (shared by every scene); googleusercontent.com and images.crazygames.com allow it (CORS).
import { safePhoto } from '../net/connection.js';

const SIZE = 96;
/** @type {Map<string, Promise<string | null>>} url → texture key (null: could not load) */
const loading = new Map();

const keyOf = (url) => {
  let h = 0;
  for (let k = 0; k < url.length; k++) h = (Math.imul(h, 31) + url.charCodeAt(k)) | 0;
  return `avatar:${(h >>> 0).toString(36)}`;
};

/** @param {Phaser.Scene} scene @param {string} url @returns {Promise<string | null>} */
function loadAvatar(scene, url) {
  const key = keyOf(url);
  if (scene.textures.exists(key)) return Promise.resolve(key);
  let p = loading.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = SIZE;
          const g = c.getContext('2d');
          g.beginPath();
          g.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
          g.clip();
          g.drawImage(img, 0, 0, SIZE, SIZE);
          if (!scene.textures.exists(key)) scene.textures.addCanvas(key, c);
          resolve(key);
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    loading.set(url, p);
  }
  return p;
}

/**
 * Colour dot of radius r at (cx, cy); with a picture, the picture inside a 2 px ring of the colour.
 * @param {import('./Ui.js').Ui} ui @param {number} color 0xRRGGBB @param {string | null | undefined} url
 */
export function drawAvatar(ui, cx, cy, r, color, url) {
  const dot = ui.graphics();
  dot.fillStyle(color, 1);
  dot.fillCircle(cx, cy, r);
  const photo = safePhoto(url);
  if (!photo) return;
  const scene = ui.scene;
  const place = (key) => {
    if (!key || !dot.active) return;   // the screen was rebuilt meanwhile
    const im = ui.track(scene.add.image(cx, cy, key));
    im.setDisplaySize((r - 2) * 2, (r - 2) * 2);
  };
  const key = keyOf(photo);
  if (scene.textures.exists(key)) place(key);
  else loadAvatar(scene, photo).then(place);
}
