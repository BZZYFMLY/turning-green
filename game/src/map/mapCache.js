// @ts-check
// The prepared maps on this machine (plans/done/terrain-integration-plan.md 4.): the decided links of a seed's road network
// in IndexedDB, so loading a save or rejoining a room does not route again. Only a speed-up: a missing, broken or
// unreachable cache just means the map is routed again. The last few maps are kept.
const DB = 'turning-green-maps', STORE = 'maps', KEEP = 6;

/** @type {Promise<IDBDatabase | null> | null} */
let opening = null;
function db() {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return opening;
}

/** @param {IDBDatabase} d @param {IDBTransactionMode} mode @param {(s: IDBObjectStore) => IDBRequest | void} fn */
function run(d, mode, fn) {
  return new Promise((resolve) => {
    try {
      const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}

/** The cached links of a map, or null. @param {string} key */
export async function getMap(key) {
  const d = await db();
  if (!d) return null;
  const v = await run(d, 'readonly', (s) => s.get(key));
  return v && v.packed ? v.packed : null;
}

/** Keeps a map's links (and drops the oldest beyond KEEP). @param {string} key @param {any} packed */
export async function putMap(key, packed) {
  const d = await db();
  if (!d) return;
  await run(d, 'readwrite', (s) => s.put({ at: Date.now(), packed }, key));
  const keys = /** @type {IDBValidKey[]} */ (await run(d, 'readonly', (s) => s.getAllKeys())) ?? [];
  if (keys.length <= KEEP) return;
  const ages = [];
  for (const k of keys) ages.push([k, /** @type {any} */ (await run(d, 'readonly', (s) => s.get(k)))?.at ?? 0]);
  ages.sort((a, b) => a[1] - b[1]);
  await run(d, 'readwrite', (s) => { for (const [k] of ages.slice(0, keys.length - KEEP)) s.delete(k); });
}
