// @ts-check
// The level blocks of a world shared by every thread of the page (world.js blocks of 64 × 64 corners): the page and
// its route and view workers build the same world, so a block one of them computed is the same for all, and the
// others read it instead of computing it again. A SharedArrayBuffer: the page must be cross-origin isolated
// (vite.config.js sends the COOP / COEP headers); without it every thread keeps its own blocks, as before.
// Layout: a state per block (Int32: 0 not yet, 1 being computed, 2 ready), then the blocks' levels (Int16 × 4096 each).
// A worker that finds a block being computed by another waits for it (Atomics.wait) instead of computing it too: the
// route workers all start at the camera, so they would otherwise compute the same blocks at the same time.

const BLOCK = 64, MARGIN = 6;   // MARGIN: blocks around the playing area too (the road searches' boxes reach out)
const WAIT_MS = 5000;           // a computing thread that never finishes: after this the waiting one computes it itself
// only a worker may block on Atomics.wait (the page's main thread computes a block in progress itself)
// @ts-ignore: the worker scope's type is not in the game's DOM lib
const CAN_WAIT = typeof WorkerGlobalScope !== 'undefined';

/**
 * A new store for the playing area (cells), or null if the page cannot share memory.
 * @param {{ i0: number, j0: number, i1: number, j1: number }} area
 * @returns {{ sab: SharedArrayBuffer, bi0: number, bj0: number, ni: number, nj: number } | null}
 */
export function createSharedLevels(area) {
  if (typeof SharedArrayBuffer === 'undefined' || !globalThis.crossOriginIsolated) return null;
  const bi0 = Math.floor(area.i0 / BLOCK) - MARGIN, bj0 = Math.floor(area.j0 / BLOCK) - MARGIN;
  const ni = Math.floor(area.i1 / BLOCK) + MARGIN - bi0 + 1, nj = Math.floor(area.j1 / BLOCK) + MARGIN - bj0 + 1;
  const bytes = ni * nj * (4 + BLOCK * BLOCK * 2);
  if (bytes > 512 * 1024 * 1024) return null;
  return { sab: new SharedArrayBuffer(bytes), bi0, bj0, ni, nj };
}

/**
 * The store's views (in any thread).
 * @param {{ sab: SharedArrayBuffer, bi0: number, bj0: number, ni: number, nj: number }} d
 */
export function attachSharedLevels(d) {
  const n = d.ni * d.nj;
  const state = new Int32Array(d.sab, 0, n), levels = new Int16Array(d.sab, n * 4, n * BLOCK * BLOCK);
  const index = (bi, bj) => {
    const a = bi - d.bi0, b = bj - d.bj0;
    return a < 0 || b < 0 || a >= d.ni || b >= d.nj ? -1 : a * d.nj + b;
  };
  return {
    /**
     * A ready block's levels; or null, and then the caller computes it and puts it (a block nobody computes yet is
     * claimed by the caller; one another worker computes is waited for).
     * @returns {Int16Array | null}
     */
    get(bi, bj) {
      const k = index(bi, bj);
      if (k < 0) return null;
      for (;;) {
        const st = Atomics.load(state, k);
        if (st === 2) return levels.subarray(k * BLOCK * BLOCK, (k + 1) * BLOCK * BLOCK);
        if (st === 0) { if (Atomics.compareExchange(state, k, 0, 1) === 0) return null; continue; }
        if (!CAN_WAIT || Atomics.wait(state, k, 1, WAIT_MS) === 'timed-out') return null;
      }
    },
    /** A computed block, for the others (the levels first, then the state: a reader never sees half a block). */
    put(bi, bj, arr) {
      const k = index(bi, bj);
      if (k < 0 || Atomics.load(state, k) === 2) return;
      levels.set(arr, k * BLOCK * BLOCK);
      Atomics.store(state, k, 2);
      Atomics.notify(state, k);
    },
  };
}

/** @typedef {ReturnType<typeof attachSharedLevels>} SharedLevels */
