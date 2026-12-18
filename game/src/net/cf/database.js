// @ts-check
// The Cloudflare build's database client (plans/dual-deploy-plan.md, 2.): the part of the firebase/database API the
// game uses (getDatabase, ref, child, push, get, set, update, remove, onValue, onChild*, query, orderByChild, startAt,
// endAt, limitToLast, serverTimestamp, onDisconnect, goOnline, goOffline, .info/connected, .info/serverTimeOffset),
// spoken over a WebSocket to the World Durable Object (server/world.js), which checks the same database.rules.json.
// So the game's net code (rooms.js, LedgerDriver.js, chat.js, …) and its tests run unchanged on either backend.
// Like the Firebase SDK, a write shows locally at once (a server timestamp as the local estimate) and is taken back
// if the server refuses it; writes made while offline are sent on reconnecting; onDisconnect operations are
// registered again after a reconnect. Each database object is its own connection (one per player in the tests).
import { getAt, setAt, splitPath, joinPath, normalize, cloneTree, exportValue, overlaps } from '../../../server/tree.js';

const SERVER_TS = Object.freeze({ '.sv': 'timestamp' });
const RETRY_MS = [500, 1000, 2000, 4000, 8000];

/** @param {string} code @param {string} [message] */
function dbError(code, message = code) {
  const e = /** @type {Error & { code: string }} */ (new Error(message));
  e.code = code;
  return e;
}

/**
 * @typedef {{ path: string, parts: string[], target: Reference | Query, kind: 'value' | 'added' | 'removed' | 'changed',
 *   cb: (s: any, prev?: string | null) => void, cancel?: (e: any) => void, last?: string, kids?: Map<string, string> }} Listener
 * @typedef {{ id: number, changes: Record<string, any>, local: Record<string, any>, resolve: (v?: any) => void, reject: (e: any) => void }} Write
 */

/** One connection to the server: a database object of this module. */
export class Database {
  /** @param {string} url the WebSocket URL of /db */
  constructor(url) {
    this.url = url;
    /** @type {string | null} the player's token (server/auth.js); null: not signed in, no connection */
    this.token = null;
    this.wantOnline = true;
    /** @type {WebSocket | null} */
    this.ws = null;
    this.connected = false;
    this.retries = 0;
    /** @type {ReturnType<typeof setTimeout> | null} */
    this.retryTimer = null;
    this.offset = 0;
    this.nextId = 1;
    /** the server's data of the followed locations */
    this.serverTree = /** @type {any} */ (null);
    /** @type {Map<string, { count: number, known: boolean, id: number }>} followed locations */
    this.follows = new Map();
    /** @type {Write[]} writes on their way, in order */
    this.pending = [];
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: any) => void }>} answers awaited */
    this.waiting = new Map();
    /** @type {{ op: string, path: string, value?: any }[]} onDisconnect operations, registered again after a reconnect */
    this.disconnectOps = [];
    /** @type {Set<Listener>} */
    this.listeners = new Set();
    /** @type {Set<(connected: boolean) => void>} */
    this.infoWatchers = new Set();
    this.lastPushTime = 0;
    /** @type {number[]} */
    this.lastRand = [];
  }

  serverNow() { return Date.now() + this.offset; }

  /** @param {any} msg */
  send(msg) {
    if (this.ws && this.connected) this.ws.send(JSON.stringify(msg));
  }

  open() {
    if (this.ws || !this.token || !this.wantOnline) return;
    const socket = new WebSocket(this.url);
    this.ws = socket;
    // the token goes in the first message, not in the address (server/world.js): the server answers 'hello'
    socket.onopen = () => { if (this.ws === socket && this.token) socket.send(JSON.stringify({ t: 'auth', token: this.token })); };
    socket.onmessage = (ev) => { if (this.ws === socket) this.receive(JSON.parse(String(ev.data))); };
    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.lost();
      if (!this.token || !this.wantOnline) return;
      this.retryTimer = setTimeout(() => { this.retryTimer = null; this.open(); }, RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)]);
    };
  }

  close() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const socket = this.ws;
    if (socket) {
      this.ws = null;
      socket.onclose = null;
      try { socket.close(1000); } catch { /* closing */ }
    }
    this.lost();
  }

  /** The connection ended: follows wait for their values again, requests fail, the writes wait to be sent again. */
  lost() {
    if (!this.connected) return;
    this.connected = false;
    for (const f of this.follows.values()) f.known = false;
    for (const [, h] of this.waiting) h.reject(dbError('disconnected'));
    this.waiting.clear();
    this.emitInfo();
  }

  /** @param {any} m */
  receive(m) {
    if (typeof m.now === 'number') this.offset = m.now - Date.now();
    switch (m.t) {
      case 'hello':
        this.connected = true;
        this.retries = 0;
        // Follows, onDisconnect operations and the writes made meanwhile go (again) to the server.
        for (const [path, f] of this.follows) this.send({ t: 'on', id: f.id, path });
        for (const o of this.disconnectOps) this.send({ t: 'od', id: this.nextId++, ...o });
        for (const w of this.pending) this.send({ t: 'w', id: w.id, changes: w.changes });
        this.emitInfo();
        break;
      case 'v':
        for (const [path, f] of this.follows) {
          if (f.id !== m.id) continue;
          f.known = true;
          this.serverTree = setAt(this.serverTree, splitPath(path), normalize(m.value));
          this.changed([splitPath(path)]);
        }
        break;
      case 'd': {
        const path = splitPath(m.path);
        this.serverTree = setAt(this.serverTree, path, normalize(m.value));
        this.changed([path]);
        break;
      }
      case 'x':
        for (const [path, f] of [...this.follows]) {
          if (f.id !== m.id) continue;
          this.follows.delete(path);
          for (const l of [...this.listeners]) {
            if (l.path !== path) continue;
            this.listeners.delete(l);
            l.cancel?.(dbError('PERMISSION_DENIED', `permission_denied: ${m.error}`));
          }
        }
        break;
      case 'r': {
        const w = this.pending.find((x) => x.id === m.id);
        if (w) {
          this.pending = this.pending.filter((x) => x !== w);
          this.changed(Object.keys(w.local).map(splitPath));
          if (m.error) w.reject(dbError('PERMISSION_DENIED', `permission_denied: ${m.path ?? m.error}`));
          else w.resolve();
          break;
        }
        const h = this.waiting.get(m.id);
        if (h) {
          this.waiting.delete(m.id);
          if (m.error) h.reject(dbError(m.error === 'permission_denied' ? 'PERMISSION_DENIED' : m.error, m.error));
          else h.resolve(m.value ?? null);
        }
        break;
      }
      default:
        break;
    }
  }

  /** Sends a request and waits for its answer (after connecting, as a Firebase get() does). @param {any} msg */
  request(msg) {
    return new Promise((resolve, reject) => {
      const tryNow = () => {
        if (!this.connected) return false;
        const id = this.nextId++;
        this.waiting.set(id, { resolve, reject });
        this.send({ ...msg, id });
        return true;
      };
      if (tryNow()) return;
      const watcher = () => { if (tryNow()) this.infoWatchers.delete(watcher); };
      this.infoWatchers.add(watcher);
      this.open();
    });
  }

  /** The data as this browser sees it: the server's data with the writes on their way on top. @param {string[]} path */
  localValue(path) {
    if (!this.pending.length) return getAt(this.serverTree, path);
    let v = cloneTree(getAt(this.serverTree, path) ?? null);
    for (const w of this.pending) {
      for (const [p, value] of Object.entries(w.local)) {
        const wp = splitPath(p);
        if (!overlaps(wp, path)) continue;
        if (wp.length >= path.length) v = setAt(v, wp.slice(path.length), cloneTree(value));
        else v = cloneTree(getAt(value, path.slice(wp.length)) ?? null);
      }
    }
    return v;
  }

  /** Is the value of this location known here (a followed location covers it)? @param {string[]} parts */
  knows(parts) {
    for (const [p, f] of this.follows) {
      const fp = splitPath(p);
      if (f.known && fp.length <= parts.length && overlaps(fp, parts)) return true;
    }
    return false;
  }

  /** Tells the listeners whose locations changed. @param {string[][]} paths */
  changed(paths) {
    for (const l of [...this.listeners]) {
      if (l.path.startsWith('.info') || !this.knows(l.parts)) continue;
      if (!paths.some((p) => overlaps(p, l.parts))) continue;
      this.deliver(l);
    }
  }

  /** @param {Listener} l */
  deliver(l) {
    const target = l.target;
    const raw = this.localValue(l.parts) ?? null;
    if (l.kind === 'value') {
      const value = selected(target, raw);
      const text = JSON.stringify(value);
      if (l.last === text) return;
      l.last = text;
      l.cb(new DataSnapshot(target.ref, value, target.params));
      return;
    }
    // Child events: each selected child against what this listener told before.
    const now = new Map(children(raw, target.params).map(([k, v]) => [k, JSON.stringify(v)]));
    const before = l.kids ?? new Map();
    l.kids = now;
    const at = (k) => new DataSnapshot(child(target.ref, k), JSON.parse(/** @type {string} */ (now.get(k) ?? before.get(k))));
    if (l.kind === 'added') {
      let prev = null;
      for (const k of now.keys()) {
        if (!before.has(k)) l.cb(at(k), prev);
        prev = k;
      }
    } else if (l.kind === 'removed') {
      for (const k of before.keys()) if (!now.has(k)) l.cb(at(k));
    } else {
      for (const [k, v] of now) if (before.has(k) && before.get(k) !== v) l.cb(at(k));
    }
  }

  emitInfo() {
    for (const fn of [...this.infoWatchers]) fn(this.connected);
    for (const l of [...this.listeners]) if (l.path.startsWith('.info')) this.infoDeliver(l);
  }

  /** @param {Listener} l */
  infoDeliver(l) {
    const value = l.path === '.info/connected' ? this.connected : l.path === '.info/serverTimeOffset' ? this.offset : null;
    const text = JSON.stringify(value);
    if (l.last === text) return;
    l.last = text;
    l.cb(new DataSnapshot(l.target.ref, value));
  }

  /** @param {string} path */
  follow(path) {
    const f = this.follows.get(path);
    if (f) { f.count++; return; }
    const id = this.nextId++;
    this.follows.set(path, { count: 1, known: false, id });
    this.send({ t: 'on', id, path });
    this.open();
  }

  /** @param {string} path */
  unfollow(path) {
    const f = this.follows.get(path);
    if (!f || --f.count > 0) return;
    this.follows.delete(path);
    this.send({ t: 'off', id: f.id });
    // Its data is dropped unless another followed location overlaps it.
    const parts = splitPath(path);
    if (![...this.follows.keys()].some((p) => overlaps(splitPath(p), parts))) this.serverTree = setAt(this.serverTree, parts, null);
  }

  /** @param {Reference | Query} target @param {Listener['kind']} kind @param {any} cb @param {any} [cancel] */
  listen(target, kind, cb, cancel) {
    /** @type {Listener} */
    const l = { path: target.path, parts: target.parts, target, kind, cb, cancel };
    this.listeners.add(l);
    if (target.path.startsWith('.info')) {
      this.infoDeliver(l);
      this.open();
      return () => { this.listeners.delete(l); };
    }
    this.follow(target.path);
    if (this.knows(target.parts)) this.deliver(l);
    let on = true;
    return () => {
      if (!on) return;
      on = false;
      this.listeners.delete(l);
      this.unfollow(target.path);
    };
  }

  /** A write of several locations at once (all or nothing). @param {Record<string, any>} changes paths from the root */
  write(changes) {
    const now = this.serverNow();
    /** @type {Record<string, any>} */
    const local = {};
    for (const [p, v] of Object.entries(changes)) local[p] = normalize(resolveTimestamps(cloneTree(v ?? null), now));
    return new Promise((resolve, reject) => {
      const w = { id: this.nextId++, changes, local, resolve, reject };
      this.pending.push(w);
      // Sent before the listeners hear of it: what they ask for in return (a follow the write allows) must reach
      // the server after the write.
      if (this.connected) this.send({ t: 'w', id: w.id, changes });
      else this.open();
      this.changed(Object.keys(local).map(splitPath));
    });
  }

  /** A chronological key of 20 characters, as Firebase makes them (the rules check that shape). */
  pushId() {
    let now = this.serverNow();
    const dup = now === this.lastPushTime;
    this.lastPushTime = now;
    let time = '';
    for (let i = 0; i < 8; i++) { time = PUSH_CHARS.charAt(now % 64) + time; now = Math.floor(now / 64); }
    if (!dup) this.lastRand = Array.from({ length: 12 }, () => Math.floor(Math.random() * 64));
    else {
      let i = 11;
      while (i >= 0 && this.lastRand[i] === 63) { this.lastRand[i] = 0; i--; }
      if (i >= 0) this.lastRand[i]++;
    }
    return time + this.lastRand.map((r) => PUSH_CHARS.charAt(r)).join('');
  }

  /** The player's token: a new one reconnects as that player; null disconnects. @param {string | null} token */
  setToken(token) {
    if (token === this.token) return;
    const reconnect = this.token !== null && token !== null;
    this.token = token;
    this.close();
    if (!reconnect) {
      // Another player (or none): nothing of the previous one's stays.
      this.disconnectOps = [];
      this.serverTree = null;
      for (const f of this.follows.values()) f.known = false;
    }
    if (token) this.open();
  }
}

const PUSH_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';

/** @param {any} v @param {number} now */
function resolveTimestamps(v, now) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    /** @type {Record<string, any>} */
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = resolveTimestamps(x, now);
    return out;
  }
  return v;
}

// ---------- refs, queries, snapshots ----------

export class Reference {
  /** @param {Database} db @param {string[]} parts */
  constructor(db, parts) {
    this.db = db;
    this.parts = parts;
    this.path = joinPath(parts);
    this.key = parts.length ? parts[parts.length - 1] : null;
    /** @type {any} */
    this.params = null;
  }
  get parent() { return this.parts.length ? new Reference(this.db, this.parts.slice(0, -1)) : null; }
  get ref() { return this; }
  toString() { return `/${this.path}`; }
}

class Query {
  /** @param {Reference} r @param {{ orderBy?: string, start?: any, end?: any, last?: number }} params */
  constructor(r, params) {
    this.ref = r;
    this.db = r.db;
    this.parts = r.parts;
    this.path = r.path;
    this.params = params;
  }
}

/** Firebase's order of values: null, false, true, numbers, strings, objects. @param {any} a @param {any} b */
function compareValues(a, b) {
  const rank = (v) => (v === null || v === undefined ? 0 : v === false ? 1 : v === true ? 2 : typeof v === 'number' ? 3 : typeof v === 'string' ? 4 : 5);
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 3) return a - b;
  if (ra === 4) return a < b ? -1 : a > b ? 1 : 0;
  return 0;
}

/** Keys: integers first, by value, then the rest as strings. @param {string} a @param {string} b */
function compareKeys(a, b) {
  const ia = /^-?(0|[1-9][0-9]{0,9})$/.test(a), ib = /^-?(0|[1-9][0-9]{0,9})$/.test(b);
  if (ia && ib) return Number(a) - Number(b);
  if (ia) return -1;
  if (ib) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The children of a value in the query's order, filtered and limited. @param {any} value @param {any} params @returns {[string, any][]} */
function children(value, params) {
  if (!value || typeof value !== 'object') return [];
  let list = Object.entries(value);
  const by = params?.orderBy;
  const sortKey = (v) => (v && typeof v === 'object' ? getAt(v, splitPath(by)) ?? null : null);
  list.sort((x, y) => (by ? compareValues(sortKey(x[1]), sortKey(y[1])) : 0) || compareKeys(x[0], y[0]));
  if (params) {
    if (params.start !== undefined) list = list.filter(([k, v]) => (by ? compareValues(sortKey(v), params.start) >= 0 : compareKeys(k, String(params.start)) >= 0));
    if (params.end !== undefined) list = list.filter(([k, v]) => (by ? compareValues(sortKey(v), params.end) <= 0 : compareKeys(k, String(params.end)) <= 0));
    if (params.last !== undefined) list = list.slice(Math.max(0, list.length - params.last));
  }
  return list;
}

/** The query's value: only the children it selects. @param {Reference | Query} target @param {any} raw */
function selected(target, raw) {
  if (!target.params) return raw ?? null;
  const list = children(raw, target.params);
  return list.length ? Object.fromEntries(list) : null;
}

class DataSnapshot {
  /** @param {Reference} r @param {any} value @param {any} [params] */
  constructor(r, value, params = null) {
    this.ref = r;
    this.key = r.key;
    this._value = value ?? null;
    this._params = params;
  }
  val() { return exportValue(this._value); }
  exportVal() { return this.val(); }
  exists() { return this._value !== null; }
  get size() { return children(this._value, this._params).length; }
  numChildren() { return this.size; }
  hasChildren() { return this.size > 0; }
  /** @param {string} p */
  hasChild(p) { return getAt(this._value, splitPath(p)) != null; }
  /** @param {string} p */
  child(p) { return new DataSnapshot(child(this.ref, p), getAt(this._value, splitPath(p)) ?? null); }
  /** In the query's order; stops when fn returns true. @param {(s: DataSnapshot) => boolean | void} fn */
  forEach(fn) {
    for (const [k, v] of children(this._value, this._params)) if (fn(new DataSnapshot(child(this.ref, k), v)) === true) return true;
    return false;
  }
  toJSON() { return this.val(); }
}

// ---------- the firebase/database API ----------

/** @type {Map<string, Database>} */
const databases = new Map();

/** The page's server: VITE_CF_SERVER, else the page's own host. */
function defaultServer() {
  const env = /** @type {Record<string, string | undefined>} */ (import.meta.env ?? {});
  if (env.VITE_CF_SERVER) return env.VITE_CF_SERVER;
  return `${location.protocol}//${location.host}`;
}

/**
 * The database of a server (one connection per server and name). @param {any} [_app]
 * @param {string} [server] http(s) URL of the server (default: VITE_CF_SERVER or the page's host)
 * @param {string} [name] another connection to the same server (the tests: one per player)
 */
export function getDatabase(_app, server, name = '') {
  const base = (server ?? defaultServer()).replace(/^http/, 'ws').replace(/\/$/, '');
  const key = `${base}#${name}`;
  let db = databases.get(key);
  if (!db) {
    db = new Database(`${base}/db`);
    databases.set(key, db);
  }
  return db;
}

/** @param {Database} db @param {string | null} token */
export const setToken = (db, token) => db.setToken(token);
/** @param {Database} db @param {string} [path] */
export const ref = (db, path = '') => new Reference(db, splitPath(path));
/** @param {Reference} parent @param {string} path */
export const child = (parent, path) => new Reference(parent.db, [...parent.parts, ...splitPath(path)]);
export const serverTimestamp = () => SERVER_TS;
/** @param {string} key */
export const orderByChild = (key) => ({ orderBy: key });
export const startAt = (v) => ({ start: v });
export const endAt = (v) => ({ end: v });
/** @param {number} n */
export const limitToLast = (n) => ({ last: n });
/** @param {Reference} r @param {...any} constraints */
export const query = (r, ...constraints) => new Query(r, Object.assign({}, ...constraints));

const cancelOf = (x) => (typeof x === 'function' ? x : undefined);
/** @param {Reference | Query} t @param {(s: DataSnapshot) => void} cb @param {any} [c] */
export const onValue = (t, cb, c) => t.db.listen(t, 'value', cb, cancelOf(c));
/** @param {Reference | Query} t @param {(s: DataSnapshot, prev?: string | null) => void} cb @param {any} [c] */
export const onChildAdded = (t, cb, c) => t.db.listen(t, 'added', cb, cancelOf(c));
/** @param {Reference | Query} t @param {(s: DataSnapshot) => void} cb @param {any} [c] */
export const onChildRemoved = (t, cb, c) => t.db.listen(t, 'removed', cb, cancelOf(c));
/** @param {Reference | Query} t @param {(s: DataSnapshot) => void} cb @param {any} [c] */
export const onChildChanged = (t, cb, c) => t.db.listen(t, 'changed', cb, cancelOf(c));

/** The value once; a followed location answers from here. @param {Reference | Query} target */
export async function get(target) {
  const db = target.db;
  if (target.path === '.info/connected') return new DataSnapshot(target.ref, db.connected);
  const raw = db.knows(target.parts) ? db.localValue(target.parts) ?? null : await db.request({ t: 'get', path: target.path });
  return new DataSnapshot(target.ref, selected(target, normalize(raw)), target.params);
}

/** @param {Reference} r @param {any} value */
export const set = (r, value) => r.db.write({ [r.path]: value ?? null });
/** @param {Reference} r */
export const remove = (r) => r.db.write({ [r.path]: null });
/** @param {Reference} r @param {Record<string, any>} values relative paths */
export function update(r, values) {
  /** @type {Record<string, any>} */
  const changes = {};
  for (const [k, v] of Object.entries(values)) changes[joinPath([...r.parts, ...splitPath(k)])] = v ?? null;
  return r.db.write(changes);
}

/**
 * A new child with a chronological key; with a value it is written too and the result can be awaited (Firebase's
 * ThenableReference). @param {Reference} parent @param {any} [value]
 */
export function push(parent, value) {
  const r = /** @type {Reference & { then?: any, catch?: any }} */ (child(parent, parent.db.pushId()));
  if (value === undefined) return r;
  const done = set(r, value);
  r.then = (a, b) => done.then(() => child(parent, /** @type {string} */ (r.key))).then(a, b);
  r.catch = (b) => done.catch(b);
  return r;
}

/** @param {Reference} r */
export function onDisconnect(r) {
  const db = r.db;
  /** @param {string} op @param {any} [value] */
  const register = (op, value) => {
    const o = { op, path: r.path, ...(value === undefined ? {} : { value }) };
    if (op === 'cancel') db.disconnectOps = db.disconnectOps.filter((x) => !(overlaps(splitPath(x.path), r.parts) && splitPath(x.path).length >= r.parts.length));
    else db.disconnectOps.push(o);
    if (!db.connected) return Promise.resolve();
    return db.request({ t: 'od', ...o }).then(() => undefined);
  };
  return {
    /** @param {any} v */
    set: (v) => register('set', v ?? null),
    /** @param {Record<string, any>} v */
    update: (v) => register('update', v),
    remove: () => register('remove'),
    cancel: () => register('cancel'),
  };
}

/** @param {Database} db */
export const goOnline = (db) => { db.wantOnline = true; db.open(); };
/** @param {Database} db */
export const goOffline = (db) => { db.wantOnline = false; db.close(); };
export const connectDatabaseEmulator = () => {};
