// @ts-check
// Products of the central stock (names are in src/i18n/texts.js). Source: spec/buildings-and-tech-tree.md (Alapárak; raised ~50% on 2026-12-05),
// spec/dashboard.md (Kördiagram colours), spec/economy.md (Termékek).

/**
 * @typedef {{ key: string, price: number, sellable: boolean, storage: 'shared', space?: number, color: number, icon?: string }} Product
 *   space: storage places one unit takes (default 1)
 */

/** @type {Product[]} */
export const PRODUCTS = [
  { key: 'energy', price: 3, sellable: true, storage: 'shared', color: 0x4caf50, icon: 'energy' },
  { key: 'coal', price: 8, sellable: true, storage: 'shared', color: 0x5d4037, icon: 'coal' },
  { key: 'oil', price: 12, sellable: true, storage: 'shared', color: 0x8e1b2e, icon: 'oil' },
  { key: 'gas', price: 9, sellable: true, storage: 'shared', color: 0x9e9e9e, icon: 'gas' },
  { key: 'fuel', price: 30, sellable: true, storage: 'shared', color: 0xf2c230, icon: 'fuel' },
  { key: 'goods', price: 45, sellable: true, storage: 'shared', color: 0xf08a24, icon: 'goods' },
  { key: 'uraniumOre', price: 0, sellable: false, storage: 'shared', color: 0x9ccc65 },
  { key: 'reactorFuel', price: 0, sellable: false, storage: 'shared', color: 0x26c6da },
  { key: 'spentFuel', price: 0, sellable: false, storage: 'shared', space: 10, color: 0x78909c },   // approved 2026-12-06: takes warehouse space,
];

/** Storage places one unit of a product takes. */
export const spaceOf = (key) => PRODUCT[key]?.space ?? 1;
export const PRODUCT = Object.fromEntries(PRODUCTS.map((p) => [p.key, p]));
export const SELLABLE = PRODUCTS.filter((p) => p.sellable);
export const NON_SELLABLE = PRODUCTS.filter((p) => !p.sellable);
