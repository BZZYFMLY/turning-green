// @ts-check
// The map seed of a new single-player game (spec/new-game.md#seed): a whole number in 0..SEED_MAX.

export const SEED_MAX = 2147483647;

/** A random seed in the range newGameState() uses. */
export const randomSeed = () => Math.floor(Math.random() * (SEED_MAX + 1));

/**
 * The seed typed or pasted into the field, or null if it is not a whole number in 0..SEED_MAX.
 * Spaces and thousands separators (, . ' _) are ignored; \s also covers non-breaking and narrow spaces.
 * @param {string} text
 */
export function parseSeed(text) {
  const t = String(text).replace(/[\s,.'_]/g, '');
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n <= SEED_MAX ? n : null;
}
