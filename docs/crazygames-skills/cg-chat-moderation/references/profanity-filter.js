// @ts-check
// A client-side profanity filter for chat (star the words) and player names (refuse them). It keeps ordinary players
// from offending each other; it is not a security boundary.
// - Text is normalised: lower case, no accents, leetspeak undone (0→o, 4→a, $→s …), a repeated letter kept once.
// - STEMS are found anywhere in a word (inflections, compounds), except inside an ALLOWED ordinary word ("cocktail").
// - BAD_WORDS (e.g. imported from CrazyGames' word sheet, see cg-chat-moderation) match WHOLE words only:
//   "ass" yes, "assassin" no. Store them normalised.
// - Letters written apart ("f u c k", "f.u.c.k") are read together.
// Extend STEMS / ALLOWED for every language the game supports, and run all of the game's own texts through
// isProfane in a test: there must be no false positives.

import { BAD_WORDS } from './badWords.js';   // export const BAD_WORDS = new Set([...normalised words])

const ascii = (/** @type {string} */ s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const STEMS = ['fuck', 'fuk', 'fck', 'shit', 'cunt', 'dick', 'cock', 'pussy', 'bitch', 'whore', 'slut', 'bastard',
  'asshole', 'wank', 'twat', 'prick', 'nigg', 'retard', 'rape', 'porn', 'dildo', 'pedo', 'blowjob'];

const ALLOWED = ['dickens', 'cocktail', 'cockpit', 'peacock', 'hancock', 'hitchcock', 'prickle', 'grape', 'drape',
  'scrape', 'therapist', 'torpedo', 'encyclopedia', 'shiitake', 'scunthorpe', 'night', 'nigel', 'nigeria', 'speedo', 'swank'];

const SWAPS = /** @type {Record<string, string>} */ ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '€': 'e' });

/** @param {string} text */
export function normalize(text) {
  return ascii(String(text).toLowerCase()).replace(/[0134578@$!€]/g, (ch) => SWAPS[ch] ?? ch).replace(/(.)\1+/g, '$1');
}

const STEMS_N = [...new Set(STEMS.map(normalize))];
const ALLOWED_N = [...new Set(ALLOWED.map(normalize))];

/** The stem at `at` lies inside an allowed word. @param {string} w @param {number} at @param {number} len */
function allowedAt(w, at, len) {
  for (const a of ALLOWED_N) {
    for (let from = w.indexOf(a); from >= 0; from = w.indexOf(a, from + 1)) if (from <= at && from + a.length >= at + len) return true;
  }
  return false;
}

/** @param {string} w a normalised word, letters only */
function vulgarWord(w) {
  if (!w) return false;
  if (BAD_WORDS.has(w)) return true;
  for (const s of STEMS_N) for (let at = w.indexOf(s); at >= 0; at = w.indexOf(s, at + 1)) if (!allowedAt(w, at, s.length)) return true;
  return false;
}

/** "ass", "asses": checked before repeated letters are dropped (normalised they would be "as"). @param {string} text */
const rawVulgar = (text) => ascii(String(text).toLowerCase()).replace(/[0134578@$!€]/g, (ch) => SWAPS[ch] ?? ch)
  .split(/[^a-z]+/).some((w) => /^as{2,}(es)?$/.test(w));

/** Words as compared; 3+ single letters in a row are read as one word. @param {string} text */
function wordsOf(text) {
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  let run = [];
  const flush = () => { if (run.length >= 3) out.push(run.join('')); else out.push(...run); run = []; };
  for (const w of normalize(text).split(/[^a-z]+/).filter(Boolean)) {
    if (w.length === 1) { run.push(w); continue; }
    flush();
    out.push(w);
  }
  flush();
  return out;
}

/** For names: refuse when true (up to 4 words written together count too). @param {string} text */
export function isProfane(text) {
  const words = wordsOf(text);
  return rawVulgar(text) || words.some(vulgarWord) || (words.length > 1 && words.length <= 4 && vulgarWord(words.join('')));
}

/** For chat: every vulgar word starred. @param {string} text */
export function starProfanity(text) {
  const s = String(text);
  const tokens = [...s.matchAll(/\S+/g)].map((m) => ({ at: /** @type {number} */ (m.index), text: m[0] }));
  const letters = (/** @type {string} */ t) => normalize(t).replace(/[^a-z]/g, '');
  /** @type {Set<number>} */
  const bad = new Set();
  tokens.forEach((t, k) => { if (rawVulgar(t.text) || wordsOf(t.text).some(vulgarWord)) bad.add(k); });
  for (let k = 0; k < tokens.length;) {   // "f u c k"
    let end = k;
    while (end < tokens.length && letters(tokens[end].text).length === 1) end++;
    if (end - k >= 3 && vulgarWord(tokens.slice(k, end).map((t) => letters(t.text)).join(''))) for (let i = k; i < end; i++) bad.add(i);
    k = Math.max(end, k + 1);
  }
  if (!bad.size) return s;
  let out = '', last = 0;
  tokens.forEach((t, k) => {
    if (!bad.has(k)) return;
    out += s.slice(last, t.at) + '*'.repeat(t.text.length);
    last = t.at + t.text.length;
  });
  return out + s.slice(last);
}
