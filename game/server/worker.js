// @ts-check
// The Cloudflare build's server (plans/dual-deploy-plan.md): the game's static files, a guest sign-in, and the
// database connection to the World Durable Object (server/world.js).
//   POST /api/guest  → { uid, token }     a new guest identity (outside CrazyGames)
//   POST /api/test-account → { uid, token }  a test account that is not a guest (local dev server only, the tests)
//   POST /api/guest/renew { token } → { uid, token }  the guest's token again, valid for GUEST_TTL from now
//   POST /api/whoami { token } → { uid, provider, picture? }  checks a token (picture: the CrazyGames avatar)
//   GET  /db  WebSocket                   the database connection; the first message is { t: 'auth', token }
// A token never goes in the address (it would end up in logs, plans/backend-security-fix-plan.md 6.): only an older
// client's GET /api/whoami?token=… and /db?token=… are still served (remove them once no such client is left).
// Everything else is a static file of the game (cloudflare.config.ts assets).
import { verifyToken, newGuest, newTestAccount, renewGuest } from './auth.js';

export { World } from './world.js';

/** Browser origins that may open the database (the CrazyGames game frame, measured in plan 6.3/B; local dev). */
function originAllowed(origin, list, own) {
  if (!origin || origin === own) return true;
  const patterns = String(list ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!patterns.length) return true;
  return patterns.some((p) => new RegExp(`^${p.replace(/[.+?^$()|[\]\\{}]/g, '\\$&').replace(/\*/g, '[A-Za-z0-9.-]+')}$`).test(origin));
}

/** The client's address (Cloudflare sets the header; the local dev server has none). @param {Request} request */
const clientIp = (request) => request.headers.get('CF-Connecting-IP') ?? 'local';

/** The one World object. @param {any} ctx */
const world = (ctx) => ctx.exports.World.get(ctx.exports.World.idFromName('world'));

/** The token in a request's JSON body ({ token }), or null. @param {Request} request */
async function bodyToken(request) {
  const body = await request.text().catch(() => '');
  if (body.length > 8192) return null;
  try { const t = JSON.parse(body)?.token; return typeof t === 'string' ? t : null; } catch { return null; }
}

const json = (v, init = {}) => Response.json(v, { ...init, headers: { 'Cache-Control': 'no-store', ...(init.headers ?? {}) } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    const cors = origin && originAllowed(origin, env.ALLOWED_ORIGINS, url.origin)
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' }
      : {};

    if (url.pathname.startsWith('/api/') || url.pathname === '/db') {
      if (origin && !originAllowed(origin, env.ALLOWED_ORIGINS, url.origin)) return new Response('Origin not allowed', { status: 403 });
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      // New connections and guest identities per address (approximate, see plans/cloudflare-vs-firebase-test-results.md, 7.).
      if (env.CONNECT_LIMITER && (url.pathname === '/db' || url.pathname.startsWith('/api/guest'))) {
        const { success } = await env.CONNECT_LIMITER.limit({ key: clientIp(request) });
        if (!success) return new Response('Too many connections', { status: 429, headers: cors });
      }
    }

    if (url.pathname === '/api/guest' && request.method === 'POST') {
      if (!env.AUTH_SECRET) return json({ error: 'guests are not enabled' }, { status: 503, headers: cors });
      // at most GUESTS_PER_HOUR new identities per address (the World counts them; plans/backend-security-fix-plan.md 7.)
      const allowed = await world(ctx).fetch('https://world/guest-allowed', { headers: { 'X-IP': clientIp(request) } });
      if (allowed.status !== 204) return json({ error: 'too many guests' }, { status: 429, headers: cors });
      return json(await newGuest(env.AUTH_SECRET), { headers: cors });
    }

    if (url.pathname === '/api/test-account' && request.method === 'POST') {
      if (env.TEST_ACCOUNTS !== '1' || !env.AUTH_SECRET) return new Response('Not found', { status: 404 });
      return json(await newTestAccount(env.AUTH_SECRET), { headers: cors });
    }

    if (url.pathname === '/api/guest/renew' && request.method === 'POST') {
      if (!env.AUTH_SECRET) return json({ error: 'guests are not enabled' }, { status: 503, headers: cors });
      const g = await renewGuest(await bodyToken(request), env.AUTH_SECRET);
      return g ? json(g, { headers: cors }) : json({ error: 'invalid token' }, { status: 401, headers: cors });
    }

    if (url.pathname === '/api/whoami') {
      const auth = await verifyToken(request.method === 'POST' ? await bodyToken(request) : url.searchParams.get('token'), env);
      return auth ? json({ uid: auth.uid, provider: auth.provider, ...(auth.token.picture ? { picture: auth.token.picture } : {}) }, { headers: cors }) : json({ error: 'invalid token' }, { status: 401, headers: cors });
    }

    if (url.pathname === '/db') {
      if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket upgrade', { status: 426 });
      const headers = new Headers(request.headers);
      headers.delete('X-Auth');   // only this Worker sets it
      // An older client's token in the address; a current one sends it in its first message (the World checks it).
      if (url.searchParams.has('token')) {
        const auth = await verifyToken(url.searchParams.get('token'), env);
        if (!auth) return new Response('Invalid token', { status: 401 });
        headers.set('X-Auth', JSON.stringify(auth));
      }
      headers.set('X-IP', clientIp(request));   // connections per address (server/world.js CONNS_PER_IP)
      return world(ctx).fetch(new Request(request, { headers }));
    }

    // Deployed, the Worker is a backend only (cloudflare.config.ts): the game is played from the CrazyGames package.
    return new Response('Not found', { status: 404 });
  },
};
