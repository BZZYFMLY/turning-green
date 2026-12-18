// @ts-check
// A JSON tree as the Realtime Database keeps it: no empty objects, no nulls, arrays stored as objects with
// numeric keys. Shared by the server (server/world.js, server/rules.js) and the Cloudflare client (src/net/cf/database.js).

/** @param {string} path @returns {string[]} */
export function splitPath(path) {
  return String(path ?? '').split('/').filter(Boolean);
}

// ---------- keys (plans/backend-security-fix-plan.md 1.) ----------
// The names JavaScript objects inherit: as a key they would reach Object.prototype (prototype pollution).
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
// What the Realtime Database forbids in a key: . # $ [ ] / and the ASCII control characters.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[.#$[\]/\u0000-\u001f\u007f]/;
/** Firebase's limits: 768 bytes a key, 32 levels deep. */
export const MAX_KEY_BYTES = 768;
export const MAX_DEPTH = 32;

/** Whether a key may be stored (a path segment or an object key). @param {unknown} k */
export function validKey(k) {
  return typeof k === 'string' && k.length > 0 && !RESERVED.has(k) && !FORBIDDEN.test(k) && new TextEncoder().encode(k).length <= MAX_KEY_BYTES;
}

/** An error with a code (the server's answer, the client's rejection). @param {string} code @param {string} message */
function keyError(code, message) {
  return Object.assign(new Error(message), { code });
}

/** A client's path, checked: every segment a valid key, at most MAX_DEPTH. @param {unknown} path @returns {string[]} */
export function parsePath(path) {
  if (typeof path !== 'string' && path !== undefined && path !== null) throw keyError('invalid_path', 'a path is a string');
  const parts = splitPath(/** @type {string} */ (path));
  if (parts.length > MAX_DEPTH) throw keyError('invalid_path', 'path too deep');
  for (const seg of parts) if (!validKey(seg)) throw keyError('invalid_path', `invalid key in path: ${JSON.stringify(seg).slice(0, 40)}`);
  return parts;
}

/**
 * Checks a value a client writes: every object key valid, the whole of it at most MAX_DEPTH levels below `depth`.
 * (Run after the server timestamps are resolved: { '.sv': 'timestamp' } is not a stored key.)
 * @param {unknown} v @param {number} [depth] the levels of its path
 */
export function checkValue(v, depth = 0) {
  if (v === null || typeof v !== 'object') return;
  if (depth >= MAX_DEPTH) throw keyError('invalid_key', 'value too deep');
  for (const [k, x] of Object.entries(v)) {
    if (!validKey(k)) throw keyError('invalid_key', `invalid key: ${JSON.stringify(k).slice(0, 40)}`);
    checkValue(x, depth + 1);
  }
}

/** @param {string[]} parts */
export const joinPath = (parts) => parts.join('/');

/** The value at a path (undefined: nothing there). @param {any} tree @param {string[]} path */
export function getAt(tree, path) {
  let v = tree;
  for (const seg of path) {
    // own keys only: an inherited name (constructor, toString…) is no data
    if (v === null || v === undefined || typeof v !== 'object' || !Object.hasOwn(v, seg)) return undefined;
    v = v[seg];
  }
  return v;
}

/** A deep copy. @param {any} v */
export function cloneTree(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

/**
 * Removes nulls and empty objects, turns arrays into objects with numeric keys (as the database stores them).
 * @param {any} v @returns {any} null if nothing is left
 */
export function normalize(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  if (typeof v !== 'object') return v;
  /** @type {Record<string, any>} */
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (RESERVED.has(k)) continue;   // never set as a key: `out.__proto__ = …` would change the object's prototype
    const n = normalize(x);
    if (n !== null) out[k] = n;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Sets the value at a path in place (null deletes) and prunes parents left empty; returns the (possibly new) root.
 * The value must already be normalized. @param {any} tree @param {string[]} path @param {any} value
 */
export function setAt(tree, path, value) {
  if (!path.length) return value;
  if (path.some((seg) => RESERVED.has(seg))) throw keyError('invalid_path', 'reserved key in path');
  const root = tree && typeof tree === 'object' ? tree : {};
  /** @type {any[]} */
  const chain = [root];
  let node = root;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i];
    if (!Object.hasOwn(node, seg) || !node[seg] || typeof node[seg] !== 'object') {
      if (value === null) return normalize(root);
      node[seg] = {};
    }
    node = node[seg];
    chain.push(node);
  }
  const last = path[path.length - 1];
  if (value === null) delete node[last];
  else node[last] = value;
  // Prune the parents that became empty.
  for (let i = path.length - 1; i > 0; i--) {
    if (Object.keys(chain[i]).length) break;
    delete chain[i - 1][path[i - 1]];
  }
  return Object.keys(root).length ? root : null;
}

/**
 * The object as the client SDK returns it: an object whose keys are 0..n (mostly dense) becomes an array, as
 * Firebase does it (keys of more than half the length present). @param {any} v
 */
export function exportValue(v) {
  if (!v || typeof v !== 'object') return v ?? null;
  const keys = Object.keys(v);
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of keys) out[k] = exportValue(v[k]);
  if (keys.length && keys.every((k) => /^(0|[1-9][0-9]*)$/.test(k))) {
    const max = Math.max(...keys.map(Number));
    if (keys.length * 2 > max) {
      const arr = new Array(max + 1).fill(undefined);
      for (const k of keys) arr[Number(k)] = out[k];
      return arr;
    }
  }
  return out;
}

/** Do two paths overlap (one is the other or its ancestor)? @param {string[]} a @param {string[]} b */
export function overlaps(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}
