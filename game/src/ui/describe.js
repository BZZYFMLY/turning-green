// Text describing a building from the config tables (cards, wiki, tech tree, info popup), in the current language.
import { DEF } from '../config/buildings.js';
import { S, nameOf, effectOf, productName, categoryName } from '../strings.js';

export const fmtAmount = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** "5 energy, 10 coal" (per minute), optionally scaled. */
export function listRates(rec, scale = 1) {
  const parts = Object.entries(rec).filter(([, q]) => q).map(([k, q]) => `${fmtAmount(q * scale)} ${productName(k).toLowerCase()}`);
  return parts.length ? parts.join(', ') : '–';
}
/** Same with the unit: "5 energy / min". */
export const perMin = (rec, scale = 1) => { const r = listRates(rec, scale); return r === '–' ? r : `${r} ${S.perMin}`; };

export function prereqText(slug) {
  const p = DEF[slug].prereq;
  if (!p.length) return S.describe.none;
  return p.map((x) => (x === 'anyEnergy' ? S.describe.anyEnergy : x === 'anyPolluting' ? S.describe.anyPolluting : nameOf(x))).join(' + ');
}

const money = (v) => `$${v.toLocaleString('en-US')}`;

/**
 * Fields and labelled lines for the wiki and the tech tree details.
 * @returns {{ title: string, decoration: boolean, produces: string, needs: string, emission: string, cls: string, lines: [string, string][] }}
 */
export function describe(slug) {
  const d = DEF[slug], D = S.describe;
  if (d.kind === 'decoration') {
    return { title: nameOf(slug), decoration: true, produces: '–', needs: '–', emission: '0', cls: categoryName(d.category), lines: [['', D.decoration], ['', D.decorationText]] };
  }
  const hasOutput = Object.keys(d.produces).length > 0;
  const produces = hasOutput ? perMin(d.produces) : effectOf(slug) || '–';
  const needs = Object.keys(d.needs).length ? perMin(d.needs) : '–';
  const emission = d.pollution ? `+${fmtAmount(d.pollution)} ${S.perMin}` : '0';
  const cls = categoryName(d.category) + (d.branch ? ` · ${D.branch(S.branch[d.branch])}` : '');
  const lines = [
    [D.produces, produces],
    [D.needs, needs],
    [D.emission, emission],
    [D.unlock, d.unlock ? money(d.unlock) : D.free],
    [D.build, money(d.build)],
    [D.requires, prereqText(slug)],
    [D.cls, cls],
    [D.size, D.cells(d.w, d.d)],
  ];
  if (hasOutput && effectOf(slug)) lines.splice(1, 0, [D.effect, effectOf(slug)]);
  return { title: nameOf(slug), decoration: false, produces, needs, emission, cls, lines };
}
