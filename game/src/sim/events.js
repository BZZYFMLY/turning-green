// @ts-check
// A tiny event emitter without dependencies (the logic runs in Node too). Listeners subscribe by name, and
// only the names given to the constructor are accepted, so a typo fails loudly instead of never firing.

/**
 * @template {string} N
 */
export class Emitter {
  /** @param {readonly N[]} names the events this emitter can send */
  constructor(names) {
    /** @type {Map<string, Set<(e: any) => void>>} */
    this.listeners = new Map(names.map((n) => [n, new Set()]));
  }

  /**
   * Subscribes to one or more events. The listener gets `{ type, ...data }`.
   * @param {N | N[]} types
   * @param {(e: { type: N, [k: string]: any }) => void} fn
   * @returns {() => void} unsubscribe
   */
  on(types, fn) {
    const list = Array.isArray(types) ? types : [types];
    const sets = list.map((t) => {
      const set = this.listeners.get(t);
      if (!set) throw new Error(`unknown event: ${t}`);
      return set;
    });
    for (const s of sets) s.add(fn);
    return () => { for (const s of sets) s.delete(fn); };
  }

  /** @param {N} type @param {object} [data] */
  emit(type, data = {}) {
    const set = this.listeners.get(type);
    if (!set) throw new Error(`unknown event: ${type}`);
    for (const fn of [...set]) fn({ type, ...data });
  }
}
