// @ts-check
// Who the player is in the Cloudflare build (plans/dual-deploy-plan.md, 3.: no Firebase there):
//   - on CrazyGames: the CrazyGames user token (docs/crazy-games/sdk/05-user.md), an RS256 JWT checked against the
//     CrazyGames JWKS and the game's id; uid = "cg-" + userId
//   - elsewhere: a guest token this server signed (HMAC-SHA256 with AUTH_SECRET), kept by the browser; uid = "g-" + random
// The result is the `auth` object the rules see (database.rules.json): uid, and the sign-in provider as Firebase
// names it (auth.token.firebase.sign_in_provider): 'anonymous' for a guest, as Firebase's anonymous sign-in, and
// 'crazygames' for a CrazyGames account, with its avatar as `picture` (auth.token.picture, as Firebase has the
// Google picture; only an images.crazygames.com address, the one the rules accept).

const CG_JWKS_URL = 'https://userportal.crazygames.com/.well-known/jwks.json';
/** a guest token lasts this long; the game renews it at every start (POST /api/guest/renew), so a player who comes back
 *  within it keeps their identity */
const GUEST_TTL_S = 90 * 24 * 3600;
const enc = new TextEncoder();

/** @param {string} s */
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** @param {Uint8Array} bytes */
function bytesToB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} uid */
const authFor = (uid, extra = {}) => ({
  uid,
  provider: extra.provider,
  // server: tells the rules this is the Cloudflare server (a Firebase token has no such claim): 20 room slots
  // instead of 10 (src/net/rooms.js MAX_ROOMS).
  token: { firebase: { sign_in_provider: extra.provider === 'guest' ? 'anonymous' : extra.provider }, server: 'cloudflare', ...extra },
});

// ---------- guests ----------

/** @param {string} secret */
async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** A new guest identity and its token. @param {string} secret @returns {Promise<{ uid: string, token: string }>} */
export async function newGuest(secret) {
  const id = bytesToB64url(crypto.getRandomValues(new Uint8Array(15)));
  return guestToken(`g-${id.replace(/[^A-Za-z0-9]/g, 'x')}`, secret);
}

/** A valid guest token's identity with a new token (valid GUEST_TTL_S from now), or null. @param {string | null} token @param {string} secret */
export async function renewGuest(token, secret) {
  if (!token?.startsWith('guest.')) return null;
  const auth = await verifyGuest(token, secret).catch(() => null);
  return auth ? guestToken(auth.uid, secret) : null;
}

/** @param {string} uid @param {string} secret @returns {Promise<{ uid: string, token: string }>} */
async function guestToken(uid, secret) {
  const exp = Math.floor(Date.now() / 1000) + GUEST_TTL_S;
  const body = `${uid}.${exp}`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return { uid, token: `guest.${body}.${bytesToB64url(sig)}` };
}

/** @param {string} token @param {string} secret */
async function verifyGuest(token, secret) {
  const [kind, uid, exp, sig] = token.split('.');
  if (kind !== 'guest' || !uid || !exp || !sig || !/^g-[A-Za-z0-9]{10,40}$/.test(uid)) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64urlToBytes(sig), enc.encode(`${uid}.${exp}`));
  return ok ? authFor(uid, { provider: 'guest' }) : null;
}

// ---------- test accounts (local dev server only) ----------

/**
 * A test account that is not a guest (as a CrazyGames account), for the multiplayer tests (scripts/netTest.mjs),
 * which cannot get real CrazyGames tokens. Only when TEST_ACCOUNTS is '1': the local dev server (cloudflare.config.ts),
 * never the deployed Worker. @param {string} secret
 */
export async function newTestAccount(secret) {
  const id = bytesToB64url(crypto.getRandomValues(new Uint8Array(15))).replace(/[^A-Za-z0-9]/g, 'x');
  const uid = `t-${id}`;
  const body = `test.${uid}`;
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return { uid, token: `${body}.${bytesToB64url(sig)}` };
}

/** @param {string} token @param {string} secret */
async function verifyTestAccount(token, secret) {
  const [kind, uid, sig] = token.split('.');
  if (kind !== 'test' || !uid || !sig || !/^t-[A-Za-z0-9]{10,40}$/.test(uid)) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64urlToBytes(sig), enc.encode(`test.${uid}`));
  return ok ? authFor(uid, { provider: 'test' }) : null;
}

// ---------- CrazyGames ----------

/** @type {{ at: number, keys: any[] } | null} */
let jwksCache = null;
/** a key id the cached keys do not have makes them be fetched again, at most this often (CrazyGames rotated its keys) */
const JWKS_REFETCH_MS = 60_000;

/** @param {boolean} [fresh] fetch them again (not from the cache) */
async function cgKeys(fresh = false) {
  if (!fresh && jwksCache && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const res = await fetch(CG_JWKS_URL, fresh ? { cache: 'no-store' } : { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new Error(`JWKS ${res.status}`);
  const keys = (await res.json()).keys ?? [];
  jwksCache = { at: Date.now(), keys };
  return keys;
}

/** The CrazyGames key with this id: the cached ones, or once a minute the current list (plan 9.). @param {string} kid */
async function cgKey(kid) {
  const found = (await cgKeys()).find((k) => k.kid === kid);
  if (found || !jwksCache || Date.now() - jwksCache.at < JWKS_REFETCH_MS) return found;
  return (await cgKeys(true)).find((k) => k.kid === kid);
}

/** @param {string} token @param {string} gameId */
async function verifyCrazyGames(token, gameId) {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (header.alg !== 'RS256') return null;
  if (typeof header.kid !== 'string') return null;
  const jwk = await cgKey(header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;
  const now = Date.now() / 1000;
  if (typeof payload.exp !== 'number' || payload.exp < now - 30) return null;
  // A token of another game must not sign in here (docs/crazy-games/sdk/05-user.md#verify-the-token).
  if (!gameId || String(payload.gameId) !== String(gameId)) return null;
  if (typeof payload.userId !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(payload.userId)) return null;
  const pic = String(payload.profilePictureUrl ?? '');
  const picture = pic.length <= 500 && /^https:\/\/images\.crazygames\.com\/[-\w./%]+$/.test(pic) ? pic : undefined;
  return authFor(`cg-${payload.userId}`, { provider: 'crazygames', username: String(payload.username ?? ''), ...(picture ? { picture } : {}) });
}

/**
 * The auth object for a token, or null if it is not valid.
 * @param {string | null} token @param {{ AUTH_SECRET?: string, CG_GAME_ID?: string, TEST_ACCOUNTS?: string }} env
 */
export async function verifyToken(token, env) {
  if (!token) return null;
  try {
    if (token.startsWith('guest.')) return env.AUTH_SECRET ? await verifyGuest(token, env.AUTH_SECRET) : null;
    if (token.startsWith('test.')) return env.AUTH_SECRET && env.TEST_ACCOUNTS === '1' ? await verifyTestAccount(token, env.AUTH_SECRET) : null;
    return await verifyCrazyGames(token, env.CG_GAME_ID ?? '');
  } catch {
    return null;
  }
}
