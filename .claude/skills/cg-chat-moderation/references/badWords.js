// @ts-check
// The whole-word list of the profanity filter (profanity-filter.js), normalised (lower case, no accents, leetspeak
// undone, repeated letters once). This is a small starter set so the example runs; generate the real list from
// CrazyGames' word sheet with import-word-list.mjs, which overwrites this file.
// Whole words only: "ass" is caught, "assassin" is not.
export const BAD_WORDS = new Set([
  'arse', 'bolocks', 'bugery', 'butplug', 'choad', 'clit', 'cum', 'jizm', 'jiz', 'knob', 'muf', 'nazi', 'nob',
  'piss', 'pised', 'poon', 'queaf', 'scrotum', 'semen', 'smegma', 'spunk', 'tit', 'tits', 'titys', 'turd', 'vulva', 'wiener',
]);
