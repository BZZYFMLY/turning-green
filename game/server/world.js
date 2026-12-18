// @ts-check
// The World Durable Object: the whole data tree of the Cloudflare build (plans/dual-deploy-plan.md, 2.). The game
// allows at most MAX_ROOMS rooms at a time (src/net/rooms.js: 20 here), so one object serves everyone; it keeps the tree in
// memory, stores it in its SQLite database and checks every read and write against database.rules.json
// (server/rules.js), as Firebase does. Presence (status/, rooms/*/online) lives only in memory, tied to the
// connections that wrote it, so the WebSockets do not hibernate: the object stays in memory while anyone is connected
// (one object, at most ~10 800 GB-s a day, inside the free 13 000). If it restarts anyway (a deploy), every socket
// drops, the clients reconnect and write their presence again, and the onDisconnect operations of the dropped
// connections run at the start. Clients speak a small protocol (src/net/cf/database.js is the other side):
//   client → server  { t: 'auth', token }         the first message: who the player is (server/auth.js)
//                    { t: 'on', id, path }        follow a location: its value now, then every change under it
//                    { t: 'off', id }
//                    { t: 'get', id, path }       the value once
//                    { t: 'w', id, changes }      a write: { path: value } (null deletes), all or nothing
//                    { t: 'od', id, op, path, value }  onDisconnect: 'set' | 'update' | 'remove' | 'cancel'
//                    { t: 'ping', id }
//   server → client  { t: 'hello', uid, now }     after the token was accepted
//                    { t: 'denied', error }       the token was not (the connection closes with 4001)
//                    { t: 'v', id, value, now }   the value of a followed location (also after 'on')
//                    { t: 'd', path, value }      a change under a followed location
//                    { t: 'r', id, value?, error?, now }   the answer to get / w / od / ping
//                    { t: 'x', id, error }        a follow was refused or ended (no read permission)
import { DurableObject } from 'cloudflare:workers';
import rulesJson from '../../database.rules.json';
import { compileRules, canRead, checkWrite } from './rules.js';
import { getAt, setAt, splitPath, joinPath, overlaps, parsePath, validKey, MAX_DEPTH } from './tree.js';
import { verifyToken } from './auth.js';

const RULES = compileRules(rulesJson);
/**
 * Read rules that depend on other places (plans/backend-security-fix-plan.md 5.): a profile's state is read by the
 * friends (friends/, cgFriends/, blocks/). A write there checks every follow again; any other write checks the
 * follows it touches, and every follow is checked again every RECHECK_MS (the slots follow the rooms' states).
 */
const ACCESS_TOPS = new Set(['friends', 'cgFriends', 'blocks']);
const RECHECK_MS = 30_000;
/** Locations kept only in memory: presence beats every few seconds and must not cost a written row each time. */
const EPHEMERAL = [['status'], ['rooms', '*', 'online']];
/** One stored row per record: rooms/{code}/{part}/{key} is a record, elsewhere {top}/{key}. */
const recordDepth = (path) => (path[0] === 'rooms' ? 4 : 2);
const MAX_MESSAGE = 300_000; // a checkpoint is at most 250 000 characters
// Messages per connection: a token bucket. A running game sends a few messages a second and presence one every 8 s,
// but creating a room sweeps the slots first (src/net/rooms.js sweepRooms: ~40 reads), so bursts of a few hundred
// are normal. A client that keeps flooding past the limit is disconnected.
const MSG_BURST = 600;
const MSGS_PER_SEC = 100;
const CLOSE_AFTER_DROPPED = 300;
// All connections together (one object serves everyone): many connections, each within its own limit, must not use
// up the object's CPU (plans/backend-security-fix-plan.md 7.). Above it a message is refused, nobody is disconnected.
const ALL_BURST = 20_000;
const ALL_PER_SEC = 5_000;
/** a connection that has not sent its token ({ t: 'auth', token }) within this is closed */
const AUTH_TIMEOUT_MS = 5000;
/** limits per address (env CONNS_PER_IP, GUESTS_PER_HOUR: the local dev server's tests open many more) */
const CONNS_PER_IP = 16;
const GUESTS_PER_HOUR = 10;
const MAX_SUBS = 200; // follows per connection
/** onDisconnect operations per connection and the size of one (the game registers a few small ones: presence, a slot) */
const MAX_OD_OPS = 32;
const MAX_OD_CHARS = 16 * 1024;
/**
 * The stored data's size limit (the JSON of the rows): the whole tree lives in the object's memory (128 MB), so above
 * this a write that adds data is refused ('quota'); deletes always go (plans/backend-security-fix-plan.md 2.).
 */
const MAX_BYTES = 40 * 1024 * 1024;

/**
 * A value a client registers (onDisconnect): every key valid, at most MAX_DEPTH levels; the server timestamp
 * placeholders ({ '.sv': 'timestamp' }) allowed. @param {any} v @param {number} depth
 */
function checkServerValue(v, depth) {
  if (v === null || typeof v !== 'object') return;
  if (!Array.isArray(v) && Object.keys(v).length === 1 && v['.sv'] === 'timestamp') return;
  if (depth >= MAX_DEPTH) throw Object.assign(new Error('value too deep'), { code: 'invalid_key' });
  for (const [k, x] of Object.entries(v)) {
    if (!Array.isArray(v) && !validKey(k)) throw Object.assign(new Error('invalid key'), { code: 'invalid_key' });
    checkServerValue(x, depth + 1);
  }
}

/** @param {string[]} path @param {string[][]} patterns */
const matchesAny = (path, patterns) => patterns.some((p) => p.length <= path.length && p.every((seg, i) => seg === '*' || seg === path[i]));

export class World extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    /** @type {any} */
    this.tree = null;
    /** @type {Map<WebSocket, { auth: any, conn: string, subs: [number, string][], tokens: number, at: number, dropped: number }>} */
    this.conns = new Map();
    /** all connections' message bucket (ALL_PER_SEC) */
    this.all = { tokens: ALL_BURST, at: Date.now() };
    /** @type {Map<string, number[]>} the times of the guest identities made per address in the last hour */
    this.guests = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec('CREATE TABLE IF NOT EXISTS node (path TEXT PRIMARY KEY, json TEXT NOT NULL)');
      this.sql.exec('CREATE TABLE IF NOT EXISTS disconnect_ops (conn TEXT NOT NULL, seq INTEGER PRIMARY KEY, op TEXT NOT NULL, path TEXT NOT NULL, json TEXT, auth TEXT)');
      let tree = null;
      for (const row of this.sql.exec('SELECT path, json FROM node')) {
        tree = setAt(tree, splitPath(/** @type {string} */ (row.path)), JSON.parse(/** @type {string} */ (row.json)));
      }
      this.tree = tree;
      /** the stored rows' JSON, in characters (MAX_BYTES) */
      this.bytes = Number(this.sql.exec('SELECT COALESCE(SUM(LENGTH(json)), 0) AS n FROM node').one().n) || 0;
      // The connections of before a restart are gone: their onDisconnect operations run now.
      for (const { conn, auth } of this.sql.exec('SELECT DISTINCT conn, auth FROM disconnect_ops').toArray()) {
        this.runDisconnect(/** @type {string} */ (conn), JSON.parse(/** @type {string} */ (auth) ?? 'null'));
      }
    });
  }

  // ---------- connections ----------

  /**
   * The Worker forwards the WebSocket upgrade. The player's token comes in the first message ({ t: 'auth', token },
   * within AUTH_TIMEOUT_MS), not in the address, which ends up in logs (plans/backend-security-fix-plan.md 6.); an
   * older client's token in the address is checked by the Worker (X-Auth: the auth object).
   */
  async fetch(request) {
    const ip = request.headers.get('X-IP') ?? 'local';
    if (new URL(request.url).pathname === '/guest-allowed') return new Response(null, { status: this.guestAllowed(ip) ? 204 : 429 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket upgrade', { status: 426 });
    let open = 0;
    for (const a of this.conns.values()) if (a.ip === ip) open++;
    if (open >= (Number(this.env.CONNS_PER_IP) || CONNS_PER_IP)) return new Response('Too many connections', { status: 429 });
    const auth = JSON.parse(request.headers.get('X-Auth') ?? 'null');
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    this.conns.set(server, { auth: auth?.uid ? auth : null, ip, conn: crypto.randomUUID(), subs: [], tokens: MSG_BURST, at: Date.now(), dropped: 0 });
    server.addEventListener('message', (ev) => this.message(server, ev.data));
    server.addEventListener('close', () => this.gone(server));
    server.addEventListener('error', () => this.gone(server));
    if (auth?.uid) this.welcome(server);
    else setTimeout(() => { if (this.conns.get(server)?.auth === null) this.drop(server, 4001, 'no token'); }, AUTH_TIMEOUT_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** May this address get a new guest identity (GUESTS_PER_HOUR)? It counts the one it allows. @param {string} ip */
  guestAllowed(ip) {
    const now = Date.now();
    const times = (this.guests.get(ip) ?? []).filter((t) => now - t < 3600_000);
    if (this.guests.size > 10_000) for (const [k, v] of this.guests) if (!v.some((t) => now - t < 3600_000)) this.guests.delete(k);
    const ok = times.length < (Number(this.env.GUESTS_PER_HOUR) || GUESTS_PER_HOUR);
    if (ok) times.push(now);
    this.guests.set(ip, times);
    return ok;
  }

  /** The connection is signed in: the client may start. @param {WebSocket} ws */
  welcome(ws) {
    const a = this.conns.get(ws);
    if (!a?.auth) return;
    this.send(ws, { t: 'hello', uid: a.auth.uid, now: Date.now() });
    if (!this.recheckTimer) this.recheckTimer = setInterval(() => { if (this.conns.size) this.recheck(); }, RECHECK_MS);
  }

  /** Closes a connection that never signed in (it has nothing to undo). @param {WebSocket} ws @param {number} code @param {string} why */
  drop(ws, code, why) {
    this.conns.delete(ws);
    try { ws.close(code, why); } catch { /* closed */ }
  }

  /** The first message of a connection: its token. @param {WebSocket} ws @param {any} a @param {string} message */
  async signIn(ws, a, message) {
    a.auth = false;   // checking: further messages before 'hello' are dropped
    let m = null;
    try { m = JSON.parse(message); } catch { /* not JSON */ }
    const auth = m?.t === 'auth' && typeof m.token === 'string' && m.token.length <= 8192 ? await verifyToken(m.token, this.env) : null;
    if (this.conns.get(ws) !== a) return;   // closed meanwhile
    if (!auth) { this.send(ws, { t: 'denied', error: 'invalid_token' }); this.drop(ws, 4001, 'invalid token'); return; }
    a.auth = auth;
    this.welcome(ws);
  }

  /** @param {WebSocket} ws */
  allow(ws) {
    const now = Date.now();
    const r = this.conns.get(ws);
    if (!r) return false;
    r.tokens = Math.min(MSG_BURST, r.tokens + ((now - r.at) / 1000) * MSGS_PER_SEC);
    r.at = now;
    const all = this.all;
    all.tokens = Math.min(ALL_BURST, all.tokens + ((now - all.at) / 1000) * ALL_PER_SEC);
    all.at = now;
    if (all.tokens < 1) return false;   // everyone's limit: refused, but it does not count against this connection
    all.tokens--;
    if (r.tokens >= 1) {
      r.tokens--;
      return true;
    }
    r.dropped++;
    if (r.dropped >= CLOSE_AFTER_DROPPED) {
      try { ws.close(4008, 'rate limit'); } catch { /* closing */ }
    }
    return false;
  }

  /** @param {WebSocket} ws @param {any} msg */
  send(ws, msg) {
    try { ws.send(JSON.stringify(msg)); } catch { /* closing; its close handler runs its onDisconnect */ }
  }

  /** @param {WebSocket} ws @param {any} message */
  message(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_MESSAGE) return;
    const a = this.conns.get(ws);
    if (!a) return;
    if (!a.auth) {
      if (a.auth === null) this.signIn(ws, a, message);
      return;
    }
    if (!this.allow(ws)) {
      let m = null;
      try { m = JSON.parse(message); } catch { /* not JSON */ }
      if (m?.id !== undefined) this.send(ws, m.t === 'on' ? { t: 'x', id: m.id, error: 'rate-limited' } : { t: 'r', id: m.id, error: 'rate-limited', now: Date.now() });
      return;
    }
    let m;
    try { m = JSON.parse(message); } catch { return; }
    if (!m || typeof m !== 'object') return;
    // A message that breaks the server (a bad path, a bug) is answered with an error; the connection and the object
    // live on (plans/backend-security-fix-plan.md 8.).
    try {
      this.handle(ws, a, m);
    } catch (e) {
      const error = /** @type {any} */ (e)?.code === 'invalid_path' || /** @type {any} */ (e)?.code === 'invalid_key' ? /** @type {any} */ (e).code : 'internal';
      if (error === 'internal') console.error('world: message failed', e);
      if (m.id !== undefined) this.send(ws, m.t === 'on' ? { t: 'x', id: m.id, error } : { t: 'r', id: m.id, error, now: Date.now() });
    }
  }

  /** One message of a connection. @param {WebSocket} ws @param {any} a its record @param {any} m */
  handle(ws, a, m) {
    const now = Date.now();
    switch (m.t) {
      case 'ping':
        this.send(ws, { t: 'r', id: m.id, now });
        break;
      case 'get': {
        const path = parsePath(m.path);
        if (!canRead(RULES, this.tree, path, a.auth, now)) { this.send(ws, { t: 'r', id: m.id, error: 'permission_denied', now }); break; }
        this.send(ws, { t: 'r', id: m.id, value: getAt(this.tree, path) ?? null, now });
        break;
      }
      case 'on': {
        const path = parsePath(m.path);
        if (!canRead(RULES, this.tree, path, a.auth, now)) { this.send(ws, { t: 'x', id: m.id, error: 'permission_denied' }); break; }
        if (a.subs.length >= MAX_SUBS) { this.send(ws, { t: 'x', id: m.id, error: 'too-many-listeners' }); break; }
        a.subs = [...a.subs.filter(([id]) => id !== m.id), [m.id, joinPath(path)]];
        this.send(ws, { t: 'v', id: m.id, value: getAt(this.tree, path) ?? null, now });
        break;
      }
      case 'off':
        a.subs = a.subs.filter(([id]) => id !== m.id);
        break;
      case 'w': {
        const res = this.write(m.changes ?? {}, a.auth, now);
        this.send(ws, res.ok ? { t: 'r', id: m.id, now } : { t: 'r', id: m.id, error: res.why === 'invalid' ? 'invalid_path' : res.why === 'quota' ? 'quota' : 'permission_denied', why: res.why, path: res.path, now });
        break;
      }
      case 'od': {
        const path = parsePath(m.path);
        if (m.op === 'cancel') {
          const p = joinPath(path);
          this.sql.exec("DELETE FROM disconnect_ops WHERE conn = ? AND (path = ? OR path LIKE ? || '/%' OR ? = '')", a.conn, p, p, p);
        } else if (m.op === 'set' || m.op === 'update' || m.op === 'remove') {
          // (an update's keys are paths below the location; a set's value is checked as it is)
          if (m.op === 'update' && m.value && typeof m.value === 'object') {
            for (const [k, v] of Object.entries(m.value)) {
              const sub = parsePath(k);
              if (!sub.length) throw Object.assign(new Error('empty key'), { code: 'invalid_path' });
              checkServerValue(v, path.length + sub.length);
            }
          } else if (m.op === 'set') checkServerValue(m.value, path.length);
          const json = JSON.stringify(m.value ?? null);
          if (json.length > MAX_OD_CHARS) { this.send(ws, { t: 'r', id: m.id, error: 'too-large', now }); break; }
          if (Number(this.sql.exec('SELECT COUNT(*) AS n FROM disconnect_ops WHERE conn = ?', a.conn).one().n) >= MAX_OD_OPS) {
            this.send(ws, { t: 'r', id: m.id, error: 'too-many-ops', now });
            break;
          }
          this.sql.exec('INSERT INTO disconnect_ops (conn, op, path, json, auth) VALUES (?, ?, ?, ?, ?)', a.conn, m.op, joinPath(path), json, JSON.stringify(a.auth));
        }
        this.send(ws, { t: 'r', id: m.id, now });
        break;
      }
      default:
        break;
    }
  }

  /** A connection ended: its onDisconnect operations run now, as the player who registered them. @param {WebSocket} ws */
  gone(ws) {
    const a = this.conns.get(ws);
    if (!a) return;
    this.conns.delete(ws);
    try { ws.close(1000); } catch { /* closed */ }
    if (a.auth) this.runDisconnect(a.conn, a.auth);
  }

  /** @param {string} conn @param {any} auth */
  runDisconnect(conn, auth) {
    const ops = this.sql.exec('SELECT op, path, json FROM disconnect_ops WHERE conn = ? ORDER BY seq', conn).toArray();
    if (!ops.length) return;
    this.sql.exec('DELETE FROM disconnect_ops WHERE conn = ?', conn);
    const now = Date.now();
    for (const o of ops) {
      try {
      const value = JSON.parse(/** @type {string} */ (o.json));
      const base = /** @type {string} */ (o.path);
      /** @type {Record<string, any>} */
      let changes;
      if (o.op === 'remove') changes = { [base]: null };
      else if (o.op === 'set') changes = { [base]: value };
      else changes = Object.fromEntries(Object.entries(value ?? {}).map(([k, v]) => [base ? `${base}/${k}` : k, v]));
      if (auth) this.write(changes, auth, now);
      } catch (e) {
        console.error('world: an onDisconnect operation failed', e);   // the others still run
      }
    }
  }

  // ---------- data ----------

  /**
   * Checks and applies a write, stores it and tells the followers. @param {Record<string, any>} changes
   * @param {any} auth @param {number} now
   */
  write(changes, auth, now) {
    if (this.bytes > MAX_BYTES && Object.values(changes ?? {}).some((v) => v !== null)) {
      console.error(`world: the data is over ${MAX_BYTES} characters, a write is refused`);
      return { ok: false, path: '', why: 'quota' };
    }
    const res = checkWrite(RULES, this.tree, changes, auth, now);
    if (!res.ok) return res;
    this.tree = res.tree;
    this.store(res.changed);
    this.notify(res.changed);
    return res;
  }

  /** Stores the records under the changed paths (ephemeral locations are not stored). @param {string[][]} changed */
  store(changed) {
    for (const path of changed) {
      if (matchesAny(path, EPHEMERAL)) continue;
      const depth = recordDepth(path);
      if (path.length >= depth) {
        const rec = path.slice(0, depth);
        if (matchesAny(rec, EPHEMERAL)) continue;
        const v = getAt(this.tree, rec);
        this.bytes -= this.rowBytes('path = ?', joinPath(rec));
        if (v === null || v === undefined) this.sql.exec('DELETE FROM node WHERE path = ?', joinPath(rec));
        else this.putRow(joinPath(rec), JSON.stringify(v));
        continue;
      }
      // A write above the record level: replace every record under it.
      const p = joinPath(path);
      if (p) {
        this.bytes -= this.rowBytes("path = ? OR path LIKE ? || '/%'", p, p);
        this.sql.exec("DELETE FROM node WHERE path = ? OR path LIKE ? || '/%'", p, p);
      } else {
        this.sql.exec('DELETE FROM node');
        this.bytes = 0;
      }
      const walk = (node, at) => {
        if (node === null || node === undefined) return;
        if (at.length >= recordDepth(at) || typeof node !== 'object') {
          if (!matchesAny(at, EPHEMERAL)) { this.bytes -= this.rowBytes('path = ?', joinPath(at)); this.putRow(joinPath(at), JSON.stringify(node)); }
          return;
        }
        if (matchesAny(at, EPHEMERAL)) return;
        for (const [k, v] of Object.entries(node)) walk(v, [...at, k]);
      };
      walk(getAt(this.tree, path), path);
    }
  }

  /** The stored characters of the rows a condition selects. @param {string} where @param {...any} args */
  rowBytes(where, ...args) {
    return Number(this.sql.exec(`SELECT COALESCE(SUM(LENGTH(json)), 0) AS n FROM node WHERE ${where}`, ...args).one().n) || 0;
  }

  /** Stores a record's row. @param {string} path @param {string} json */
  putRow(path, json) {
    this.sql.exec('INSERT INTO node (path, json) VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET json = excluded.json', path, json);
    this.bytes += json.length;
  }

  /**
   * Checks follows again (the read rules may depend on data that changed): one the player may no longer read is
   * ended, as Firebase cancels a listener.
   */
  recheck() {
    const now = Date.now();
    for (const [ws, a] of this.conns) {
      const keep = a.subs.filter(([id, sub]) => {
        if (canRead(RULES, this.tree, splitPath(sub), a.auth, now)) return true;
        this.send(ws, { t: 'x', id, error: 'permission_denied' });
        return false;
      });
      if (keep.length !== a.subs.length) a.subs = keep;
    }
  }

  /** Sends every follower the changes under (or above) its locations. @param {string[][]} changed */
  notify(changed) {
    if (changed.some((p) => ACCESS_TOPS.has(p[0]))) this.recheck();
    const now = Date.now();
    for (const [ws, a] of this.conns) {
      if (!a.subs.length) continue;
      /** @type {Map<string, any>} */
      const out = new Map();
      /** @type {Set<number>} follows no longer readable */
      const ended = new Set();
      for (const [id, sub] of a.subs) {
        const subPath = splitPath(sub);
        // a follow that this write touches: still readable? (its rules may read what changed)
        if (changed.some((p) => overlaps(p, subPath)) && !canRead(RULES, this.tree, subPath, a.auth, now)) {
          ended.add(id);
          this.send(ws, { t: 'x', id, error: 'permission_denied' });
          continue;
        }
        for (const path of changed) {
          if (!overlaps(path, subPath)) continue;
          // A change above the followed location is told as the location's new value.
          const at = path.length >= subPath.length ? path : subPath;
          out.set(joinPath(at), getAt(this.tree, at) ?? null);
        }
      }
      if (ended.size) a.subs = a.subs.filter(([id]) => !ended.has(id));
      for (const [path, value] of out) this.send(ws, { t: 'd', path, value });
    }
  }
}

