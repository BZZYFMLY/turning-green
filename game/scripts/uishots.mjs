// `npm run uishots` (plans/responsive-ui-plan.md 3.5): screenshots of the main screens at the CrazyGames sizes and an
// automatic check of every text on them (src/debug/uiAudit.js: under 11 CSS px, outside the canvas, over another text).
//
//   npm run uishots                          all sizes, all screens, against http://localhost:5180 (npm run dev:ai)
//   npm run uishots -- --url http://localhost:5173 --sizes 821x418,1920x1080 --screens menu,hud,dash
//
// Needs a running dev server (the audit exists only in dev builds) and Google Chrome. No npm packages: Chrome is
// driven over the DevTools protocol with Node's own WebSocket. A fresh profile in the temp folder, headless.
// Output: study/responsive-ui/<w>x<h>/<screen>.png and study/responsive-ui/report.json; exit code 1 on any issue.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (name, def) => { const k = process.argv.indexOf(`--${name}`); return k > 0 ? process.argv[k + 1] : def; };
const URL_BASE = arg('url', 'http://localhost:5180');
// The CrazyGames desktop sizes (docs/crazy-games/requirements/03-gameplay.md) and the QA tool's frame.
const ALL_SIZES = ['821x418', '821x462', '907x510', '1077x606', '1216x684', '1280x720', '1366x768', '1536x864', '1920x1080'];
const SIZES = arg('sizes', ALL_SIZES.join(',')).split(',').map((s) => s.split('x').map(Number));
const ONLY = arg('screens', '') ? arg('screens', '').split(',') : null;
const OUT = join(import.meta.dirname, '..', '..', 'study', 'responsive-ui');
const PORT = 9333;

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].find((p) => p && existsSync(p));
if (!CHROME) { console.error('Google Chrome not found (set CHROME_PATH).'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the screens: each runs in the page, `t` is window.__tg; it returns when the screen is up ----
// A screen name starting with "dash" expands to every dashboard page (dash-market, dash-build, ...).
const SCREENS = {
  menu: `async (t, wait) => { await go(t, wait); t.game.scene.start('MainMenu'); await wait(800); }`,
  'menu-settings': `async (t, wait) => { const m = t.game.scene.getScene('MainMenu'); m.settingsOpen = true; m.needsBuild = true; await wait(500); }`,
  newgame: `async (t, wait) => { await go(t, wait); t.game.scene.start('NewGame'); await wait(800); }`,
  tutorial: `async (t, wait) => { await go(t, wait); t.game.scene.start('Tutorial'); await wait(800); }`,
  wiki: `async (t, wait) => { await go(t, wait); t.game.scene.start('Wiki'); await wait(1500); }`,
  lobby: `async (t, wait) => {
    // A lobby of 8 with made-up players (no server): the creator's view, the longest one.
    await go(t, wait); t.game.scene.start('MainMenu'); await wait(800);
    const host = t.game.scene.getScene('MainMenu'); host.update = () => {};
    const { LobbyScene } = await import('/src/scenes/LobbyScene.js'); const { Ui } = await import('/src/ui/Ui.js');
    host.children.removeAll(true);
    const f = Object.create(host);
    const ids = 'abcdefgh'.split('');
    Object.assign(f, { conn: { uid: 'a', guest: false }, code: 'K7Q2MX', isCreator: true, left: false, starting: false, switching: false, error: '',
      chat: { layout() {} },
      meta: { state: 'lobby', creator: 'a', seed: 123456789, visibility: 'public', name: 'Test room', size: 8, order: ids },
      players: Object.fromEntries(ids.map((k, i) => [k, { name: 'Player_' + k.toUpperCase() + '_longname', ready: i % 2 === 0 }])) });
    f.ui = new Ui(f); LobbyScene.prototype.build.call(f); await wait(300);
  }`,
  hud: `async (t, wait) => {
    await go(t, wait);
    t.game.scene.start('Game', { state: null, slot: null, seed: 12345 });
    for (let i = 0; i < 60 && !t.session; i++) await wait(250);
    await wait(2500);
  }`,
  dash: `async (t, wait, page) => {
    t.session.toggleDashboard(true); await wait(300);
    const d = t.game.scene.getScene('Dashboard'); d.memory.page = d.pages[page].key; d.needsBuild = true; await wait(700);
  }`,
  pause: `async (t, wait) => { t.session.toggleDashboard(false); await wait(200); t.session.openPause(); await wait(600); }`,
  save: `async (t, wait) => {
    const p = t.game.scene.getScene('Pause'); const { saveDialog } = await import('/src/ui/dialogs.js');
    saveDialog(p, () => t.session.snapshot(), { getInfo: () => t.session.saveInfo() }); await wait(600);
  }`,
  info: `async (t, wait) => { t.session.closePause(); await wait(300); t.session.select(1, 500, 300); await wait(600); }`,
  gameover: `async (t, wait) => { t.session.deselect(); t.game.scene.run('GameOver', { session: t.session }); await wait(800); }`,
  'gameover-load': `async (t, wait) => { const g = t.game.scene.getScene('GameOver'); g.picking = true; g.needsBuild = true; await wait(500); }`,
};
const ORDER = ['menu', 'menu-settings', 'newgame', 'tutorial', 'wiki', 'lobby', 'hud', 'dash', 'pause', 'save', 'info', 'gameover', 'gameover-load'];

// ---- a minimal DevTools-protocol client ----
async function connect() {
  let info;
  for (let i = 0; i < 50 && !info; i++) {
    try { info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); }
  }
  if (!info) throw new Error('Chrome did not open its debugging port');
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.fail(new Error(m.error.message)) : p.ok(m.result); }
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, fail) => {
    const n = ++id; pending.set(n, { ok, fail }); ws.send(JSON.stringify({ id: n, method, params, sessionId }));
  });
  return { ws, send };
}

async function main() {
  const profile = mkdtempSync(join(tmpdir(), 'tg-uishots-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });
  const report = { url: URL_BASE, sizes: {}, issues: 0 };
  try {
    const { ws, send } = await connect();
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const evaluate = async (expr) => {
      const r = await page('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await page('Page.enable');
    for (const [w, h] of SIZES) {
      const dir = join(OUT, `${w}x${h}`);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      await page('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await page('Page.navigate', { url: `${URL_BASE}/?nodebug` });
      // Ready: the game and the audit are there, the main menu runs.
      for (let i = 0; i < 120; i++) {
        await sleep(250);
        if (await evaluate(`!!(window.__tg?.uiAudit && window.__tg.game.scene.getScenes(true).some((s) => s.scene.key === 'MainMenu'))`).catch(() => false)) break;
      }
      const sizeReport = report.sizes[`${w}x${h}`] = {};
      for (const name of ORDER) {
        // The dashboard's pages depend on the running game (RANKING in multiplayer): asked for once the game runs.
        const pages = name === 'dash'
          ? await evaluate(`(async () => { window.__tg.session.toggleDashboard(true); await new Promise((r) => setTimeout(r, 400)); return window.__tg.game.scene.getScene('Dashboard').pages.map((p) => p.key); })()`).catch((e) => { console.log(`    dashboard pages: ${e.message.split('\n')[0]}`); return []; })
          : [];
        const steps = name === 'dash' ? pages.map((key, k) => [`dash-${key}`, k]) : [[name, 0]];
        for (const [shot, arg] of steps) {
          const run = `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            // Stop every scene, then give Phaser a frame: a scene started in the same tick as the stops stays blank.
            const go = async (t, wait) => { t.game.scene.getScenes(true).forEach((s) => s.scene.stop()); await wait(150); };
            await (${SCREENS[name]})(window.__tg, wait, ${arg}); return window.__tg.uiAudit(); })()`;
          if (ONLY && !ONLY.some((o) => shot === o || shot.startsWith(`${o}-`))) {
            // Skipped, but its state is still needed by the later screens (the game for the dashboard).
            await evaluate(run).catch(() => {});
            continue;
          }
          let audit;
          try { audit = await evaluate(run); } catch (e) { audit = { error: String(e.message).split('\n')[0], issues: [] }; }
          const { data } = await page('Page.captureScreenshot', { format: 'png' });
          writeFileSync(join(dir, `${shot}.png`), Buffer.from(data, 'base64'));
          sizeReport[shot] = audit;
          report.issues += audit.issues.length + (audit.error ? 1 : 0);
          const mark = audit.error ? `ERROR ${audit.error}` : audit.issues.length ? `${audit.issues.length} issue(s)` : 'ok';
          console.log(`${`${w}x${h}`.padEnd(10)} ${shot.padEnd(16)} s=${audit.scale ?? '?'} texts=${audit.texts ?? '?'}  ${mark}`);
          for (const i of audit.issues) console.log(`    ${i.kind.padEnd(8)} ${i.text}${i.css ? ` (${i.css} css px)` : ''}${i.box ? ` box ${i.box} canvas ${i.canvas}` : ''}`);
        }
      }
    }
    writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    console.log(`\n${report.issues ? `${report.issues} issue(s)` : 'no issues'}; screenshots in study/responsive-ui/`);
    ws.close();
  } finally {
    chrome.kill();
    await sleep(1500);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* Chrome may still hold it: the temp folder is cleaned later */ }
  }
  process.exit(report.issues ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
