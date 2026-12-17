// @ts-check
// Weather calendar (approved 2026-12-06): a shower about every 5 game days, snow about every 30 game days.
// Worked out from the save's seed and the running game time, so it follows the game speed, survives a
// load and needs nothing in the save. Rain and snow never overlap (no switching from one to the other):
// a shower that would fall during a snowfall or while its snow is melting is left out.
// Renderer-independent: runs in Node too. Since 2026-12-06 it is game logic too: wind turbines stand in the rain,
// solar panels under the snow cover (Simulation.weatherNow), so it lives in sim/.
import { rng } from './terrain/v2/noise.js';

const DAY = 120;   // seconds per game day (BALANCE.secondsPerDay)

export const WEATHER_CALENDAR = {
  rain: { every: 5, offset: 0.5, spread: 3.5, length: [0.5, 1.2], storm: 0.4 },    // days: start = cycle + offset + rand * spread; storm: share of the showers with lightning
  snow: { every: 30, offset: 6, spread: 18, length: [0.6, 1.2] },
  fade: 15,          // seconds of fade in and out
  cover: 0.4,        // share of a snowfall until the ground is fully white
  melt: 1.5 * DAY,   // seconds until the snow cover melts after the snowfall
};

/**
 * The event of one cycle, in game seconds.
 * @param {number} seed @param {'rain'|'snow'} kind @param {number} k cycle number
 */
function event(seed, kind, k) {
  const c = WEATHER_CALENDAR[kind];
  const r = rng((seed ^ Math.imul(k + 1, 2654435761) ^ (kind === 'snow' ? 0x5eed : 0x7a1)) >>> 0);
  const start = (k * c.every + c.offset + r() * c.spread) * DAY;
  const [a, b] = c.length;
  const end = start + (a + r() * (b - a)) * DAY;
  // Drawn after the others, so the calendar's start and end times stay what they were before storms.
  return { start, end, storm: kind === 'rain' && r() < WEATHER_CALENDAR.rain.storm };
}

/** Snowfalls whose fall or melt may reach time t. */
function snowsNear(seed, t) {
  const k = Math.floor(t / (WEATHER_CALENDAR.snow.every * DAY));
  return [k - 1, k, k + 1].filter((x) => x >= 0).map((x) => event(seed, 'snow', x));
}

/**
 * Weather at game time t (seconds).
 * @returns {{ kind: 'rain'|'snow'|null, strength: number, snowCover: number, storm: boolean }}
 *   strength 0..1 of the falling rain or snow (with fades), snowCover 0..1 of the white ground,
 *   storm: the shower is a thunderstorm (lightning and thunder, visual and sound only)
 */
export function weatherAt(seed, t) {
  const fade = (e) => Math.max(0, Math.min(1, (t - e.start) / WEATHER_CALENDAR.fade, (e.end - t) / WEATHER_CALENDAR.fade));
  let snowCover = 0;
  /** @type {'rain'|'snow'|null} */
  let kind = null;
  let strength = 0;
  let storm = false;
  const snows = snowsNear(seed, t);
  for (const e of snows) {
    if (t < e.start) continue;
    const full = (e.end - e.start) * WEATHER_CALENDAR.cover;
    const cover = t <= e.end ? Math.min(1, (t - e.start) / full) : Math.max(0, 1 - (t - e.end) / WEATHER_CALENDAR.melt);
    snowCover = Math.max(snowCover, cover);
    if (t <= e.end) { kind = 'snow'; strength = fade(e); }
  }
  if (!kind) {
    const k = Math.floor(t / (WEATHER_CALENDAR.rain.every * DAY));
    for (const x of [k - 1, k]) {
      if (x < 0) continue;
      const e = event(seed, 'rain', x);
      if (t < e.start || t > e.end) continue;
      // No shower during a snowfall or its melting.
      const blocked = snowsNear(seed, e.start).some((s) => e.start < s.end + WEATHER_CALENDAR.melt && s.start < e.end);
      if (!blocked) { kind = 'rain'; strength = fade(e); storm = e.storm; }
    }
  }
  return { kind, strength, snowCover, storm };
}
