// Products of the central stock. Source: spec/buildings-and-tech-tree.md (Alapárak),
// spec/dashboard.md (Kördiagram colours), spec/economy.md (Termékek).

/** @typedef {{ key: string, name: string, price: number, sellable: boolean, storage: 'shared'|'spent', color: number, icon?: string }} Product */

/** @type {Product[]} */
export const PRODUCTS = [
  { key: 'energy', name: 'Energy', price: 2, sellable: true, storage: 'shared', color: 0x4caf50, icon: 'energy' },
  { key: 'coal', name: 'Coal', price: 5, sellable: true, storage: 'shared', color: 0x5d4037, icon: 'coal' },
  { key: 'oil', name: 'Oil', price: 8, sellable: true, storage: 'shared', color: 0x8e1b2e, icon: 'oil' },
  { key: 'gas', name: 'Gas', price: 6, sellable: true, storage: 'shared', color: 0x9e9e9e, icon: 'gas' },
  { key: 'fuel', name: 'Fuel', price: 20, sellable: true, storage: 'shared', color: 0xf2c230, icon: 'fuel' },
  { key: 'goods', name: 'Goods', price: 30, sellable: true, storage: 'shared', color: 0xf08a24, icon: 'goods' },
  { key: 'uraniumOre', name: 'Uranium ore', price: 0, sellable: false, storage: 'shared', color: 0x9ccc65 },
  { key: 'reactorFuel', name: 'Reactor fuel', price: 0, sellable: false, storage: 'shared', color: 0x26c6da },
  { key: 'spentFuel', name: 'Spent fuel', price: 0, sellable: false, storage: 'spent', color: 0x78909c },
];

export const PRODUCT = Object.fromEntries(PRODUCTS.map((p) => [p.key, p]));
export const SELLABLE = PRODUCTS.filter((p) => p.sellable);
export const NON_SELLABLE = PRODUCTS.filter((p) => !p.sellable);
