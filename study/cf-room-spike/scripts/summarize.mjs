// Sums up the result files of a Cloudflare and a Firebase bot run (results/*.json) into per-room-hour figures.
//   node scripts/summarize.mjs results/bot-game-R8Y*.json -- results/firebase-bot-game-*.json
import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const cut = argv.indexOf('--');
const cfFiles = cut < 0 ? argv : argv.slice(0, cut);
const fbFiles = cut < 0 ? [] : argv.slice(cut + 1);
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const avg = (xs, f) => (xs.length ? sum(xs, f) / xs.length : 0);

const cf = cfFiles.map(load);
const fb = fbFiles.map(load);
const out = {};

if (cf.length) {
  const hours = sum(cf, (r) => r.realMinutes) / 60;
  const pingsPerBot = 12; // the test's latency pings, one per 5 s per bot: not part of the game's traffic
  const msgs = sum(cf, (r) => r.messages.incomingTotal);
  const pingMsgs = sum(cf, (r) => r.players * r.realMinutes * pingsPerBot);
  out.cloudflare = {
    rooms: cf.length,
    roomHours: Number(hours.toFixed(2)),
    gameDays: Number(avg(cf, (r) => r.gameDays).toFixed(1)),
    allEqual: cf.every((r) => r.determinism.allEqual),
    daysAgree: `${sum(cf, (r) => r.determinism.daysAllAgree)}/${sum(cf, (r) => r.determinism.days)}`,
    logEntriesPerRoomHour: Math.round(sum(cf, (r) => r.commands.logEntries) / hours),
    incomingMsgsPerRoomHour: Math.round(msgs / hours),
    incomingMsgsPerRoomHourWithoutPings: Math.round((msgs - pingMsgs) / hours),
    sqlRowsPerRoomHour: Math.round(sum(cf, (r) => r.sqlRows.written) / hours),
    dbBytesPerRoom: Math.round(avg(cf, (r) => r.serverStats?.dbBytes ?? 0)),
    rttP50: Math.round(avg(cf, (r) => r.latency.rttP50)),
    rttP95: Math.round(avg(cf, (r) => r.latency.rttP95)),
    marginP5: Math.round(avg(cf, (r) => r.latency.marginP5)),
    late: sum(cf, (r) => r.latency.late),
    reconnects: sum(cf, (r) => r.network?.reconnects ?? 0),
    resyncs: sum(cf, (r) => r.network?.resyncs ?? 0),
    doColos: [...new Set(cf.map((r) => r.doColo))].join(', '),
  };
}

if (fb.length) {
  const hours = sum(fb, (r) => r.realMinutes) / 60;
  const down = sum(fb, (r) => r.bytes.downloadedTotal);
  out.firebase = {
    rooms: fb.length,
    roomHours: Number(hours.toFixed(2)),
    gameDays: Number(avg(fb, (r) => r.gameDays).toFixed(1)),
    allEqual: fb.every((r) => r.determinism.allEqual),
    voteDaysAgree: `${sum(fb, (r) => r.determinism.voteDaysAllAgree)}/${sum(fb, (r) => r.determinism.voteDays)}`,
    logEntriesPerRoomHour: Math.round(sum(fb, (r) => r.commands.logEntries) / hours),
    writesPerRoomHour: Math.round(sum(fb, (r) => r.writes.total) / hours),
    downloadPayloadMBPerRoomHour: Number((down / 1e6 / hours).toFixed(2)),
    uploadPayloadMBPerRoomHour: Number((sum(fb, (r) => r.bytes.uploadedTotal) / 1e6 / hours).toFixed(2)),
    storedKBPerRoom: Math.round(avg(fb, (r) => r.bytes.storedTotal) / 1024),
    storedByPartKB: Object.fromEntries(Object.keys(fb[0].bytes.storedByPart).map((k) => [k, Math.round(avg(fb, (r) => r.bytes.storedByPart[k]) / 1024)])),
    lateSkipped: sum(fb, (r) => r.commands.lateSkipped),
    stale: sum(fb, (r) => r.determinism.stale),
    restarts: sum(fb, (r) => r.determinism.restarts ?? 0),
    desync: sum(fb, (r) => r.determinism.desync.length),
  };
}

console.log(JSON.stringify(out, null, 2));
