// @ts-check
// Cloud saves of a Google account (spec/new-game.md#felhős-mentések-belépve): at most 10 named single-player saves.
//   saves/{uid}/{id}      = { name, day, money, co2, seed, worldSize?, mapVersion?, savedAt }   the list (small, read
//                           whole); a save of the flat map has no mapVersion (shown as an old map without loading it)
//   saveStates/{uid}/{id} = the GameState as JSON text                 read only when the save is loaded
// The ids are the ten places s0…s9, so the rules hold the limit. The state is stored as text, because the database
// would drop empty objects and turn arrays with gaps into objects.
import { WORLD_SIZES } from '../config/worldSizes.js';
import { migrateState } from '../sim/simulation.js';
import { isProfane } from './profanity.js';

export const MAX_CLOUD_SAVES = 10;
export const SAVE_NAME_MAX = 40;
const IDS = Array.from({ length: MAX_CLOUD_SAVES }, (_, k) => `s${k}`);

/** @typedef {{ id: string, name: string, day: number, money: number, co2: number, seed: number | null, worldSize: string | null,
 *   mapVersion: number | null, savedAt: number }} CloudSave */
/** @typedef {{ day: number, money: number, co2: number }} SaveInfo the list data of a game (GameSession.saveInfo) */

export class CloudSaveError extends Error {
  /** @param {'name' | 'profane' | 'full' | 'missing' | 'failed'} code */
  constructor(code) { super(code); this.code = code; }
}

/** What is wrong with a save name: 'name' (empty or too long), 'profane', or null. */
export function saveNameProblem(name) {
  const n = String(name ?? '').trim();
  if (!n || n.length > SAVE_NAME_MAX) return 'name';
  if (isProfane(n)) return 'profane';
  return null;
}

/**
 * Follows the account's saves, newest first. null: the list could not be read.
 * @param {import("./connection.js").Connection} net @param {(saves: CloudSave[] | null) => void} fn
 * @returns {() => void} stop following
 */
export function watchCloudSaves(net, fn) {
  const { D, db, uid } = net;
  return D.onValue(D.ref(db, `saves/${uid}`), (snap) => {
    const v = snap.val() ?? {};
    const list = Object.entries(v)
      .filter(([id, s]) => IDS.includes(id) && s && typeof s.name === 'string')
      .map(([id, s]) => ({ id, name: s.name, day: s.day ?? 0, money: s.money ?? 0, co2: s.co2 ?? 0, seed: Number.isInteger(s.seed) ? s.seed : null,
        worldSize: typeof s.worldSize === 'string' ? s.worldSize : null, mapVersion: Number.isInteger(s.mapVersion) ? s.mapVersion : null, savedAt: s.savedAt ?? 0 }));
    list.sort((a, b) => b.savedAt - a.savedAt);
    fn(list);
  }, () => fn(null));
}

/**
 * Writes a save: into place `id` (overwrite) or, with id null, into the first free place.
 * @param {import("./connection.js").Connection} net @param {string | null} id @param {string} name
 * @param {any} state the GameState (Simulation.snapshot) @param {SaveInfo} info
 * @returns {Promise<string>} the id written
 */
export async function writeCloudSave(net, id, name, state, info) {
  const problem = saveNameProblem(name);
  if (problem) throw new CloudSaveError(problem);
  const { D, db, uid } = net;
  if (id === null) {
    const used = (await D.get(D.ref(db, `saves/${uid}`))).val() ?? {};
    id = IDS.find((k) => !used[k]) ?? null;
    if (id === null) throw new CloudSaveError('full');
  }
  if (!IDS.includes(id)) throw new CloudSaveError('missing');
  const meta = {
    name: name.trim(), day: Math.max(0, Math.floor(info.day)), money: Math.floor(info.money), co2: Math.round(info.co2 * 100) / 100,
    seed: Number.isInteger(state?.seed) ? state.seed : null, savedAt: D.serverTimestamp(),
    ...(WORLD_SIZES[state?.worldSize] ? { worldSize: state.worldSize } : {}),
    ...(Number.isInteger(state?.mapVersion) && state.mapVersion >= 1 ? { mapVersion: state.mapVersion } : {}),
  };
  try {
    await D.update(D.ref(db), { [`saves/${uid}/${id}`]: meta, [`saveStates/${uid}/${id}`]: JSON.stringify(state) });
  } catch {
    throw new CloudSaveError('failed');
  }
  return id;
}

/**
 * The saved game, checked and brought up to date like a local save.
 * @param {import("./connection.js").Connection} net @param {string} id @returns {Promise<any>} GameState
 */
export async function loadCloudSave(net, id) {
  const { D, db, uid } = net;
  const text = (await D.get(D.ref(db, `saveStates/${uid}/${id}`))).val();
  if (typeof text !== 'string') throw new CloudSaveError('missing');
  return migrateState(JSON.parse(text));
}

/** @param {import("./connection.js").Connection} net @param {string} id */
export async function removeCloudSave(net, id) {
  const { D, db, uid } = net;
  await D.update(D.ref(db), { [`saves/${uid}/${id}`]: null, [`saveStates/${uid}/${id}`]: null });
}

/**
 * @typedef {{ uid: string | null, net: import("./connection.js").Connection | null, saves: CloudSave[] | null | undefined }} CloudView
 *   uid null: signed out; saves undefined: loading, null: not available
 */

/**
 * Follows the signed-in account's cloud saves for a screen (only call it when Firebase is set).
 * @param {(view: CloudView) => void} fn @returns {() => void} stop following
 */
export function followCloudSaves(fn) {
  /** @type {CloudView} */
  let view = { uid: null, net: null, saves: undefined };
  let offSaves = null;
  let stopped = false;
  const set = (v) => { view = { ...view, ...v }; if (!stopped) fn(view); };
  let offAccount = () => {};
  import('./connection.js').then(({ watchAccount, connect }) => {
    if (stopped) return;
    offAccount = watchAccount((a) => {
      // A guest has no cloud saves (spec/multiplayer.md#áttekintés): as signed out here.
      if (a.guest) a = { ...a, uid: null };
      if (a.uid === view.uid && view.saves !== undefined) return;
      offSaves?.();
      offSaves = null;
      if (!a.uid) { set({ uid: null, net: null, saves: undefined }); return; }
      const uid = a.uid;
      set({ uid, net: null, saves: undefined });
      connect().then((net) => {
        if (stopped || view.uid !== uid) return;
        offSaves = watchCloudSaves(net, (saves) => set({ net, saves }));
      }).catch(() => { if (view.uid === uid) set({ saves: null }); });
    });
  });
  return () => { stopped = true; offSaves?.(); offAccount(); };
}
