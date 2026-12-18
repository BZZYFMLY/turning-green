// The Cloudflare server's own safety (plans/backend-security-fix-plan.md): the rules engine (server/rules.js) and the
// data tree (server/tree.js) without a server: `npm run servertest`. Paths and keys that would reach a JavaScript
// object's prototype, or that the Realtime Database forbids, are refused, and nothing outside the data changes.
// (rulesTest.mjs checks the rules themselves on the Firebase emulator, netTest.mjs --cloudflare the running server.)
import { readFileSync } from 'node:fs';
import { compileRules, canRead, checkWrite } from '../server/rules.js';
import { getAt, setAt, normalize, parsePath, validKey } from '../server/tree.js';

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

check(protoKeys() === before, 'Object.prototype is untouched at the end');
console.log(failed ? `${failed} check(s) failed` : 'all server checks passed');
process.exit(failed ? 1 : 0);
