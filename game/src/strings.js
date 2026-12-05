// @ts-check
// Text lookup for the current language. The texts themselves live in src/i18n/texts.js.
// `S.key` always answers in the language chosen in the settings (default: the browser's language),
// falling back to English for anything not translated. Screens rebuild when the language changes.
import { TEXTS } from './i18n/texts.js';
import { settings } from './state/settingsStore.js';

const pick = (k) => TEXTS[settings.get('language')]?.[k] ?? TEXTS.en[k];

/** Nested groups of a language with untranslated entries filled from English, made once per group. */
const groups = new Map();
function group(lang, k, v, fb) {
  const key = `${lang}:${String(k)}`;
  let g = groups.get(key);
  if (!g) { g = new Proxy(v, { get: (o, kk) => o[kk] ?? fb[kk] }); groups.set(key, g); }
  return g;
}

/** @type {typeof TEXTS.en} */
export const S = new Proxy(/** @type {typeof TEXTS.en} */ ({}), {
  get: (_t, k) => {
    const lang = settings.get('language');
    const v = pick(k);
    const fb = TEXTS.en[k];
    return v && fb && typeof v === 'object' && !Array.isArray(v) ? group(lang, k, v, fb) : v;
  },
});

/** Building name in the current language. */
export const nameOf = (slug) => pick('buildings')?.[slug]?.name ?? TEXTS.en.buildings[slug]?.name ?? slug;
/** Building effect text in the current language ('' if none). */
export const effectOf = (slug) => pick('buildings')?.[slug]?.effect ?? TEXTS.en.buildings[slug]?.effect ?? '';
export const productName = (key) => pick('products')?.[key] ?? TEXTS.en.products[key] ?? key;
export const categoryName = (c) => pick('categories')?.[c] ?? c;
/** Logic reason codes (e.g. 'noMoney') to text. */
export const reasonText = (code) => S.reasons[code] ?? code;
