// Cloudflare room spike: one Worker plus one Room Durable Object per room code.
// See ../README.md and plans/crazygames-cloudflare-alternative.md (6.3) for what this checks.
import { DurableObject } from 'cloudflare:workers';

const MAX_MEMBERS = 8; // seats per room, as in the Firebase rules
const TICK_MS = 100; // room clock resolution
const DELAY_MS = 1000; // K = 1 s of real time, as game/src/session/timeline.js delayTicks()
const MAX_CMD_CHARS = 1024; // a single command, as JSON
const MAX_MSGS_PER_SEC = 20; // per connection, every message type; the extra ones are dropped
// Commands are what costs: each is a written SQL row (the free plan allows 100,000 a day per account).
// A real 8-player room sends about 5 a minute (plans/cloudflare-vs-firebase-test-results.md).
const CMD_BURST = 10; // per connection: this many at once ...
const CMD_PER_SEC = 1; // ... then one a second
const ROOM_CMD_BURST = 120; // per room, all members together
const ROOM_CMD_PER_SEC = 2;
const CLOSE_AFTER_DROPPED = 40; // a connection that keeps sending over the limits is closed (4008)
const MAX_LOG_ON_JOIN = 10_000; // the whole log goes to a new member (enough for the spike)
const EMPTY_ROOM_TTL_MS = 5 * 60_000; // an empty room waits this long for a reconnect, then deletes itself
const SPEEDS = new Set([1, 2, 5, 10]); // game speed, set by the room's first member (the game has 1×, 2×, 5×)
const LOCATION_HINTS = new Set(['wnam', 'enam', 'sam', 'weur', 'eeur', 'apac', 'oc', 'afr', 'me']);

const MAX_PROBE_CHARS = 16_000; // one probe report
const MAX_PROBES = 500; // the probe log keeps the newest ones
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// What the server sees of a request: the headers the page itself cannot read or fake from script.
function seenBy(request, colo) {
  const h = request.headers;
  return {
    origin: h.get('Origin'),
    referer: h.get('Referer'),
    userAgent: (h.get('User-Agent') ?? '').slice(0, 300),
    secFetchSite: h.get('Sec-Fetch-Site'),
    colo,
    country: request.cf?.country ?? null,
  };
}

// ALLOWED_ORIGINS: comma-separated origins; `*` stands for one or more host labels or a port,
// e.g. "https://*.game-files.crazygames.com,http://localhost:*". Empty: every Origin is allowed.
function originAllowed(origin, list) {
  const patterns = (list ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (patterns.length === 0) return true;
  return patterns.some((p) => {
    const escaped = p.replace(/[.+?^$()|[\]\\{}]/g, '\\$&').replace(/\*/g, '[A-Za-z0-9.-]+');
    return new RegExp('^' + escaped + '$').test(origin);
  });
}

function probeLog(ctx) {
  const ns = ctx.exports.ProbeLog;
  return ns.get(ns.idFromName('probes'));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const colo = request.cf?.colo ?? 'local';

    // Plan 6.3/B: the CrazyGames probe page (cg-probe/) calls these from the CG iframe, so they answer CORS.
    if (url.pathname.startsWith('/api/') && request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === '/api/info') {
      return Response.json({ workerColo: colo, country: request.cf?.country ?? null }, { headers: CORS });
    }

    if (url.pathname === '/api/probe' && request.method === 'POST') {
      const body = await request.text();
      if (body.length > MAX_PROBE_CHARS) return new Response('Too large', { status: 413, headers: CORS });
      let report;
      try {
        report = JSON.parse(body);
      } catch {
        return new Response('Bad JSON', { status: 400, headers: CORS });
      }
      await probeLog(ctx).add({ kind: 'report', ...seenBy(request, colo), report });
      return Response.json({ ok: true }, { headers: CORS });
    }

    if (url.pathname === '/api/probes') {
      return Response.json(await probeLog(ctx).list(), { headers: CORS });
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected a WebSocket upgrade', { status: 426 });
      }
      const room = (url.searchParams.get('room') ?? '').toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(room)) return new Response('Bad room code', { status: 400 });

      // Plan 6.3/B and D: log every Origin; refuse unknown ones only when a list is configured.
      const origin = request.headers.get('Origin');
      console.log(JSON.stringify({ ev: 'ws-connect', room, origin, colo }));
      const probe = url.searchParams.get('probe');
      if (probe) { // the Origin of a WebSocket is only visible here, not in the page
        ctx.waitUntil(probeLog(ctx).add({ kind: 'ws-connect', probe: probe.slice(0, 40), room, ...seenBy(request, colo) }));
      }
      // A browser always sends Origin, so a foreign one means another site embeds us: refuse it.
      // No Origin means a non-browser client, which could send any Origin anyway; the CG token is
      // what identifies a player, so those are let through (and logged) here.
      if (origin && origin !== url.origin && !originAllowed(origin, env.ALLOWED_ORIGINS)) { // own page is always fine
        console.log(JSON.stringify({ ev: 'origin-refused', origin, colo }));
        return new Response('Origin not allowed', { status: 403 });
      }

      // Plan 6.3/D: new connections (and so new rooms) per address, before any Durable Object is touched.
      if (env.CONNECT_LIMITER) {
        const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
        const { success } = await env.CONNECT_LIMITER.limit({ key: ip });
        if (!success) {
          console.log(JSON.stringify({ ev: 'connect-limited', colo }));
          return new Response('Too many connections', { status: 429 });
        }
      }

      // A location hint only matters when the room's object is first created.
      const hint = url.searchParams.get('loc');
      const rooms = ctx.exports.Room; // this Worker's own Durable Object class (cloudflare.config.ts)
      const id = rooms.idFromName(room);
      const stub = LOCATION_HINTS.has(hint) ? rooms.get(id, { locationHint: hint }) : rooms.get(id);

      const headers = new Headers(request.headers);
      headers.set('X-Worker-Colo', colo);
      return stub.fetch(new Request(request, { headers }));
    }

    return new Response('Not found', { status: 404 });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => this.initSchema());
    // Keepalive pings are answered without waking a hibernated object (no duration billed).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.rate = new Map(); // ws -> { windowStart, count, tokens, at, dropped }; lost on hibernation, which is fine
    this.roomBucket = { tokens: ROOM_CMD_BURST, at: Date.now() };
  }

  initSchema() {
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS log (
      seq INTEGER PRIMARY KEY, tick INTEGER NOT NULL, uid TEXT NOT NULL, cmd TEXT NOT NULL, at INTEGER NOT NULL)`);
  }

  getMeta(k) {
    return this.sql.exec('SELECT v FROM meta WHERE k = ?', k).toArray()[0]?.v ?? null;
  }

  setMeta(k, v) {
    this.sql.exec('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, String(v));
  }

  startedAt() {
    let v = this.getMeta('startedAt');
    if (v === null) {
      v = String(Date.now());
      this.setMeta('startedAt', v);
    }
    return Number(v);
  }

  speed() {
    return Number(this.getMeta('speed') ?? 1);
  }

  delayTicks() {
    return Math.max(10, Math.ceil((DELAY_MS * this.speed()) / TICK_MS));
  }

  currentTick() {
    return Math.floor(((Date.now() - this.startedAt()) * this.speed()) / TICK_MS);
  }

  // Where the object runs: the colo that its own outbound request leaves from (once per room).
  async locate() {
    const known = this.getMeta('doColo');
    if (known) return known;
    try {
      const res = await fetch('https://cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(2000) });
      const colo = /^colo=(.+)$/m.exec(await res.text())?.[1] ?? 'unknown';
      this.setMeta('doColo', colo);
      return colo;
    } catch {
      return 'unknown';
    }
  }

  sockets(except) {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.deserializeAttachment());
  }

  members(except) {
    return this.sockets(except).map((ws) => {
      const { uid, name, workerColo } = ws.deserializeAttachment();
      return { uid, name, workerColo };
    });
  }

  broadcast(msg, except) {
    const text = JSON.stringify(msg);
    for (const ws of this.sockets(except)) {
      try {
        ws.send(text);
      } catch {
        // a closing socket; its close handler updates the member list
      }
    }
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const url = new URL(request.url);
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);

    if (this.members(server).length >= MAX_MEMBERS) {
      server.send(JSON.stringify({ t: 'error', reason: 'room-full' }));
      server.close(4001, 'room full');
      return new Response(null, { status: 101, webSocket: client });
    }

    const uid = `guest:${crypto.randomUUID().slice(0, 8)}`;
    const rawName = (url.searchParams.get('name') ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
    const name = rawName || `Vendég-${uid.slice(6, 10)}`;
    const workerColo = request.headers.get('X-Worker-Colo') ?? 'unknown';
    server.serializeAttachment({ uid, name, workerColo, joinedAt: Date.now() });

    if (this.getMeta('startedAt') === null) { // the first member starts the room clock and chooses its speed
      const speed = Number(url.searchParams.get('speed') ?? 1);
      this.setMeta('speed', SPEEDS.has(speed) ? speed : 1);
      this.startedAt();
    }
    await this.ctx.storage.deleteAlarm(); // someone is here: the room stays
    const doColo = await this.locate();
    const log = this.sql
      .exec('SELECT seq, tick, uid, cmd FROM log ORDER BY seq LIMIT ?', MAX_LOG_ON_JOIN)
      .toArray()
      .map((r) => ({ ...r, cmd: JSON.parse(r.cmd) }));

    server.send(JSON.stringify({
      t: 'welcome',
      uid,
      name,
      room: url.searchParams.get('room'),
      startedAt: this.startedAt(),
      serverNow: Date.now(),
      tickMs: TICK_MS,
      speed: this.speed(),
      delayTicks: this.delayTicks(),
      doColo,
      workerColo,
      log,
    }));
    this.broadcast({ t: 'members', members: this.members() });
    return new Response(null, { status: 101, webSocket: client });
  }

  limits(ws) {
    let r = this.rate.get(ws);
    if (!r) {
      r = { windowStart: Date.now(), count: 0, tokens: CMD_BURST, at: Date.now(), dropped: 0 };
      this.rate.set(ws, r);
    }
    return r;
  }

  // Every message type: at most MAX_MSGS_PER_SEC in a one-second window.
  allow(ws) {
    const now = Date.now();
    const r = this.limits(ws);
    if (now - r.windowStart >= 1000) {
      r.windowStart = now;
      r.count = 0;
    }
    r.count += 1;
    return r.count <= MAX_MSGS_PER_SEC;
  }

  // Commands only: a token bucket per connection and one for the whole room.
  allowCmd(ws) {
    const now = Date.now();
    const r = this.limits(ws);
    const room = this.roomBucket;
    r.tokens = Math.min(CMD_BURST, r.tokens + ((now - r.at) / 1000) * CMD_PER_SEC);
    r.at = now;
    room.tokens = Math.min(ROOM_CMD_BURST, room.tokens + ((now - room.at) / 1000) * ROOM_CMD_PER_SEC);
    room.at = now;
    if (r.tokens < 1 || room.tokens < 1) return false;
    r.tokens -= 1;
    room.tokens -= 1;
    return true;
  }

  // A dropped message is answered once; a connection that keeps going over the limits is closed.
  drop(ws, reason) {
    const r = this.limits(ws);
    r.dropped += 1;
    if (r.dropped >= CLOSE_AFTER_DROPPED) {
      console.log(JSON.stringify({ ev: 'abuse-close', uid: ws.deserializeAttachment()?.uid, reason }));
      try {
        ws.close(4008, 'rate limit');
      } catch {
        // already closing
      }
      return;
    }
    ws.send(JSON.stringify({ t: 'error', reason }));
  }

  async webSocketMessage(ws, message) {
    const me = ws.deserializeAttachment();
    if (!me || typeof message !== 'string') return;
    if (!this.allow(ws)) {
      this.drop(ws, 'rate-limited');
      return;
    }
    let m;
    try {
      m = JSON.parse(message);
    } catch {
      ws.send(JSON.stringify({ t: 'error', reason: 'bad-json' }));
      return;
    }

    switch (m.t) {
      case 'ping': // round trip to the room object
        ws.send(JSON.stringify({ t: 'pong', id: m.id, c: m.c, s: Date.now() }));
        break;

      case 'cmd': { // the room gives the command its order (seq) and its tick, then sends it to everyone
        if (!this.allowCmd(ws)) {
          this.drop(ws, 'cmd-rate-limited');
          return;
        }
        const cmd = JSON.stringify(m.cmd ?? null);
        if (cmd.length > MAX_CMD_CHARS) {
          ws.send(JSON.stringify({ t: 'error', reason: 'cmd-too-long' }));
          return;
        }
        const tick = this.currentTick() + this.delayTicks();
        // Persist first; the author is always the connection's own uid, never one from the message.
        const { seq } = this.sql
          .exec('INSERT INTO log (tick, uid, cmd, at) VALUES (?, ?, ?, ?) RETURNING seq', tick, me.uid, cmd, Date.now())
          .one();
        this.broadcast({ t: 'cmd', seq, tick, uid: me.uid, cmd: m.cmd ?? null });
        break;
      }

      case 'bounce': // client -> room -> every other client
        this.broadcast({ t: 'bounce', id: m.id, from: me.uid, c: m.c }, ws);
        break;

      case 'bounced': { // ... and back to the one who sent it
        const target = this.sockets().find((s) => s.deserializeAttachment().uid === m.to);
        target?.send(JSON.stringify({ t: 'bounced', id: m.id, by: me.uid, c: m.c }));
        break;
      }

      case 'stats':
        ws.send(JSON.stringify({
          t: 'stats',
          logRows: this.sql.exec('SELECT COUNT(*) AS n FROM log').one().n,
          dbBytes: this.ctx.storage.sql.databaseSize,
          members: this.members().length,
        }));
        break;

      default:
        ws.send(JSON.stringify({ t: 'error', reason: 'unknown-type' }));
    }
  }

  async webSocketClose(ws, code, reason) {
    // Answer the client's close, or it waits in CLOSING and cannot tell that it may connect again.
    try {
      ws.close(code >= 1000 && code < 5000 && code !== 1005 && code !== 1006 ? code : 1000, reason);
    } catch {
      // already closed
    }
    await this.left(ws);
  }

  async webSocketError(ws) {
    await this.left(ws);
  }

  async left(ws) {
    this.rate.delete(ws);
    const members = this.members(ws);
    this.broadcast({ t: 'members', members }, ws);
    // The last player left. Wait a while: everyone may have dropped at once (a shared Wi-Fi, a page reload).
    if (members.length === 0) await this.ctx.storage.setAlarm(Date.now() + EMPTY_ROOM_TTL_MS);
  }

  // The room and its log are gone; the object may stay in memory and take a new room with the same code.
  async destroy() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.initSchema();
    this.rate.clear();
    this.roomBucket = { tokens: ROOM_CMD_BURST, at: Date.now() };
  }

  async alarm() {
    if (this.members().length === 0) await this.destroy();
  }
}

// Plan 6.3/B: a single object that keeps what the CrazyGames probe pages reported (no user data).
export class ProbeLog extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, entry TEXT NOT NULL)');
  }

  add(entry) {
    this.sql.exec('INSERT INTO probe (at, entry) VALUES (?, ?)', Date.now(), JSON.stringify(entry));
    this.sql.exec('DELETE FROM probe WHERE id <= (SELECT MAX(id) FROM probe) - ?', MAX_PROBES);
  }

  list() {
    return this.sql
      .exec('SELECT id, at, entry FROM probe ORDER BY id DESC LIMIT 200')
      .toArray()
      .map((r) => ({ id: r.id, at: new Date(r.at).toISOString(), ...JSON.parse(r.entry) }));
  }
}
