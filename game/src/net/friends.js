// @ts-check
// Friends (spec/multiplayer.md#közösség, plans/multiplayer-plan-firebase-only.md 5.3), without a server:
//   friendRequests/{to}/{from} = { at }      a request; the sender writes it, the receiver reads and removes it
//   sentRequests/{from}/{to}   = { at }      the sender's copy, written with the request, so the sender can list
//                                            and cancel its requests; whoever removes the request removes it too
//   friends/{a}/{b}            = { since }   both sides, written at once by the one who accepts a pending request
//   blocks/{me}/{them}         = true        a blocked player cannot send requests; blocking ends the friendship
//   requestAt/{uid}            = server time of the player's last request: at most one every REQUEST_GAP_MS (rules)
//   status/{uid}/{connection}  = { state, at }  online / lobby / game of each open page (connection.js), readable by
//                                            friends only; the friend's state is the highest of them
//   cgFriends/{me}/{them}      = CrazyGames username   the CrazyGames package (2026-12-17): the account's CrazyGames
//                                            friends (SDK listFriends), written by the account itself on every start; as
//                                            friends/, it lets them read the state and send lobby invites (the rules),
//                                            so a CrazyGames friend needs no friend request. In the CrazyGames
//                                            package these are the only friends: no name#tag requests there
// Names, colours and pictures are read from the players' profiles, so a renamed friend shows the new name.
import { handleKey } from './profile.js';
import { crazyGamesBuild, crazyFriends } from '../platform/crazyGames.js';
import { withTimeout, PRESENCE_TTL_MS, PRESENCE_BEAT_MS } from './connection.js';

/** @typedef {import('./connection.js').Connection} Connection */
/** @typedef {import('./connection.js').Profile} Profile */
/** @typedef {'online' | 'lobby' | 'game' | 'offline'} FriendState */
/**
 * @typedef {{ uid: string, profile: Profile | null, state: FriendState, own: boolean, cg: string | null }} Friend
 *   own: a friendship of the game (friends/); cg: the CrazyGames username of a CrazyGames friend (cgFriends/), else null
 * @typedef {{ uid: string, profile: Profile | null, at: number }} Request
 * @typedef {{ uid: string, profile: Profile | null }} Blocked
 * @typedef {{ friends: Friend[], requests: Request[], sent: Request[], blocked: Blocked[] }} FriendsData
 */

export class FriendError extends Error {
  /** @param {'format' | 'notFound' | 'self' | 'already' | 'youBlocked' | 'wait' | 'refused' | 'failed'} code */
  constructor(code) { super(code); this.code = code; }
}

/** Between two friend requests of a player (the rules hold it: requestAt/{uid}). */
export const REQUEST_GAP_MS = 5000;
/** When each account last sent a request from this browser (local time), to tell 'wait' without asking the server. */
const lastRequest = new Map();

/** "Name#1234" → { name, tag }, or null. @param {string} text */
export function parseHandle(text) {
  const m = String(text ?? '').trim().match(/^(.{3,16})#([0-9]{4})$/);
  return m ? { name: m[1].trim(), tag: m[2] } : null;
}

/** The database refused the write (a rule), not the network. @param {any} e */
const isDenied = (e) => /permission[_ ]denied/i.test(`${e?.code ?? ''} ${e?.message ?? ''}`);

/**
 * Sends a friend request to name#tag. If that player already asked us, the request is accepted instead.
 * FriendError 'refused': the rules refused it (the receiver blocked us; they do not tell which); 'failed': no answer
 * from the server (offline, timeout) or another error.
 * @param {Connection} net @param {string} text @returns {Promise<'sent' | 'accepted'>}
 */
export async function sendFriendRequest(net, text) {
  const { D, db, uid } = net;
  const h = parseHandle(text);
  if (!h) throw new FriendError('format');
  const read = (path) => withTimeout(D.get(D.ref(db, path))).catch(() => { throw new FriendError('failed'); });
  const them = (await read(`handles/${handleKey(h.name, h.tag)}`)).val();
  if (typeof them !== 'string') throw new FriendError('notFound');
  if (them === uid) throw new FriendError('self');
  if ((await read(`friends/${uid}/${them}`)).exists()) throw new FriendError('already');
  if ((await read(`blocks/${uid}/${them}`)).exists()) throw new FriendError('youBlocked');
  if ((await read(`friendRequests/${uid}/${them}`)).exists()) {
    await withTimeout(acceptFriend(net, them)).catch(() => { throw new FriendError('failed'); });
    return 'accepted';
  }
  if (Date.now() - (lastRequest.get(uid) ?? -Infinity) < REQUEST_GAP_MS) throw new FriendError('wait');
  try {
    await withTimeout(D.update(D.ref(db), {
      [`friendRequests/${them}/${uid}`]: { at: D.serverTimestamp() },
      [`sentRequests/${uid}/${them}`]: { at: D.serverTimestamp() },
      [`requestAt/${uid}`]: D.serverTimestamp(),
    }));
    lastRequest.set(uid, Date.now());
  } catch (e) {
    throw new FriendError(isDenied(e) ? 'refused' : 'failed');
  }
  return 'sent';
}

/** Every request between the two players, both ways, with the senders' copies. @param {string} uid @param {string} them */
const noRequests = (uid, them) => ({
  [`friendRequests/${uid}/${them}`]: null,
  [`friendRequests/${them}/${uid}`]: null,
  [`sentRequests/${uid}/${them}`]: null,
  [`sentRequests/${them}/${uid}`]: null,
});

/** Accepts the pending request of `them`: both sides of the friendship at once. @param {Connection} net @param {string} them */
export async function acceptFriend(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), {
    [`friends/${uid}/${them}`]: { since: D.serverTimestamp() },
    [`friends/${them}/${uid}`]: { since: D.serverTimestamp() },
    ...noRequests(uid, them),
  });
}

/** @param {Connection} net @param {string} them */
export async function declineFriend(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), { [`friendRequests/${uid}/${them}`]: null, [`sentRequests/${them}/${uid}`]: null });
}

/** Takes back a request this player sent. @param {Connection} net @param {string} them */
export async function cancelFriendRequest(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), { [`friendRequests/${them}/${uid}`]: null, [`sentRequests/${uid}/${them}`]: null });
}

/** The room invites between the two players, both ways (only friends invite each other). @param {string} uid @param {string} them */
const noInvites = (uid, them) => ({ [`invites/${uid}/${them}`]: null, [`invites/${them}/${uid}`]: null });

/**
 * Ends the friendship on both sides, with the invites and any request left between them (a request left behind would
 * let the other side write the friendship back). @param {Connection} net @param {string} them
 */
export async function removeFriend(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), { [`friends/${uid}/${them}`]: null, [`friends/${them}/${uid}`]: null, ...noRequests(uid, them), ...noInvites(uid, them) });
}

/**
 * Blocks a player: no more requests from them, their chat messages are hidden (net/chat.js); the friendship, the
 * requests and the invites end. @param {Connection} net @param {string} them
 */
export async function blockPlayer(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), {
    [`blocks/${uid}/${them}`]: true,
    [`friends/${uid}/${them}`]: null,
    [`friends/${them}/${uid}`]: null,
    ...noRequests(uid, them),
    ...noInvites(uid, them),
  });
}

/** @param {Connection} net @param {string} them */
export async function unblockPlayer(net, them) {
  const { D, db, uid } = net;
  await D.set(D.ref(db, `blocks/${uid}/${them}`), null);
}

const STATES = ['online', 'lobby', 'game'];
const ORDER = { game: 0, lobby: 1, online: 2, offline: 3 };

/**
 * A player's state from status/{uid}: the highest of its open pages (in a game > in a lobby > online), offline
 * without any. Given the server time, an entry not refreshed within PRESENCE_TTL_MS is a page that is gone (its
 * removal on disconnect was missed) and does not count.
 * @param {any} value @param {number} [now] the server's clock in ms @returns {FriendState}
 */
export function presenceOf(value, now) {
  /** @type {FriendState} */
  let best = 'offline';
  for (const c of Object.values(value && typeof value === 'object' ? value : {})) {
    const st = c?.state;
    if (now !== undefined && !(Number(c?.at) >= now - PRESENCE_TTL_MS)) continue;
    if (STATES.includes(st) && ORDER[st] < ORDER[best]) best = st;
  }
  return best;
}

/** CrazyGames accounts whose friends were written in this page (once per account and page load). */
const cgSynced = new Set();

/**
 * The CrazyGames package, a CrazyGames account: writes the account's CrazyGames friends to cgFriends/{uid} (the
 * whole list, so a friendship ended on CrazyGames goes too). Once per page load; never throws.
 * @param {Connection} net
 */
export async function syncCrazyFriends(net) {
  if (!crazyGamesBuild || !net.uid.startsWith('cg-') || cgSynced.has(net.uid)) return;
  cgSynced.add(net.uid);
  const list = await crazyFriends();
  if (!list) { cgSynced.delete(net.uid); return; }
  /** @type {Record<string, string>} */
  const map = {};
  for (const f of list) {
    const id = `cg-${f.id}`;
    if (id !== net.uid && /^cg-[A-Za-z0-9_-]{4,64}$/.test(id)) map[id] = f.username.slice(0, 40);
  }
  try {
    await withTimeout(net.D.set(net.D.ref(net.db, `cgFriends/${net.uid}`), Object.keys(map).length ? map : null));
  } catch (e) {
    cgSynced.delete(net.uid);
    console.warn('[friends] the CrazyGames friends were not saved:', e?.code || e);
  }
}

/**
 * Follows the friends (with their profiles and states), the requests received and sent, and the blocked players.
 * In the CrazyGames package the CrazyGames friends (cgFriends/) are friends too.
 * @param {Connection} net @param {(data: FriendsData) => void} fn @returns {() => void} stop
 */
export function watchFriends(net, fn) {
  const { D, db, uid, serverNow } = net;
  /** @type {Record<string, any> | null} */
  let own = null, cg = null, requests = null, sent = null, blocks = null;
  /** @type {Record<string, any> | null} the game's friends and the CrazyGames friends (not blocked ones) */
  let friends = null;
  const merge = () => {
    if (!own || !cg) return;
    // The CrazyGames package uses the CrazyGames friends only (the game's own friend system is the Firebase build's).
    friends = crazyGamesBuild ? {} : { ...own };
    for (const id of Object.keys(cg)) if (!blocks?.[id]) friends[id] ??= true;
  };
  syncCrazyFriends(net);
  /** @type {Map<string, { off: () => void, val: Profile | null }>} */
  const profiles = new Map();
  /** @type {Map<string, { off: () => void, raw: any, val: FriendState }>} */
  const states = new Map();
  /** Recomputes a friend's state from its entries; true if it changed. */
  const judge = (entry) => {
    const val = presenceOf(entry.raw, serverNow());
    if (val === entry.val) return false;
    entry.val = val;
    return true;
  };
  let stopped = false;

  const emit = () => {
    if (stopped || !friends || !requests || !sent || !blocks) return;
    const prof = (id) => profiles.get(id)?.val ?? null;
    const name = (id) => (prof(id)?.name ?? '').toLowerCase();
    fn({
      friends: Object.keys(friends).map((id) => ({
        uid: id, profile: prof(id), state: states.get(id)?.val ?? 'offline', own: !!own?.[id],
        cg: typeof cg?.[id] === 'string' ? cg[id] : null,
      })).sort((a, b) => ORDER[a.state] - ORDER[b.state] || name(a.uid).localeCompare(name(b.uid))),
      requests: Object.entries(requests).map(([id, r]) => ({ uid: id, profile: prof(id), at: Number(r?.at) || 0 }))
        .sort((a, b) => b.at - a.at),
      // A copy left behind by an older client after the request was answered is not shown.
      sent: Object.entries(sent).filter(([id]) => !friends[id] && !blocks[id]).map(([id, r]) => ({ uid: id, profile: prof(id), at: Number(r?.at) || 0 }))
        .sort((a, b) => b.at - a.at),
      blocked: Object.keys(blocks).map((id) => ({ uid: id, profile: prof(id) })).sort((a, b) => name(a.uid).localeCompare(name(b.uid))),
    });
  };
  const sync = () => {
    if (!friends || !requests || !sent || !blocks) return;
    const people = new Set([...Object.keys(friends), ...Object.keys(requests), ...Object.keys(sent), ...Object.keys(blocks)]);
    for (const [id, p] of profiles) if (!people.has(id)) { p.off(); profiles.delete(id); }
    for (const id of people) {
      if (profiles.has(id)) continue;
      const entry = { off: () => {}, val: null };
      profiles.set(id, entry);
      entry.off = D.onValue(D.ref(db, `profiles/${id}`), (s) => {
        const v = s.val();
        entry.val = v && typeof v.name === 'string' && typeof v.tag === 'string' ? v : null;
        emit();
      }, () => {});
    }
    for (const [id, st] of states) if (!friends[id]) { st.off(); states.delete(id); }
    for (const id of Object.keys(friends)) {
      if (states.has(id)) continue;
      /** @type {{ off: () => void, raw: any, val: FriendState }} */
      const entry = { off: () => {}, raw: null, val: 'offline' };
      states.set(id, entry);
      entry.off = D.onValue(D.ref(db, `status/${id}`), (s) => {
        entry.raw = s.val();
        judge(entry);
        emit();
      }, () => { entry.raw = null; entry.val = 'offline'; emit(); });
    }
    emit();
  };
  const offs = [
    D.onValue(D.ref(db, `friends/${uid}`), (s) => { own = s.val() ?? {}; merge(); sync(); }, () => { own = {}; merge(); sync(); }),
    // Not in the Firebase build (no CrazyGames friends there): an empty list.
    crazyGamesBuild
      ? D.onValue(D.ref(db, `cgFriends/${uid}`), (s) => { cg = s.val() ?? {}; merge(); sync(); }, () => { cg = {}; merge(); sync(); })
      : (cg = {}, () => {}),
    D.onValue(D.ref(db, `friendRequests/${uid}`), (s) => { requests = s.val() ?? {}; sync(); }, () => { requests = {}; sync(); }),
    D.onValue(D.ref(db, `sentRequests/${uid}`), (s) => { sent = s.val() ?? {}; sync(); }, () => { sent = {}; sync(); }),
    D.onValue(D.ref(db, `blocks/${uid}`), (s) => { blocks = s.val() ?? {}; merge(); sync(); }, () => { blocks = {}; merge(); sync(); }),
  ];
  // A stale entry does not change by itself, so nothing would be heard of it: the states are judged again regularly.
  const ageing = setInterval(() => {
    let changed = false;
    for (const entry of states.values()) changed = judge(entry) || changed;
    if (changed) emit();
  }, PRESENCE_BEAT_MS / 2);
  return () => {
    stopped = true;
    clearInterval(ageing);
    offs.forEach((off) => off());
    for (const p of profiles.values()) p.off();
    for (const st of states.values()) st.off();
  };
}

/**
 * @typedef {{ uid: string | null, net: Connection | null, data: FriendsData | null }} FriendsView
 *   uid null: signed out; data null: loading
 */

/**
 * Follows the signed-in account's friends for a screen (only call it when Firebase is set).
 * @param {(view: FriendsView) => void} fn @returns {() => void} stop following
 */
export function followFriends(fn) {
  /** @type {FriendsView} */
  let view = { uid: null, net: null, data: null };
  let offData = null;
  let stopped = false;
  const set = (v) => { view = { ...view, ...v }; if (!stopped) fn(view); };
  let offAccount = () => {};
  import('./connection.js').then(({ watchAccount, connect }) => {
    if (stopped) return;
    offAccount = watchAccount((a) => {
      // A guest has no friends (spec/multiplayer.md#áttekintés): as signed out here.
      if (a.guest) a = { ...a, uid: null };
      if (a.uid === view.uid) return;
      offData?.();
      offData = null;
      set({ uid: a.uid, net: null, data: null });
      if (!a.uid) return;
      const uid = a.uid;
      connect().then((net) => {
        if (stopped || view.uid !== uid) return;
        set({ net });
        offData = watchFriends(net, (data) => set({ data }));
      }).catch(() => {});
    });
  });
  return () => { stopped = true; offData?.(); offAccount(); };
}
