// @ts-check
// Products of the central stock (names are in src/i18n/texts.js). Source: spec/buildings-and-tech-tree.md (Alapárak; raised ~50% on 2026-12-05),
// spec/dashboard.md (Kördiagram colours), spec/economy.md (Termékek).

/**
 * @typedef {{ key: string, price: number, sellable: boolean, disposal?: boolean, storage: 'shared', space?: number, color: number, icon?: string }} Product
 *   space: storage places one unit takes (default 1); disposal: not sold but taken away for a fee (MARKET page)
 */

/** @type {Product[]} */
export const PRODUCTS = [
  { key: 'energy', price: 3, sellable: true, storage: 'shared', color: 0x4caf50, icon: 'energy' },
  { key: 'coal', price: 10, sellable: true, storage: 'shared', color: 0x5d4037, icon: 'coal' },
  { key: 'oil', price: 15, sellable: true, storage: 'shared', color: 0x8e1b2e, icon: 'oil' },
  { key: 'gas', price: 11, sellable: true, storage: 'shared', color: 0x9e9e9e, icon: 'gas' },
  { key: 'fuel', price: 30, sellable: true, storage: 'shared', color: 0xf2c230, icon: 'fuel' },
  { key: 'goods', price: 45, sellable: true, storage: 'shared', color: 0xf08a24, icon: 'goods' },
  // Sellable since 2026-12-06 (prices: javaslat). Burning the reactor fuel still pays more: 1 unit -> 240 energy.
  { key: 'uraniumOre', price: 14, sellable: true, storage: 'shared', color: 0x9ccc65, icon: 'uranium-ore' },
  { key: 'reactorFuel', price: 450, sellable: true, storage: 'shared', color: 0x26c6da, icon: 'reactor-fuel' },
  // Takes 10 warehouse places per unit; the player has it taken away by hand for a fee (approved 2026-12-06).
  { key: 'spentFuel', price: 0, sellable: false, disposal: true, storage: 'shared', space: 10, color: 0x78909c, icon: 'spent-fuel' },
];

/** Storage places one unit of a product takes. */
export const spaceOf = (key) => PRODUCT[key]?.space ?? 1;
export const PRODUCT = Object.fromEntries(PRODUCTS.map((p) => [p.key, p]));
export const SELLABLE = PRODUCTS.filter((p) => p.sellable);
export const NON_SELLABLE = PRODUCTS.filter((p) => !p.sellable);
/** Products the player pays to have taken away (spent fuel). */
export const DISPOSABLE = PRODUCTS.filter((p) => p.disposal);
/** Rows of the MARKET page: everything sellable, then what can only be taken away. */
export const MARKET_ROWS = [...SELLABLE, ...DISPOSABLE];
