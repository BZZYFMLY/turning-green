// @ts-check
// Friends (spec/multiplayer.md#közösség, plans/multiplayer-plan-firebase-only.md 5.3), without a server:
//   friendRequests/{to}/{from} = { at }      a request; the sender writes it, the receiver reads and removes it
//   friends/{a}/{b}            = { since }   both sides, written at once by the one who accepts a pending request
//   blocks/{me}/{them}         = true        a blocked player cannot send requests; blocking ends the friendship
//   status/{uid}               = { state, at }  online / lobby / game (connection.js), readable by friends only
// Names, colours and pictures are read from the players' profiles, so a renamed friend shows the new name.
import { handleKey } from './profile.js';

/** @typedef {import('./connection.js').Connection} Connection */
/** @typedef {import('./connection.js').Profile} Profile */
/** @typedef {'online' | 'lobby' | 'game' | 'offline'} FriendState */
/**
 * @typedef {{ uid: string, profile: Profile | null, state: FriendState }} Friend
 * @typedef {{ uid: string, profile: Profile | null, at: number }} Request
 * @typedef {{ uid: string, profile: Profile | null }} Blocked
 * @typedef {{ friends: Friend[], requests: Request[], blocked: Blocked[] }} FriendsData
 */

export class FriendError extends Error {
  /** @param {'format' | 'notFound' | 'self' | 'already' | 'youBlocked' | 'refused' | 'failed'} code */
  constructor(code) { super(code); this.code = code; }
}

/** "Name#1234" → { name, tag }, or null. @param {string} text */
export function parseHandle(text) {
  const m = String(text ?? '').trim().match(/^(.{3,16})#([0-9]{4})$/);
  return m ? { name: m[1].trim(), tag: m[2] } : null;
}

/**
 * Sends a friend request to name#tag. If that player already asked us, the request is accepted instead.
 * @param {Connection} net @param {string} text @returns {Promise<'sent' | 'accepted'>}
 */
export async function sendFriendRequest(net, text) {
  const { D, db, uid } = net;
  const h = parseHandle(text);
  if (!h) throw new FriendError('format');
  const them = (await D.get(D.ref(db, `handles/${handleKey(h.name, h.tag)}`))).val();
  if (typeof them !== 'string') throw new FriendError('notFound');
  if (them === uid) throw new FriendError('self');
  if ((await D.get(D.ref(db, `friends/${uid}/${them}`))).exists()) throw new FriendError('already');
  if ((await D.get(D.ref(db, `blocks/${uid}/${them}`))).exists()) throw new FriendError('youBlocked');
  if ((await D.get(D.ref(db, `friendRequests/${uid}/${them}`))).exists()) { await acceptFriend(net, them); return 'accepted'; }
  try {
    await D.set(D.ref(db, `friendRequests/${them}/${uid}`), { at: D.serverTimestamp() });
  } catch {
    throw new FriendError('refused');   // blocked by them (the rules do not tell which)
  }
  return 'sent';
}

/** Accepts the pending request of `them`: both sides of the friendship at once. @param {Connection} net @param {string} them */
export async function acceptFriend(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), {
    [`friends/${uid}/${them}`]: { since: D.serverTimestamp() },
    [`friends/${them}/${uid}`]: { since: D.serverTimestamp() },
    [`friendRequests/${uid}/${them}`]: null,
    [`friendRequests/${them}/${uid}`]: null,
  });
}

/** @param {Connection} net @param {string} them */
export async function declineFriend(net, them) {
  const { D, db, uid } = net;
  await D.set(D.ref(db, `friendRequests/${uid}/${them}`), null);
}

/** Ends the friendship on both sides. @param {Connection} net @param {string} them */
export async function removeFriend(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), { [`friends/${uid}/${them}`]: null, [`friends/${them}/${uid}`]: null });
}

/** Blocks a player: no more requests from them; the friendship and the requests end. @param {Connection} net @param {string} them */
export async function blockPlayer(net, them) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), {
    [`blocks/${uid}/${them}`]: true,
    [`friends/${uid}/${them}`]: null,
    [`friends/${them}/${uid}`]: null,
    [`friendRequests/${uid}/${them}`]: null,
    [`friendRequests/${them}/${uid}`]: null,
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
 * Follows the friends (with their profiles and states), the requests received and the blocked players.
 * @param {Connection} net @param {(data: FriendsData) => void} fn @returns {() => void} stop
 */
export function watchFriends(net, fn) {
  const { D, db, uid } = net;
  /** @type {Record<string, any> | null} */
  let friends = null, requests = null, blocks = null;
  /** @type {Map<string, { off: () => void, val: Profile | null }>} */
  const profiles = new Map();
  /** @type {Map<string, { off: () => void, val: FriendState }>} */
  const states = new Map();
  let stopped = false;

  const emit = () => {
    if (stopped || !friends || !requests || !blocks) return;
    const prof = (id) => profiles.get(id)?.val ?? null;
    const name = (id) => (prof(id)?.name ?? '').toLowerCase();
    fn({
      friends: Object.keys(friends).map((id) => ({ uid: id, profile: prof(id), state: states.get(id)?.val ?? 'offline' }))
        .sort((a, b) => ORDER[a.state] - ORDER[b.state] || name(a.uid).localeCompare(name(b.uid))),
      requests: Object.entries(requests).map(([id, r]) => ({ uid: id, profile: prof(id), at: Number(r?.at) || 0 }))
        .sort((a, b) => b.at - a.at),
      blocked: Object.keys(blocks).map((id) => ({ uid: id, profile: prof(id) })).sort((a, b) => name(a.uid).localeCompare(name(b.uid))),
    });
  };
  const sync = () => {
    if (!friends || !requests || !blocks) return;
    const people = new Set([...Object.keys(friends), ...Object.keys(requests), ...Object.keys(blocks)]);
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
      /** @type {{ off: () => void, val: FriendState }} */
      const entry = { off: () => {}, val: 'offline' };
      states.set(id, entry);
      entry.off = D.onValue(D.ref(db, `status/${id}`), (s) => {
        const v = s.val()?.state;
        entry.val = STATES.includes(v) ? v : 'offline';
        emit();
      }, () => { entry.val = 'offline'; emit(); });
    }
    emit();
  };
  const offs = [
    D.onValue(D.ref(db, `friends/${uid}`), (s) => { friends = s.val() ?? {}; sync(); }, () => { friends = {}; sync(); }),
    D.onValue(D.ref(db, `friendRequests/${uid}`), (s) => { requests = s.val() ?? {}; sync(); }, () => { requests = {}; sync(); }),
    D.onValue(D.ref(db, `blocks/${uid}`), (s) => { blocks = s.val() ?? {}; sync(); }, () => { blocks = {}; sync(); }),
  ];
  return () => {
    stopped = true;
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
