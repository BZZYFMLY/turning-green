import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyCrazyGames } from '../cg-account-login/references/verify-crazygames-token.js';

const enc = new TextEncoder();
const b64url = (/** @type {Uint8Array} */ b) => Buffer.from(b).toString('base64url');
const json = (o) => b64url(enc.encode(JSON.stringify(o)));

const alg = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const good = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
const other = await crypto.subtle.generateKey(alg, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', good.publicKey)), kid: 'ingame-auth' };

let fetches = 0;
globalThis.fetch = async () => { fetches++; return new Response(JSON.stringify({ keys: [jwk] })); };

const now = () => Math.floor(Date.now() / 1000);
const payload = (over = {}) => ({ userId: 'UOuZBKgjwpY9k4TSBB2N', gameId: '20267', username: 'RustyCake.ZU9H',
  profilePictureUrl: 'https://images.crazygames.com/userportal/avatars/16.png', iat: now(), exp: now() + 3600, ...over });

async function token(p, { key = good.privateKey, kid = 'ingame-auth', alg: a = 'RS256' } = {}) {
  const head = json({ alg: a, typ: 'JWT', kid });
  const body = json(p);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

test('a valid token gives the account', async () => {
  const who = await verifyCrazyGames(await token(payload()), '20267');
  assert.deepEqual(who, { uid: 'cg-UOuZBKgjwpY9k4TSBB2N', username: 'RustyCake.ZU9H', picture: 'https://images.crazygames.com/userportal/avatars/16.png' });
});

test('a token of another game is refused', async () => {
  assert.equal(await verifyCrazyGames(await token(payload({ gameId: '1' })), '20267'), null);
});

test('no configured game id refuses everything', async () => {
  assert.equal(await verifyCrazyGames(await token(payload()), ''), null);
});

test('an expired token is refused', async () => {
  assert.equal(await verifyCrazyGames(await token(payload({ exp: now() - 120 })), '20267'), null);
});

test('a token signed with another key is refused', async () => {
  assert.equal(await verifyCrazyGames(await token(payload(), { key: other.privateKey }), '20267'), null);
});

test('a tampered payload is refused', async () => {
  const [h, , s] = (await token(payload())).split('.');
  assert.equal(await verifyCrazyGames(`${h}.${json(payload({ userId: 'someoneElse123' }))}.${s}`, '20267'), null);
});

test('alg none and an unknown kid are refused', async () => {
  assert.equal(await verifyCrazyGames(await token(payload(), { alg: 'none' }), '20267'), null);
  assert.equal(await verifyCrazyGames(await token(payload(), { kid: 'unknown' }), '20267'), null);
});

test('a foreign picture URL is dropped, the account still signs in', async () => {
  const who = await verifyCrazyGames(await token(payload({ profilePictureUrl: 'https://evil.example/x.png' })), '20267');
  assert.equal(who?.uid, 'cg-UOuZBKgjwpY9k4TSBB2N');
  assert.equal(who?.picture, undefined);
});

test('the JWKS is cached', async () => {
  const before = fetches;
  await verifyCrazyGames(await token(payload()), '20267');
  await verifyCrazyGames(await token(payload()), '20267');
  assert.equal(fetches, before);
});

test('garbage is refused without throwing', async () => {
  for (const t of ['', 'a.b', 'a.b.c', 'x'.repeat(5000)]) assert.equal(await verifyCrazyGames(t, '20267'), null);
});
