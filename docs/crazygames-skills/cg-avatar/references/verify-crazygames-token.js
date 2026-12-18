// @ts-check
// Server side: verifies a CrazyGames user token with Web Crypto only (Cloudflare Workers, Deno, Node 20+), no library.
// - RS256 signature against the CrazyGames JWKS, key chosen by the header's `kid`;
// - the JWKS is cached for an hour; an unknown `kid` (CrazyGames rotated its keys) refetches it, at most once a minute;
// - `exp` (30 s clock skew), and `gameId` must equal your game id (else any CrazyGames game's token signs in here);
// - the picture is accepted only from images.crazygames.com.
// With a library instead: see user-module.md (jose, createRemoteJWKSet + jwtVerify + the gameId check).
//
// Usage: const who = await verifyCrazyGames(token, env.CG_GAME_ID);   // null = refuse
//        who.uid is your stable account id ("cg-" + userId); never use the client's __dangerousUserId.

const CG_JWKS_URL = 'https://userportal.crazygames.com/.well-known/jwks.json';
const JWKS_TTL_MS = 3600_000;
const JWKS_REFETCH_MS = 60_000;
const enc = new TextEncoder();

/** @param {string} s base64url @returns {Uint8Array} */
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** @type {{ at: number, keys: any[] } | null} */
let jwksCache = null;

/** @param {boolean} [fresh] bypass the cache */
async function cgKeys(fresh = false) {
  if (!fresh && jwksCache && Date.now() - jwksCache.at < JWKS_TTL_MS) return jwksCache.keys;
  const res = await fetch(CG_JWKS_URL, fresh ? { cache: 'no-store' } : {});
  if (!res.ok) throw new Error(`JWKS ${res.status}`);
  const keys = (await res.json()).keys ?? [];
  jwksCache = { at: Date.now(), keys };
  return keys;
}

/** The key with this id: from the cache, or (at most once a minute) from a fresh list. @param {string} kid */
async function cgKey(kid) {
  const found = (await cgKeys()).find((k) => k.kid === kid);
  if (found || !jwksCache || Date.now() - jwksCache.at < JWKS_REFETCH_MS) return found;
  return (await cgKeys(true)).find((k) => k.kid === kid);
}

/**
 * @param {string} token @param {string} gameId your game id (Developer Portal, under the game name)
 * @returns {Promise<{ uid: string, username: string, picture?: string } | null>}
 */
export async function verifyCrazyGames(token, gameId) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const jwk = await cgKey(header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now() / 1000 - 30) return null;
    if (!gameId || String(payload.gameId) !== String(gameId)) return null;
    if (typeof payload.userId !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(payload.userId)) return null;
    const pic = String(payload.profilePictureUrl ?? '');
    const picture = pic.length <= 500 && /^https:\/\/images\.crazygames\.com\/[-\w./%]+$/.test(pic) ? pic : undefined;
    return { uid: `cg-${payload.userId}`, username: String(payload.username ?? '').slice(0, 20), ...(picture ? { picture } : {}) };
  } catch {
    return null;   // a malformed token or an unreachable JWKS: refuse
  }
}
