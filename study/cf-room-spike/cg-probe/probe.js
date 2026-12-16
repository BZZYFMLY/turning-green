// CrazyGames compatibility probe (plan 6.3/B). Uploaded to the CG Developer Portal and opened in the
// Preview tool, it checks that the game frame can reach the Cloudflare Worker over HTTP and WebSocket,
// then posts what it saw to /api/probe. The Worker adds what only the server sees (the WebSocket's Origin).
// No user data leaves the page: no CG username, user id or token, only whether they were available.

const params = new URLSearchParams(location.search);
const SERVER = (params.get('server') || import.meta.env.VITE_PROBE_SERVER || '').replace(/\/$/, '');
const WS_SERVER = SERVER.replace(/^http/, 'ws');
const PINGS = 10;

const rowsEl = document.getElementById('rows');
const jsonEl = document.getElementById('json');

function randomId(n) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < n; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

function row(label) {
  const tr = document.createElement('tr');
  tr.innerHTML = `<td>${label}</td><td class="wait">…</td>`;
  rowsEl.append(tr);
  const td = tr.lastChild;
  return (text, cls = 'ok') => {
    td.textContent = text;
    td.className = cls;
  };
}

function withTimeout(promise, ms, what) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${what}: timeout ${ms} ms`)), ms))]);
}

function errText(e) {
  if (!e) return 'unknown';
  if (e.code || e.message) return [e.code, e.message].filter(Boolean).join(': ');
  return String(e);
}

function originOf(url) {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return 'unparsable';
  }
}

function pageInfo() {
  let inIframe;
  try {
    inIframe = window.top !== window.self;
  } catch {
    inIframe = true; // a cross-origin top throws
  }
  return {
    origin: location.origin,
    protocol: location.protocol,
    host: location.host,
    path: location.pathname,
    inIframe,
    ancestorOrigins: location.ancestorOrigins ? Array.from(location.ancestorOrigins) : null,
    referrerOrigin: originOf(document.referrer), // the origin only, not the full address
    secureContext: window.isSecureContext,
    userAgent: navigator.userAgent,
    language: navigator.language,
    online: navigator.onLine,
    effectiveType: navigator.connection?.effectiveType ?? null,
  };
}

async function probeSdk(report, set) {
  const sdk = report.sdk;
  const started = performance.now();
  // The script tag is in <head>; give it a few seconds if it is still loading.
  for (let i = 0; i < 50 && !window.CrazyGames?.SDK; i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.CrazyGames?.SDK) {
    sdk.loaded = false;
    set('nem töltődött be', 'bad');
    return;
  }
  sdk.loaded = true;
  try {
    await withTimeout(window.CrazyGames.SDK.init(), 10_000, 'init');
    sdk.initMs = Math.round(performance.now() - started);
  } catch (e) {
    sdk.initError = errText(e);
  }
  const SDK = window.CrazyGames.SDK;
  sdk.environment = SDK.environment;
  if (SDK.environment === 'crazygames' || SDK.environment === 'local') {
    try {
      const info = SDK.user.systemInfo;
      sdk.systemInfo = {
        applicationType: info?.applicationType,
        device: info?.device?.type,
        os: info?.os?.name,
        browser: [info?.browser?.name, info?.browser?.version].filter(Boolean).join(' '),
        countryCode: info?.countryCode,
      };
      sdk.userAccountAvailable = SDK.user.isUserAccountAvailable;
      const user = await withTimeout(SDK.user.getUser(), 5000, 'getUser');
      sdk.loggedIn = Boolean(user);
      if (user) {
        const token = await withTimeout(SDK.user.getUserToken({ signingKeyType: 'IN_GAME_AUTH' }), 5000, 'getUserToken');
        sdk.tokenOk = typeof token === 'string' && token.length > 0;
        sdk.tokenLength = token?.length ?? 0;
      }
    } catch (e) {
      sdk.userError = errText(e);
    }
  }
  const app = sdk.systemInfo?.applicationType ? `, ${sdk.systemInfo.applicationType}` : '';
  set(`${sdk.environment}${app}${sdk.initError ? ` (${sdk.initError})` : ''}`, sdk.environment === 'crazygames' ? 'ok' : 'wait');
}

async function probeHttp(report, set) {
  const http = report.http;
  const t0 = performance.now();
  try {
    const res = await withTimeout(fetch(`${SERVER}/api/info`, { cache: 'no-store' }), 8000, 'fetch');
    http.status = res.status;
    http.body = await res.json();
    http.ms = Math.round(performance.now() - t0);
    set(`${res.status}, ${http.ms} ms, colo ${http.body.workerColo}`, res.ok ? 'ok' : 'bad');
  } catch (e) {
    http.error = errText(e);
    set(http.error, 'bad');
  }
}

function probeWs(report, set) {
  const ws = report.ws;
  ws.room = `P${randomId(7)}`;
  const url = `${WS_SERVER}/ws?room=${ws.room}&probe=${report.probeId}&name=cg-probe`;
  return new Promise((resolve) => {
    const t0 = performance.now();
    let sock;
    let finished = false;
    const done = (cls) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const rtt = ws.rttMs ?? [];
      const sorted = [...rtt].sort((a, b) => a - b);
      ws.rttP50 = sorted[Math.floor(sorted.length / 2)] ?? null;
      ws.rttMax = sorted.at(-1) ?? null;
      set(ws.error ? ws.error : `nyitás ${ws.openMs} ms, RTT p50 ${ws.rttP50} ms (max ${ws.rttMax}), DO ${ws.doColo}`, cls);
      try {
        sock?.close(1000, 'probe done');
      } catch {
        // already closed
      }
      resolve();
    };
    const timer = setTimeout(() => {
      ws.error = ws.error ?? `timeout (state ${sock?.readyState})`;
      done('bad');
    }, 15_000);
    try {
      sock = new WebSocket(url);
    } catch (e) {
      ws.error = `constructor: ${errText(e)}`;
      done('bad');
      return;
    }
    let sent = 0;
    const ping = () => sock.send(JSON.stringify({ t: 'ping', id: ++sent, c: performance.now() }));
    sock.onopen = () => {
      ws.openMs = Math.round(performance.now() - t0);
    };
    sock.onerror = () => {
      ws.error = ws.error ?? 'error event (blocked, refused or CSP)';
    };
    sock.onclose = (ev) => {
      ws.closeCode = ev.code;
      if (!ws.rttMs || ws.rttMs.length < PINGS) {
        ws.error = ws.error ?? `closed early: ${ev.code} ${ev.reason}`;
        done('bad');
      }
    };
    sock.onmessage = (ev) => {
      if (ev.data === 'pong') { // the hibernation auto-response
        ws.autoPong = true;
        done('ok');
        return;
      }
      const m = JSON.parse(ev.data);
      if (m.t === 'welcome') {
        ws.welcomeMs = Math.round(performance.now() - t0);
        ws.doColo = m.doColo;
        ws.workerColo = m.workerColo;
        ws.rttMs = [];
        ping();
      } else if (m.t === 'pong') {
        ws.rttMs.push(Math.round(performance.now() - m.c));
        if (ws.rttMs.length < PINGS) ping();
        else { // last: the auto-response path that keeps a hibernated room asleep
          sock.send('ping');
          setTimeout(() => {
            ws.autoPong = ws.autoPong ?? false;
            done('ok');
          }, 3000);
        }
      } else if (m.t === 'error') {
        ws.error = `server: ${m.reason}`;
      }
    };
  });
}

async function send(report, set) {
  const body = JSON.stringify(report);
  try {
    // text/plain keeps it a "simple" request (no preflight); the Worker answers CORS anyway.
    const res = await withTimeout(
      fetch(`${SERVER}/api/probe`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body }),
      8000,
      'post',
    );
    set(res.ok ? 'elküldve' : `HTTP ${res.status}`, res.ok ? 'ok' : 'bad');
  } catch (e) {
    const beacon = navigator.sendBeacon?.(`${SERVER}/api/probe`, body);
    set(beacon ? `fetch hiba (${errText(e)}), sendBeacon elküldve` : `nem sikerült: ${errText(e)}`, beacon ? 'wait' : 'bad');
  }
}

async function run() {
  rowsEl.innerHTML = '';
  jsonEl.textContent = '';
  const report = {
    probeVersion: 1,
    probeId: randomId(10),
    at: new Date().toISOString(),
    server: SERVER,
    page: pageInfo(),
    sdk: {},
    http: {},
    ws: {},
    csp: [],
  };
  const onCsp = (e) => report.csp.push({
    directive: e.effectiveDirective || e.violatedDirective,
    blocked: String(e.blockedURI).slice(0, 200),
    policy: String(e.originalPolicy).slice(0, 300),
  });
  document.addEventListener('securitypolicyviolation', onCsp);

  row('Oldal helye')(`${report.page.origin}${report.page.inIframe ? ' (iframe-ben)' : ''}`);
  row('Beágyazók')((report.page.ancestorOrigins ?? []).join(' → ') || report.page.referrerOrigin || '–');
  if (!SERVER) {
    row('Szerver')('nincs megadva (VITE_PROBE_SERVER vagy ?server=)', 'bad');
    return;
  }
  row('Szerver')(SERVER);

  await probeSdk(report, row('CrazyGames SDK'));
  await probeHttp(report, row('HTTP (fetch, CORS)'));
  await probeWs(report, row('WebSocket'));
  document.removeEventListener('securitypolicyviolation', onCsp);
  row('CSP-tiltás')(report.csp.length ? report.csp.map((c) => `${c.directive}: ${c.blocked}`).join('; ') : 'nincs', report.csp.length ? 'bad' : 'ok');
  await send(report, row('Eredmény beküldése'));
  row('Próba-azonosító')(report.probeId);
  jsonEl.textContent = JSON.stringify(report, null, 2);
}

document.getElementById('again').onclick = run;
document.getElementById('copy').onclick = () => navigator.clipboard?.writeText(jsonEl.textContent);
run();
