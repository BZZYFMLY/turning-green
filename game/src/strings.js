// Text lookup for the current language. The texts themselves live in src/i18n/texts.js.
// `S.key` always answers in the language chosen in the settings (default: the browser's language),
// falling back to English for anything not translated. Screens rebuild when the language changes.
import { TEXTS } from './i18n/texts.js';
import { settings } from './state/settingsStore.js';
import { DEF } from './config/buildings.js';
import { PRODUCT } from './config/products.js';

const pick = (k) => TEXTS[settings.get('language')]?.[k] ?? TEXTS.en[k];

/** @type {typeof TEXTS.en} */
export const S = new Proxy({}, {
  get: (_t, k) => {
    const v = pick(k);
    const fb = TEXTS.en[k];
    // Nested groups: fill untranslated entries from English.
    return v && fb && typeof v === 'object' && !Array.isArray(v) ? new Proxy(v, { get: (o, kk) => o[kk] ?? fb[kk] }) : v;
  },
});

/** Building name in the current language. */
export const nameOf = (slug) => pick('buildings')?.[slug]?.name ?? DEF[slug]?.name ?? slug;
/** Building effect text in the current language ('' if none). */
export const effectOf = (slug) => pick('buildings')?.[slug]?.effect ?? DEF[slug]?.effect ?? '';
export const productName = (key) => pick('products')?.[key] ?? PRODUCT[key]?.name ?? key;
export const categoryName = (c) => pick('categories')?.[c] ?? c;
/** Logic reason codes (e.g. 'noMoney') to text. */
export const reasonText = (code) => S.reasons[code] ?? code;
