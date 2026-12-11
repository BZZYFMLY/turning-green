// @ts-check
// Profanity filter (spec/multiplayer.md#közösség): a player name with a vulgar word cannot be chosen, and the chat
// (phase 7) shows such words starred. Client-side only: it keeps ordinary players from offending each other, it is
// not a security boundary. The text is normalised first (lower case, no accents, common letter swaps such as 0 → o,
// 4 → a, $ → s, repeated letters once), so "F4ckk" or "kúúrva" are caught too.
// The list is short on purpose: whole stems of the commonest English and Hungarian vulgar words; extend it here.

const STEMS = [
  // English
  'fuck', 'fuk', 'shit', 'cunt', 'dick', 'cock', 'pussy', 'bitch', 'whore', 'slut', 'bastard', 'asshole', 'arsehole',
  'wank', 'twat', 'prick', 'nigg', 'nigga', 'fag', 'retard', 'rape', 'nazi', 'hitler', 'porn', 'penis', 'vagina',
  // Hungarian
  'kurva', 'kurv', 'geci', 'fasz', 'pina', 'picsa', 'buzi', 'szar', 'szaros', 'baszd', 'basz', 'bazdmeg', 'bazmeg', 'basza', 'baszo',
  'kocsog', 'csicska', 'segg', 'ribanc', 'lotyo', 'kutyaszar', 'faszfej',
];
/** Stems that are also parts of ordinary words: only as a whole word ("szar" but not "szarvas", "pina" but not "spinat"). */
const WHOLE_WORD = new Set(['szar', 'pina', 'segg', 'fag', 'dick', 'cock', 'prick', 'rape', 'porn', 'fuk', 'nazi', 'basz']);

const SWAPS = /** @type {Record<string, string>} */ ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' });

/** Lower case, accents removed, letter swaps undone, a repeated letter kept once. @param {string} text */
export function normalize(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[0134578@$!]/g, (ch) => SWAPS[ch] ?? ch)
    .replace(/(.)\1+/g, '$1');
}

/** The stems as the text is compared: normalised the same way. */
const NORMAL = STEMS.map((stem) => ({ stem: normalize(stem), whole: WHOLE_WORD.has(stem) }));

/** The text contains a vulgar word. @param {string} text */
export function isProfane(text) {
  const words = normalize(text).split(/[^a-z]+/).filter(Boolean);
  const joined = words.join('');
  return NORMAL.some(({ stem, whole }) => (whole ? words.includes(stem) || words.includes(`${stem}s`) : joined.includes(stem)));
}

/** The text with every vulgar word starred (for the chat). @param {string} text */
export function starProfanity(text) {
  return String(text).replace(/[^\s]+/g, (word) => (isProfane(word) ? '*'.repeat(word.length) : word));
}
