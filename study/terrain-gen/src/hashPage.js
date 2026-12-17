// The browser side of `npm run check:browsers` (scripts/browserHash.mjs): computes the map fingerprints of the seeds
// with both engines in this browser and posts them to the script. ?seeds=N&first=1&report=http://127.0.0.1:PORT/
import wasmUrl from '../../../game/src/sim/terrain/v2/terrain.wasm?url';
import { initWasm } from '../../../game/src/sim/terrain/v2/wasm.js';
import { worldHash } from '../../../game/src/sim/terrain/v2/worldHash.js';

const q = new URLSearchParams(location.search);
const first = Number(q.get('first') ?? 1), n = Number(q.get('seeds') ?? 100), report = q.get('report');
const out = /** @type {HTMLElement} */ (document.getElementById('out'));
const post = (body) => (report ? fetch(report, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }) : Promise.resolve());

try {
  await initWasm(() => fetch(wasmUrl));
  const results = [];
  for (let s = first; s < first + n; s++) {
    for (const engine of /** @type {const} */ (['js', 'wasm'])) results.push(worldHash(s, engine));
    out.textContent = `${s - first + 1} / ${n}`;
    await new Promise((r) => setTimeout(r, 0));
  }
  await post({ ua: navigator.userAgent, results });
  out.textContent = `Kész: ${results.length} hash.`;
} catch (e) {
  await post({ ua: navigator.userAgent, error: String(e?.stack ?? e) });
  out.textContent = `Hiba: ${e}`;
}
