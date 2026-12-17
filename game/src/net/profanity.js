// @ts-check
// Two-language (English and Hungarian) profanity filter (spec/multiplayer.md#közösség): a player name or a cloud save
// name with a vulgar word cannot be chosen, and the room chat shows such words starred. Client-side only: it keeps
// ordinary players from offending each other, it is not a security boundary.
// How a word is checked:
// - normalised first: lower case, no accents, common letter swaps undone (0 → o, 4 → a, $ → s …), a repeated letter
//   kept once, so "F4ckk", "kúúrva" and "SZAAAR" are caught (so a stem is written with single letters: "pusy", "seg");
// - a STEM is found anywhere in the word, so inflected and compound forms are caught too ("kibaszott", "faszfej",
//   "szarság", "motherfucker"), except where it lies inside an ordinary word of ALLOWED ("császár", "szarvas",
//   "cocktail", "knight");
// - a WHOLE stem is short or common inside ordinary words, so it counts only as a whole word with one of its endings
//   ("seggfej" and "seggben" but not "egység"; "tits" but not "title");
// - letters written apart are read together: "k u r v a", "f.u.c.k" (three or more single letters in a row).
// - a whole-word list (net/badWords.js, from CrazyGames' list, 2026-12-17; every build): whole words only;
// - "ass" is read before a repeated letter is dropped (normalised it would be "as").
// Names of peoples and mild words are not on the lists: they would block ordinary sentences.

import { BAD_WORDS } from './badWords.js';

const ascii = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Found anywhere in a word. */
const STEMS = [
  // English
  'fuck', 'fuk', 'fck', 'fvck', 'phuck', 'motherf', 'shit', 'cunt', 'dick', 'cock', 'pussy', 'bitch', 'whore', 'slut',
  'bastard', 'asshole', 'arsehole', 'wank', 'twat', 'prick', 'nigg', 'retard', 'rape', 'hitler', 'porn',
  'penis', 'vagina', 'bollock', 'jerkoff', 'dildo', 'tranny', 'skank', 'molest', 'pedo', 'cumshot', 'blowjob',
  // Hungarian
  'kurv', 'geci', 'fasz', 'pina', 'picsa', 'picsá', 'punci', 'buzi', 'szar', 'basz', 'bazd', 'bazm', 'köcsög', 'csicska',
  'ribanc', 'lotyó', 'ringyó', 'leszop', 'húgy', 'buzeráns', 'faszkalap',
];

/** Only as a whole word, with one of its endings ('' is the bare word). */
const WHOLE = /** @type {Record<string, string[]>} */ ({
  segg: ['', 'fej', 'fejek', 'fejet', 'fejű', 'lyuk', 'be', 'ben', 'edbe', 'embe', 'ébe', 'eden', 'ére', 'ből', 'nyaló', 'arc'],
  fag: ['', 's'],   // "faggot" would be the Hungarian "fagott" (bassoon) once normalised
  tits: [''], titty: [''], titties: [''],
  cum: ['', 's', 'ming'],
  spic: ['', 's'],
  piss: ['', 'ed', 'es', 'ing', 'er'],
  fos: ['om', 'od', 'sa', 'os', 't', 'ul', 'ik'],
  pöcs: ['', 'öm', 'öd', 'e', 'ök'],
  // Inside words these are ordinary too often ("gimnázium", "Ignazio"; "szoprán", "szoba"), so only whole words.
  nazi: ['', 's', 'k', 'kat', 'zmus', 'zmust', 'sta', 'sták'],
  neonazi: ['', 's', 'k', 'kat'],
  szop: ['', 'ik', 'd', 'ja', 'jad', 'jon', 'jál', 'ott', 'tam', 'tál', 'tad', 'ni', 'ás', 'ós', 'ok', 'unk', 'nak', 'hat'],
});

/**
 * Ordinary words that contain a stem ("császár" has "szar", "spenót" nothing, "cocktail" has "cock" …). The stem is
 * allowed where it lies inside one of these, wherever they are in the word ("császárok", "felszárad").
 */
const ALLOWED = [
  // szar
  'császár', 'huszár', 'szarv', 'szarka', 'szaru', 'szardínia', 'szarajevó', 'szarmata', 'bazár', 'kaszárnya', 'faszén',
  'szárny', 'száraz', 'szárad', 'szárít', 'származ', 'szárazság', 'eszár', 'pusztaszer', 'szarvas',
  // pina, picsa, szop, fasz, basz, buzi, kurv
  'spinát', 'piñata', 'pinata', 'opinál', 'szoptat', 'szopogat', 'baszk', 'buzgó', 'buzog', 'buzgal',
  // English: dick, cock, prick, rape, nigg, pedo, shit, cunt, fuk
  'dickens', 'dickins', 'benedick', 'cocktail', 'cockpit', 'cockroach', 'peacock', 'hancock', 'hitchcock', 'cockatoo',
  'woodcock', 'shuttlecock', 'prickle', 'prickly', 'grape', 'drape', 'scrape', 'parapet', 'trapez', 'rapeseed',
  'therapist', 'pedometer', 'torpedo', 'encyclopedia', 'shiitake', 'scunthorpe', 'fukar', 'snigger', 'penistone', 'night', 'nigel', 'nigeria', 'speedo', 'swank',
  // wood ("fa") compounds, music, places and technical words
  'faszerkezet', 'faszerszám', 'faszállít', 'faszobor', 'faszobr', 'faszék', 'faszekrény', 'basszus', 'basszista', 'pinakotéka',
  // nigg (normalised "nig"), tranny ("trany"): Hungarian words
  'nigény', 'ugyanígy', 'aránya', 'iránya', 'hátránya',
  'tiszar', 'wankel', 'babcock', 'stopcock', 'cockney', 'retardant', 'pedolog',
].map(ascii);

const SWAPS = /** @type {Record<string, string>} */ ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '€': 'e' });

/** Lower case, accents removed, letter swaps undone, a repeated letter kept once. @param {string} text */
export function normalize(text) {
  return ascii(String(text).toLowerCase())
    .replace(/[0134578@$!€]/g, (ch) => SWAPS[ch] ?? ch)
    .replace(/(.)\1+/g, '$1');
}

const STEMS_N = [...new Set(STEMS.map(normalize))];
const WHOLE_N = Object.entries(WHOLE).map(([stem, ends]) => ({ stem: normalize(stem), ends: new Set(ends.map(normalize)) }));
const ALLOWED_N = [...new Set(ALLOWED.map(normalize))];

/** The letters at..at+len of the word lie inside an allowed word found in it. @param {string} w */
function allowedAt(w, at, len) {
  for (const a of ALLOWED_N) {
    for (let from = w.indexOf(a); from >= 0; from = w.indexOf(a, from + 1)) {
      if (from <= at && from + a.length >= at + len) return true;
    }
  }
  return false;
}

/** A normalised word (letters only) is vulgar. @param {string} w */
function vulgarWord(w) {
  if (!w) return false;
  if (BAD_WORDS.has(w)) return true;
  for (const { stem, ends } of WHOLE_N) if (w.startsWith(stem) && ends.has(w.slice(stem.length))) return true;
  for (const s of STEMS_N) {
    for (let at = w.indexOf(s); at >= 0; at = w.indexOf(s, at + 1)) if (!allowedAt(w, at, s.length)) return true;
  }
  return false;
}

/** Letters only, normalised. @param {string} t */
const letters = (t) => normalize(t).replace(/[^a-z]/g, '');

/** The words of a text as compared: single letters in a row (3 or more) are read together. @param {string} text */
function wordsOf(text) {
  const out = [];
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

/** "ass", "asses" (read before a repeated letter is dropped: normalised they are "as", "ases"). @param {string} text */
const rawVulgar = (text) => ascii(String(text).toLowerCase()).replace(/[0134578@$!€]/g, (ch) => SWAPS[ch] ?? ch)
  .split(/[^a-z]+/).some((w) => /^as{2,}(es|ez)?$/.test(w));

/** The text contains a vulgar word (a name: up to 4 words written together count too, "Kur Va"). @param {string} text */
export function isProfane(text) {
  const words = wordsOf(text);
  return rawVulgar(text) || words.some(vulgarWord) || (words.length > 1 && words.length <= 4 && vulgarWord(words.join('')));
}

/**
 * A player name as shown: "Name#1234" with the name part starred if it is vulgar (the tag stays). Names are checked
 * when chosen, but the rules cannot run this filter, so every name from the database is shown through this.
 * @param {string} text
 */
export function starHandle(text) {
  const s = String(text ?? '');
  const k = s.lastIndexOf('#');
  return k < 0 ? starProfanity(s) : starProfanity(s.slice(0, k)) + s.slice(k);
}

/**
 * The text with every vulgar word starred (for the chat), in English and Hungarian. Letters written apart
 * ("k u r v a", "f.u.c.k") are starred together. @param {string} text
 */
export function starProfanity(text) {
  const s = String(text);
  const tokens = [...s.matchAll(/\S+/g)].map((m) => ({ at: /** @type {number} */ (m.index), text: m[0] }));
  /** @type {Set<number>} */
  const bad = new Set();
  tokens.forEach((t, k) => { if (rawVulgar(t.text) || wordsOf(t.text).some(vulgarWord)) bad.add(k); });
  // Single letters separated by spaces: "k u r v a".
  for (let k = 0; k < tokens.length;) {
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
