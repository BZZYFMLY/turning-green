// @ts-check
// A JSON tree as the Realtime Database keeps it: no empty objects, no nulls, arrays stored as objects with
// numeric keys. Shared by the server (server/world.js, server/rules.js) and the Cloudflare client (src/net/cf/database.js).

/** @param {string} path @returns {string[]} */
export function splitPath(path) {
  return String(path ?? '').split('/').filter(Boolean);
}

/** @param {string[]} parts */
export const joinPath = (parts) => parts.join('/');

/** The value at a path (undefined: nothing there). @param {any} tree @param {string[]} path */
export function getAt(tree, path) {
  let v = tree;
  for (const seg of path) {
    if (v === null || v === undefined || typeof v !== 'object') return undefined;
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
  const root = tree && typeof tree === 'object' ? tree : {};
  /** @type {any[]} */
  const chain = [root];
  let node = root;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i];
    if (!node[seg] || typeof node[seg] !== 'object') {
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
