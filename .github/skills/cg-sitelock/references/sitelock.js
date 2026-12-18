// @ts-check
// Sitelock for an HTML5 game: run only on CrazyGames domains (the website, the iOS and Android apps all serve the
// game from a *.crazygames.com host), and locally during development.
// Put it in the CrazyGames build only (cg-build-target): the web build runs on your own domain.

/** @param {string} hostname @returns {boolean} */
export function allowedHost(hostname) {
  if (hostname === 'crazygames.com' || hostname.endsWith('.crazygames.com')) return true;
  return hostname === 'localhost' || hostname === '127.0.0.1';   // local testing with the local SDK
}

/**
 * Call first, before loading the game. Returns false (and shows a notice) on any other site.
 * Check the game's own location, not the embedder: in the iOS app the embedding page's scheme is capacitor://,
 * so a referrer / ancestorOrigins check must compare the host only.
 */
export function sitelock() {
  if (allowedHost(location.hostname)) return true;
  document.body.innerHTML = '<p style="font:20px sans-serif;color:#fff;text-align:center;margin-top:40vh">Available only on CrazyGames</p>';
  return false;
}

// An iframe game (served from your own server and embedded by CrazyGames) protects itself with a response header
// instead. Keep both entries: *.crazygames.com covers the website and the Android app at any subdomain depth,
// capacitor://*.crazygames.com the iOS app. Without the capacitor entry the iOS app shows a white screen, with only a
// CSP violation in the console. frame-ancestors is checked against every ancestor, not only the direct parent.
export const IFRAME_CSP = "frame-ancestors 'self' *.crazygames.com capacitor://*.crazygames.com";

// A backend the game talks to should check the Origin header the same way (CORS and WebSocket upgrades):
//   https://<game>.game-files.crazygames.com is where the HTML5 package runs; add http://localhost:* for testing.
/** @param {string | null} origin */
export function allowedOrigin(origin) {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && u.hostname.endsWith('.game-files.crazygames.com')) return true;
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch { return false; }
}
