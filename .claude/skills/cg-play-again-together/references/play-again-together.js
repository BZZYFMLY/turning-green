// @ts-check
// "Play again together" after a round, backend-neutral. The finished room gets a `next` field once: the code of the
// new lobby. `store` is a small adapter over your backend:
//   get(path)                 → the value or null
//   setIfAbsent(path, value)  → true if written, false if a value was already there (must be atomic:
//                               a transaction, a conditional write, or a server endpoint)
//   watch(path, fn)           → calls fn(value) on every change, returns an unsubscribe function
// The server (or your database's access rules) must enforce for rooms/<code>/next:
//   - it can be written only once (no value yet);
//   - only by a player of that room, and only after the round ended;
//   - the value is a lobby that this same player has just created (its creator is the writer, its state is lobby).
// createRoom / joinRoom / leaveRoom are your own room functions; report the new lobby to CrazyGames like any room.

/**
 * The first player to press PLAY AGAIN TOGETHER creates the new lobby (same size and visibility, a new seed) and
 * writes it into `next`; everyone else joins it. Returns the new lobby's code.
 * @param {{ get: (p: string) => Promise<any>, setIfAbsent: (p: string, v: any) => Promise<boolean> }} store
 * @param {string} code the finished room
 * @param {{ createRoom: (o: object) => Promise<string>, joinRoom: (c: string) => Promise<void>, leaveRoom: (c: string) => Promise<void> }} rooms
 */
export async function playAgain(store, code, { createRoom, joinRoom, leaveRoom }) {
  const existing = await store.get(`rooms/${code}/next`);
  if (typeof existing === 'string') { await joinRoom(existing); return existing; }
  const meta = await store.get(`rooms/${code}/meta`);
  const fresh = await createRoom({ visibility: meta.visibility, maxPlayers: meta.maxPlayers, seed: (Math.random() * 2 ** 31) | 0 });
  if (await store.setIfAbsent(`rooms/${code}/next`, fresh)) return fresh;
  await leaveRoom(fresh);        // another player was first: drop our lobby, meet in theirs
  const winner = await store.get(`rooms/${code}/next`);
  await joinRoom(winner);
  return winner;
}

/**
 * On the scoreboard: everyone still there follows `next` and moves to the new lobby automatically.
 * @param {{ watch: (p: string, fn: (v: any) => void) => () => void }} store @param {string} code
 * @param {(next: string) => void} go @returns {() => void} stop following
 */
export function followNext(store, code, go) {
  return store.watch(`rooms/${code}/next`, (v) => { if (typeof v === 'string') go(v); });
}

// Example adapter for an in-memory store (tests); a real one wraps your database client or HTTP API.
export function memoryStore() {
  /** @type {Map<string, any>} */
  const data = new Map();
  /** @type {Map<string, Set<(v: any) => void>>} */
  const watchers = new Map();
  const notify = (/** @type {string} */ p) => { for (const fn of watchers.get(p) ?? []) fn(data.get(p) ?? null); };
  return {
    data,
    async get(/** @type {string} */ p) { return data.get(p) ?? null; },
    async set(/** @type {string} */ p, /** @type {any} */ v) { data.set(p, v); notify(p); },
    async setIfAbsent(/** @type {string} */ p, /** @type {any} */ v) { if (data.has(p)) return false; data.set(p, v); notify(p); return true; },
    watch(/** @type {string} */ p, /** @type {(v: any) => void} */ fn) {
      if (!watchers.has(p)) watchers.set(p, new Set());
      watchers.get(p)?.add(fn);
      return () => watchers.get(p)?.delete(fn);
    },
  };
}
