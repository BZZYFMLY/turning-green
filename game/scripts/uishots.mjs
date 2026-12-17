// `npm run uishots` (plans/done/responsive-ui-plan.md 3.5): screenshots of the main screens at the CrazyGames sizes and an
// automatic check of every text on them (src/debug/uiAudit.js: under 11 CSS px, outside the canvas, over another text).
//
//   npm run uishots                          all sizes, all screens, against http://localhost:5180 (npm run dev:ai)
//   npm run uishots -- --url http://localhost:5173 --sizes 821x418,1920x1080 --screens menu,hud,dash
//   npm run uishots -- --mp                  also the multiplayer screens, live against the Firebase emulators
//                                            (`npm run dev -- --ai`: emulators and the agents' dev server)
//
// --mp signs the page in as a Google account on the auth emulator and makes four more accounts in the same page
// (friends, a request received, a request sent), then: FRIENDS window, a lobby of two, the invite picker, a friend's
// invite, a running game of two (HUD, dashboard pages) and both end screens (MatchEnd 'out' and 'result').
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
// 800x400: the size gate (index.html), the smallest window the game runs in.
const ALL_SIZES = ['800x400', '821x418', '821x462', '907x510', '1077x606', '1216x684', '1280x720', '1366x768', '1536x864', '1920x1080'];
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
    Object.assign(f, { conn: { uid: 'a', guest: false }, code: 'K7Q2MX', isCreator: true, left: false, starting: false, switching: false, error: '', mapReady: true, mapError: '',
      chat: { layout() {} },
      meta: { state: 'lobby', creator: 'a', seed: 123456789, worldSize: 'large', visibility: 'public', name: 'Test room', size: 8, order: ids },
      players: Object.fromEntries(ids.map((k, i) => [k, { name: 'Player_' + k.toUpperCase() + '_longname', ready: i % 2 === 0 ? '123456789:large' : null }])) });
    f.ui = new Ui(f); LobbyScene.prototype.build.call(f); await wait(300);
  }`,
  hud: `async (t, wait) => {
    await go(t, wait);
    t.game.scene.start('MapLoad', { state: null, slot: null, seed: 12345, worldSize: 'tiny' });   // the map is prepared first
    for (let i = 0; i < 240 && !t.session; i++) await wait(250);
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
// ---- the multiplayer screens (--mp), live against the emulators; the state is kept in window.__mp ----
const MP_SCREENS = {
  'mp-friends': `async (t, wait) => {
    await go(t, wait);
    const until = async (f, what, n = 80) => { for (let i = 0; i < n; i++) { if (await f()) return; await wait(250); } throw new Error('timeout: ' + what); };
    // The Firebase modules the game itself uses (the same module instances, so getAuth() is the game's auth).
    const src = await (await fetch('/src/net/connection.js')).text();
    const dep = (n) => { const m = src.match(new RegExp('/node_modules/\\\\.vite/deps/' + n + '\\\\.js\\\\?v=\\\\w+')); if (!m) throw new Error('no ' + n + ' import'); return m[0]; };
    const C = await import('/src/net/connection.js');
    await C.connect().catch(() => {});   // opens Firebase (and the guest account)
    const [FA, A, D] = await Promise.all(['firebase_app', 'firebase_auth', 'firebase_database'].map((n) => import(dep(n))));
    const [P, F, R, I, Ch] = await Promise.all(['profile', 'friends', 'rooms', 'invites', 'chat'].map((n) => import('/src/net/' + n + '.js')));
    const stamp = Date.now().toString(36);
    const cred = (n) => A.GoogleAuthProvider.credential(JSON.stringify({ sub: n + '-' + stamp, email: n + '-' + stamp + '@example.com', email_verified: true }));
    await A.signInWithCredential(A.getAuth(FA.getApp()), cred('ui-a'));
    await until(() => { const s = C.accountState(); return s.uid && !s.guest && s.profileKnown; }, 'Google sign-in');
    let me = await C.connect();
    await P.saveProfile(me, { name: 'Anna_Longname', color: 0 });
    await until(() => C.accountState().profile, 'own profile');
    me = await C.connect();
    const host = location.hostname;
    const others = {};
    for (const [k, name, color] of [['b', 'Bence_Kovacs', 1], ['c', 'Cili_Szabo', 2], ['d', 'Dora_Feher', 3], ['e', 'Elemer_Nagy', 4]]) {
      const app = FA.initializeApp(FA.getApp().options, 'ui-' + k + '-' + stamp);
      const auth = A.initializeAuth(app, { persistence: A.inMemoryPersistence });
      A.connectAuthEmulator(auth, 'http://' + host + ':9099', { disableWarnings: true });
      const db = D.getDatabase(app); D.connectDatabaseEmulator(db, host, 9000);
      const user = (await A.signInWithCredential(auth, cred('ui-' + k))).user;
      const conn = { D, db, uid: user.uid, guest: false, photo: null, serverNow: () => Date.now(), profile: null, game: null };
      conn.profile = await P.saveProfile(conn, { name, color });
      others[k] = conn;
    }
    const handle = (c) => c.profile.name + '#' + c.profile.tag;
    const mine = C.accountState().profile;
    const myHandle = mine.name + '#' + mine.tag;
    // B and E are friends, C asked A, A asked D.
    for (const k of ['b', 'e']) { await F.sendFriendRequest(others[k], myHandle); await F.acceptFriend(me, others[k].uid); }
    await F.sendFriendRequest(others.c, myHandle);
    await F.sendFriendRequest(me, handle(others.d));
    window.__mp = { C, R, I, Ch, me, others, wait, until };
    t.game.scene.start('MainMenu'); await wait(1000);
    t.game.scene.getScene('MainMenu').openFriends(); await wait(2000);
  }`,
  // The new game screen signed in: the cloud saves above the local cards (CrazyGames accounts see this too).
  'mp-newgame': `async (t, wait) => {
    t.game.scene.getScene('MainMenu').friendsDlg?.close(); await wait(200);
    t.game.scene.stop('MainMenu'); await wait(150);
    t.game.scene.start('NewGame'); await wait(1500);
  }`,
  'mp-newgame-multi': `async (t, wait) => {
    const ng = t.game.scene.getScene('NewGame'); ng.tab = 'multi'; ng.needsBuild = true; await wait(1500);
  }`,
  'mp-lobby': `async (t, wait) => {
    const { R, Ch, me, others, until } = window.__mp;
    t.game.scene.stop('NewGame');
    const code = await R.createRoom(me, { seed: 4242, visibility: 'private', name: 'UI test room', maxPlayers: 8 });
    window.__mp.code = code;
    t.game.scene.stop('MainMenu'); t.game.scene.stop('NewGame'); await wait(150);
    t.game.scene.start('Lobby', { conn: me, code }); await wait(800);
    await R.joinRoom(others.b, code);
    await R.setReady(others.b, code, { seed: 4242, worldSize: 'medium' }, true);
    await Ch.sendChat(others.b, code, 'Szia! Kezdhetjuk?');
    await Ch.sendChat(me, code, 'Mindjart, meg varunk egy kicsit.');
    const lobby = t.game.scene.getScene('Lobby');
    await until(() => Object.keys(lobby.players ?? {}).length === 2, 'B in the lobby');
    await wait(1200);
  }`,
  'mp-picker': `async (t, wait) => { t.game.scene.getScene('Lobby').openInvites(); await wait(2000); }`,
  'mp-invite': `async (t, wait) => {
    const { R, I, me, others, until } = window.__mp;
    const lobby = t.game.scene.getScene('Lobby'); lobby.picker?.close(); await wait(200);
    const ecode = await R.createRoom(others.e, { seed: 99, visibility: 'private', name: 'Elemer szobaja', maxPlayers: 4 });
    window.__mp.ecode = ecode;
    await I.sendInvite(others.e, me.uid, ecode);
    const inv = t.game.scene.getScene('Invite');
    await until(() => inv.invites?.length && inv.profiles?.size, 'the invite');
    await wait(1200);
  }`,
  'mp-hud': `async (t, wait) => {
    const { I, Ch, me, others, until, code } = window.__mp;
    await I.removeInvite(me, others.e.uid); await wait(500);
    const old = t.session;
    t.game.scene.getScene('Lobby').start();
    await until(() => t.session && t.session !== old, 'the game', 120);
    await wait(3000);
    await Ch.sendChat(others.b, code, 'Jo jatekot!');
    await wait(1500);
  }`,
  'mp-dash': `async (t, wait, page) => {
    t.session.toggleDashboard(true); await wait(300);
    const d = t.game.scene.getScene('Dashboard'); d.memory.page = d.pages[page].key; d.needsBuild = true; await wait(900);
  }`,
  'mp-out': `async (t, wait) => {
    t.session.toggleDashboard(false); await wait(200);
    t.session.scenes.launch('MatchEnd', { session: t.session, mode: 'out' }); await wait(1500);
  }`,
  'mp-result': `async (t, wait) => {
    t.session.scenes.stop('MatchEnd'); await wait(200);
    t.session.scenes.launch('MatchEnd', { session: t.session, mode: 'result' }); await wait(2500);
  }`,
};
// After the last multiplayer screen of a size: every test account leaves its room, so the next size (a new page,
// new accounts) does not run out of the emulator's MAX_ROOMS room slots; the server deletes the empty rooms.
const MP_CLEANUP = `(async () => {
  const mp = window.__mp; if (!mp) return;
  const { R, me, others, code, ecode } = mp;
  await window.__tg.session?.driver?.leave?.().catch(() => {});
  if (code) await R.leaveGame(others.b, code).catch(() => {});
  if (ecode) { const m = (await me.D.get(me.D.ref(others.e.db, 'rooms/' + ecode + '/meta'))).val(); await R.leaveRoom(others.e, ecode, true, m?.slot); }
  window.__mp = null;
})()`;
const MP = process.argv.includes('--mp');
Object.assign(SCREENS, MP_SCREENS);
const ORDER = ['menu', 'menu-settings', 'newgame', 'tutorial', 'wiki', 'lobby', 'hud', 'dash', 'pause', 'save', 'info', 'gameover', 'gameover-load',
  ...(MP ? ['mp-friends', 'mp-newgame', 'mp-newgame-multi', 'mp-lobby', 'mp-picker', 'mp-invite', 'mp-hud', 'mp-dash', 'mp-out', 'mp-result'] : [])];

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
        const isDash = name === 'dash' || name === 'mp-dash';
        const pages = isDash
          ? await evaluate(`(async () => { window.__tg.session.toggleDashboard(true); await new Promise((r) => setTimeout(r, 400)); return window.__tg.game.scene.getScene('Dashboard').pages.map((p) => p.key); })()`).catch((e) => { console.log(`    dashboard pages: ${e.message.split('\n')[0]}`); return []; })
          : [];
        const steps = isDash ? pages.map((key, k) => [`${name}-${key}`, k]) : [[name, 0]];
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
      if (MP) await evaluate(MP_CLEANUP).catch((e) => console.log(`    multiplayer clean-up: ${e.message.split('\n')[0]}`));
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
