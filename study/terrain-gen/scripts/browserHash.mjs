// `npm run check:browsers [-- --seeds 100 --first 1]` (plans/done/map-generation-plan.md 3.2): the map of every seed must be
// the same, bit for bit, in Node and in every browser engine, with both generator engines (JS and Rust/WASM): two Node
// runs cannot show it, one engine always gives itself the same. The fingerprint: game/src/sim/terrain/v2/worldHash.js (levels, water,
// homes, lakes, rivers).
// Runs the study's dev server (Vite), opens hash.html headless in Chrome, Edge and Firefox (those installed; paths:
// CHROME_PATH, EDGE_PATH, FIREFOX_PATH), takes their results on a small local endpoint and compares them with Node's.
// Exit code 1 on any difference or a browser that failed; a browser that is not installed is reported and skipped.
import { spawn } from 'node:child_process';
import { createServer as httpServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { initWasmSync } from '../../../game/src/sim/terrain/v2/wasm.js';
import { worldHash } from '../../../game/src/sim/terrain/v2/worldHash.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const SEEDS = Number(arg('seeds', 100)), FIRST = Number(arg('first', 1));
const TIMEOUT_MS = Number(arg('timeout', 30 * 60_000));
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const first = (...paths) => paths.find((p) => p && existsSync(p));
const BROWSERS = [
  { name: 'Chrome', path: first(process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'),
    args: (url, prof) => ['--headless=new', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', url] },
  { name: 'Edge', path: first(process.env.EDGE_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/usr/bin/microsoft-edge'),
    args: (url, prof) => ['--headless=new', `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', url] },
  { name: 'Firefox', path: first(process.env.FIREFOX_PATH, 'C:/Program Files/Mozilla Firefox/firefox.exe', 'C:/Program Files (x86)/Mozilla Firefox/firefox.exe', '/Applications/Firefox.app/Contents/MacOS/firefox', '/usr/bin/firefox'),
    args: (url, prof) => ['-headless', '-no-remote', '-profile', prof, url] },
];

// ---- Node: the reference of this run ----
initWasmSync(readFileSync(join(ROOT, '../../game/src/sim/terrain/v2/terrain.wasm')));
const t0 = Date.now();
const node = new Map();
for (let s = FIRST; s < FIRST + SEEDS; s++) for (const e of ['js', 'wasm']) node.set(`${s}:${e}`, worldHash(s, e));
console.log(`Node ${process.version}: ${SEEDS} seeds × 2 engines in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
let failed = 0;
for (let s = FIRST; s < FIRST + SEEDS; s++) {
  const a = node.get(`${s}:js`), b = node.get(`${s}:wasm`);
  if (a.all !== b.all) { failed++; console.log(`  seed ${s}: Node JS ${JSON.stringify(a)} ≠ Node Rust ${JSON.stringify(b)}`); }
}

// ---- the browsers ----
const reports = new Map();
const sink = httpServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') { res.end(); return; }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => { try { const r = JSON.parse(body); reports.get(new URL(req.url, 'http://x').searchParams.get('b'))?.(r); } catch { /* ignored */ } res.end(); });
});
await new Promise((r) => sink.listen(0, '127.0.0.1', r));
const sinkUrl = `http://127.0.0.1:${/** @type {any} */ (sink.address()).port}/`;
const vite = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await vite.listen();
const base = vite.resolvedUrls.local[0];

for (const b of BROWSERS) {
  if (!b.path) { console.log(`${b.name}: not installed, skipped`); continue; }
  const prof = mkdtempSync(join(tmpdir(), `tg-hash-${b.name}-`));
  const url = `${base}hash.html?seeds=${SEEDS}&first=${FIRST}&report=${encodeURIComponent(`${sinkUrl}?b=${b.name}`)}`;
  const t1 = Date.now();
  const proc = spawn(b.path, b.args(url, prof), { stdio: 'ignore' });
  const got = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'timeout' }), TIMEOUT_MS);
    reports.set(b.name, (r) => { clearTimeout(timer); resolve(r); });
  });
  proc.kill();
  await new Promise((r) => setTimeout(r, 1500));
  try { rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* still held: the temp folder */ }
  if (got.error) { failed++; console.log(`${b.name}: FAILED ${String(got.error).split('\n')[0]}`); continue; }
  let diff = 0;
  for (const r of got.results) {
    const n = node.get(`${r.seed}:${r.engine}`);
    if (n?.all !== r.all) { diff++; if (diff <= 10) console.log(`  ${b.name} seed ${r.seed} ${r.engine}: ${JSON.stringify(r)} ≠ Node ${JSON.stringify(n)}`); }
  }
  failed += diff;
  const ua = String(got.ua).match(/(Chrome|Edg|Firefox)\/[\d.]+/g)?.join(' ') ?? got.ua;
  console.log(`${b.name} (${ua}): ${got.results.length} hashes in ${((Date.now() - t1) / 1000).toFixed(1)} s, ${diff ? `${diff} DIFFERENT` : 'all the same as Node'}`);
}
await vite.close();
sink.close();
console.log(failed ? `\n${failed} difference(s) or failure(s)` : `\nOK: seeds ${FIRST}–${FIRST + SEEDS - 1}, JS = Rust, Node = every browser run`);
process.exit(failed ? 1 : 0);
