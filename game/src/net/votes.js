// @ts-check
// Speed and pause votes of a running room (session/timeline.js decides them; spec/multiplayer.md#idő-sebesség-szünet).
//   rooms/{code}/voteSeq        = { k, at }   the last vote's index and time (one vote at a time, VOTE_GAP_MS apart)
//   rooms/{code}/votes/{k}      = { by, kind, value, n, at }
//   rooms/{code}/ballots/{k}/{uid} = { yes, at }
// Proposing writes the three in one update, with the proposer's own yes ballot; database.rules.json checks the order,
// the gap and the deadline of the ballots.

/**
 * Proposes vote k. @param {import('./connection.js').Connection} net @param {string} code @param {number} k
 * @param {{ kind: 'speed' | 'pause', value: number | boolean, n: number }} v
 */
export function proposeVote(net, code, k, v) {
  const { D, db, uid } = net;
  const at = D.serverTimestamp();
  return D.update(D.ref(db, `rooms/${code}`), {
    voteSeq: { k, at },
    [`votes/${k}`]: { by: uid, kind: v.kind, value: v.value, n: v.n, at },
    [`ballots/${k}/${uid}`]: { yes: true, at },
  });
}

/** Votes on vote k (once). @param {import('./connection.js').Connection} net @param {string} code @param {number} k @param {boolean} yes */
export function castBallot(net, code, k, yes) {
  const { D, db, uid } = net;
  return D.set(D.ref(db, `rooms/${code}/ballots/${k}/${uid}`), { yes, at: D.serverTimestamp() });
}

// Elimination votes (session/timeline.js): every simulation stops at the tick where a company went out; the first
// browser there writes the vote, the players still in the race vote CONTINUE (yes) or END (no).
//   rooms/{code}/outs/{tick}            = { by, players: { uid: true }, n, at }   (created once)
//   rooms/{code}/outBallots/{tick}/{uid} = { yes, at }

/**
 * Opens the vote after the elimination at `tick` (a refusal means another browser opened it first).
 * @param {import('./connection.js').Connection} net @param {string} code @param {number} tick
 * @param {{ players: string[], n: number }} v
 */
export function proposeOut(net, code, tick, v) {
  const { D, db, uid } = net;
  return D.set(D.ref(db, `rooms/${code}/outs/${tick}`), {
    by: uid, players: Object.fromEntries(v.players.map((p) => [p, true])), n: v.n, at: D.serverTimestamp(),
  });
}

/** Votes on the elimination at `tick`: yes = CONTINUE. @param {import('./connection.js').Connection} net @param {string} code @param {number} tick @param {boolean} yes */
export function castOutBallot(net, code, tick, yes) {
  const { D, db, uid } = net;
  return D.set(D.ref(db, `rooms/${code}/outBallots/${tick}/${uid}`), { yes, at: D.serverTimestamp() });
}
