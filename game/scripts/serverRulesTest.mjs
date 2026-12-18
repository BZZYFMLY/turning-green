// The Cloudflare server's own safety (plans/backend-security-fix-plan.md): the rules engine (server/rules.js) and the
// data tree (server/tree.js) without a server: `npm run servertest`. Paths and keys that would reach a JavaScript
// object's prototype, or that the Realtime Database forbids, are refused, and nothing outside the data changes.
// (rulesTest.mjs checks the rules themselves on the Firebase emulator, netTest.mjs --cloudflare the running server.)
import { readFileSync } from 'node:fs';
import { compileRules, canRead, checkWrite } from '../server/rules.js';
import { getAt, setAt, normalize, parsePath, validKey } from '../server/tree.js';
import { verifyToken } from '../server/auth.js';

const RULES = compileRules(JSON.parse(readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8')));
let failed = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? ` (${detail})` : ''}`); if (!ok) failed++; };

const guest = { uid: 'g-attackerxxxxxxxx', token: { firebase: { sign_in_provider: 'anonymous' }, server: 'cloudflare' } };
const victim = 'cg-victim01';
const fresh = () => ({
  saves: { [victim]: { a1: { name: 'Mine', day: 3, money: 1, co2: 0, savedAt: 1 } } },
  saveStates: { [victim]: { a1: '{}' } },
  rooms: { ABCDEF: { meta: { creator: 'cg-other01', state: 'running', startAt: Date.now() - 60000 }, players: { 'cg-other01': { name: 'x' } }, online: { 'cg-other01': { at: Date.now() } } } },
});
const protoKeys = () => Object.getOwnPropertyNames(Object.prototype).sort().join(',');
const before = protoKeys();
const now = Date.now();

// 1. Prototype pollution: every way a reserved name can come in
const attacks = [
  ['a path segment', { '__proto__/read': { k: 'lit', v: true } }],
  ['a path segment (write)', { '__proto__/write': { k: 'lit', v: true } }],
  ['a deeper path segment', { 'rooms/__proto__/read': { k: 'lit', v: true } }],
  ['constructor in the path', { 'constructor/prototype/read': { k: 'lit', v: true } }],
  ['prototype in the path', { 'rooms/ABCDEF/prototype': 1 }],
  ['a key of the value', JSON.parse('{"status/g-attackerxxxxxxxx/c0000000000000000000": {"__proto__": {"read": {"k": "lit", "v": true}}, "state": "online"}}')],
  ['a nested key of the value', JSON.parse('{"status/g-attackerxxxxxxxx/c0000000000000000000": {"state": "online", "x": {"constructor": {"prototype": {"read": 1}}}}}')],
  ['a forbidden character in the path', { 'rooms/AB.CD/meta': 1 }],
  ['a forbidden character in a key', { 'status/g-attackerxxxxxxxx/c0000000000000000000': { 'st$ate': 'online' } }],
  ['a control character', { 'rooms/AB\u0001/meta': 1 }],
];
for (const [what, changes] of attacks) {
  let res, threw = null;
  try { res = checkWrite(RULES, fresh(), changes, guest, now); } catch (e) { threw = e; }
  check(!threw && res && !res.ok, `refused: ${what}`, threw ? `threw ${threw.message}` : res?.ok ? 'accepted' : res?.why);
}
check(protoKeys() === before && !('read' in {}) && !('write' in {}) && !('children' in {}), 'Object.prototype is untouched');

const t = fresh();
check(!canRead(RULES, t, ['saves', victim], guest, now), "a guest still cannot read another player's saves");
check(!checkWrite(RULES, t, { [`saves/${victim}`]: null }, guest, now).ok, "a guest still cannot delete another player's saves");
check(!checkWrite(RULES, t, { 'rooms/ABCDEF': null }, guest, now).ok, 'a guest still cannot delete a running room');

// reads: an inherited name is no data and no rule
check(!canRead(RULES, t, ['constructor'], guest, now) && !canRead(RULES, t, ['__proto__'], guest, now), 'no read on inherited names');
check(getAt(t, ['constructor']) === undefined && getAt(t, ['saves', 'toString']) === undefined, 'getAt sees own keys only');
let threw = false;
try { setAt({}, ['__proto__', 'x'], 1); } catch { threw = true; }
check(threw && !('x' in {}), 'setAt refuses a reserved key');
check(normalize(JSON.parse('{"__proto__": {"x": 1}, "a": 1}')).a === 1 && !('x' in (normalize(JSON.parse('{"__proto__": {"x": 1}, "a": 1}')))), 'normalize drops a __proto__ key');

// keys the game writes stay valid
check(['-NxAbc_9', 'ABCDEF', 'g-abc', 'cg-1_2', '0', 'Név szobája'].every(validKey) && parsePath('rooms/ABCDEF/log/-NxA').length === 4, 'the keys the game uses are valid');
check(checkWrite(RULES, fresh(), { 'status/g-attackerxxxxxxxx/c0000000000000000000': { state: 'online', at: { '.sv': 'timestamp' } } }, guest, now).ok, 'an ordinary write with a server timestamp still works');

// 2. The command log: one entry a write, with the player's logAt; one command a tick; the command's fields checked
{
  const P = 'cg-other01', room = fresh();
  room.rooms.ABCDEF.meta.startAt = now - 60000;
  const me = { uid: P, token: { firebase: { sign_in_provider: 'crazygames' }, server: 'cloudflare' } };
  const entry = (tick, cmd = { type: 'sellAll' }) => ({ uid: P, cmd, tick, at: { '.sv': 'timestamp' } });
  const w = (changes, tree = room) => checkWrite(RULES, tree, changes, me, now);
  check(!w({ 'rooms/ABCDEF/log/k1': entry(5) }).ok, 'log: an entry without its logAt is refused');
  const ok = w({ 'rooms/ABCDEF/log/k1': entry(5), [`rooms/ABCDEF/logAt/${P}`]: { tick: 5, id: 'k1' } });
  check(ok.ok, 'log: an entry with its logAt is written');
  const t2 = ok.ok ? ok.tree : room;
  check(!w({ 'rooms/ABCDEF/log/k2': entry(5), [`rooms/ABCDEF/logAt/${P}`]: { tick: 5, id: 'k2' } }, t2).ok, 'log: one command a tick');
  check(!w({ 'rooms/ABCDEF/log/k2': entry(6), 'rooms/ABCDEF/log/k3': entry(7), [`rooms/ABCDEF/logAt/${P}`]: { tick: 7, id: 'k3' } }, t2).ok, 'log: one entry a write');
  check(!w({ 'rooms/ABCDEF/log/k2': entry(6, { type: 'build', blob: 'x'.repeat(1000) }), [`rooms/ABCDEF/logAt/${P}`]: { tick: 6, id: 'k2' } }, t2).ok, 'log: no unknown command field');
  check(w({ 'rooms/ABCDEF/log/k2': entry(6, { type: 'sell', product: 'oil', amount: 'inf' }), [`rooms/ABCDEF/logAt/${P}`]: { tick: 6, id: 'k2' } }, t2).ok, "log: a real command ('sell everything') is written");
  check(!w({ 'rooms/ABCDEF/log/k2': entry(9e6), [`rooms/ABCDEF/logAt/${P}`]: { tick: 9e6, id: 'k2' } }, t2).ok, 'log: not further ahead than the room can be');
}

// 3. A write costs what it touches: a big database (about 40 MB of saves) is not copied
{
  const big = fresh();
  for (let k = 0; k < 160; k++) big.saveStates[`cg-user${k}`] = { a1: 'x'.repeat(250000) };
  const frozen = JSON.stringify(big.saves);
  const t0 = performance.now();
  let res;
  for (let k = 0; k < 100; k++) res = checkWrite(RULES, big, { 'status/g-attackerxxxxxxxx/c0000000000000000000': { state: 'online', at: { '.sv': 'timestamp' } } }, guest, now);
  const ms = (performance.now() - t0) / 100;
  check(res.ok && ms < 2, 'a write on a 40 MB database takes under 2 ms', `${ms.toFixed(3)} ms`);
  check(res.tree.saveStates === big.saveStates && JSON.stringify(big.saves) === frozen && !big.status, 'the old tree is shared, not changed');
}

// 9. CrazyGames rotates its keys: a token with a key id the cached list lacks makes it be fetched again, at most once a minute
{
  const b64u = (x) => Buffer.from(typeof x === 'string' ? x : new Uint8Array(x)).toString('base64url');
  const pair = async (kid) => {
    const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
    return { kid, priv: k.privateKey, jwk: { ...(await crypto.subtle.exportKey('jwk', k.publicKey)), kid, alg: 'RS256', use: 'sig' } };
  };
  const sign = async (key) => {
    const head = b64u(JSON.stringify({ alg: 'RS256', kid: key.kid })), body = b64u(JSON.stringify({ userId: 'user123', gameId: 'g1', username: 'x', exp: Date.now() / 1000 + 600 }));
    return `${head}.${body}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.priv, new TextEncoder().encode(`${head}.${body}`)))}`;
  };
  const oldKey = await pair('old'), newKey = await pair('new');
  let published = [oldKey.jwk], fetches = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetches++; return new Response(JSON.stringify({ keys: published })); };
  const realNow = Date.now;
  let shift = 0;
  Date.now = () => realNow() + shift;
  try {
    const env = { CG_GAME_ID: 'g1' };
    check((await verifyToken(await sign(oldKey), env))?.uid === 'cg-user123' && fetches === 1, 'a CrazyGames token is checked with the published key');
    published = [oldKey.jwk, newKey.jwk];
    const early = await verifyToken(await sign(newKey), env);
    check(early === null && fetches === 1, 'a new key id is not fetched again within a minute');
    shift = 61_000;
    check((await verifyToken(await sign(newKey), env))?.uid === 'cg-user123' && fetches === 2, 'after a minute a new key id makes the keys be fetched again');
    check((await verifyToken(await sign(oldKey), env)) !== null && (await verifyToken(await sign(newKey), env)) !== null && fetches === 2, 'known keys come from the cache');
  } finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
  }
}

check(protoKeys() === before, 'Object.prototype is untouched at the end');
console.log(failed ? `${failed} check(s) failed` : 'all server checks passed');
process.exit(failed ? 1 : 0);
