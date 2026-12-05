// Text describing a building from the config tables (cards, wiki, info popup): no hand-written copies.
import { PRODUCT } from '../config/products.js';
import { DEF } from '../config/buildings.js';

const unitName = (k) => (PRODUCT[k]?.name ?? k).toLowerCase();
export const fmtAmount = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** "5 energy, 10 coal" per minute, optionally scaled. */
export function listRates(rec, scale = 1) {
  const parts = Object.entries(rec).filter(([, q]) => q).map(([k, q]) => `${fmtAmount(q * scale)} ${unitName(k)}`);
  return parts.length ? parts.join(', ') : '–';
}

export function prereqText(slug) {
  const p = DEF[slug].prereq;
  if (!p.length) return 'none';
  return p.map((x) => (x === 'anyEnergy' ? 'any energy producer' : x === 'anyPolluting' ? 'any polluting technology' : DEF[x].name)).join(' + ');
}

/** Lines for the wiki and the tech tree details. */
export function describe(slug) {
  const d = DEF[slug];
  if (d.kind === 'decoration') return { title: d.name, lines: [['', 'DECORATION'], ['', 'Random map element. Building over it costs $20 per covered cell.']] };
  const lines = [
    ['Produces', d.effect && !Object.keys(d.produces).length ? d.effect : `${listRates(d.produces)} / min`],
    ['Needs', Object.keys(d.needs).length ? `${listRates(d.needs)} / min` : '–'],
    ['Emission', d.pollution ? `+${fmtAmount(d.pollution)} / min` : '0'],
    ['Unlock', d.unlock ? `$${d.unlock.toLocaleString('en-US')}` : 'free'],
    ['Build', `$${d.build.toLocaleString('en-US')}`],
    ['Requires', prereqText(slug)],
    ['Class', d.category + (d.branch ? ` · ${d.branch} branch` : '')],
    ['Size', `${d.w} × ${d.d} cells`],
  ];
  if (d.effect && Object.keys(d.produces).length) lines.splice(1, 0, ['Effect', d.effect]);
  return { title: d.name, lines };
}
