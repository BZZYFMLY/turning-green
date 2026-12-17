// Local debug panel (npm run dev only; main.js loads it behind import.meta.env.DEV, so it is not in the
// production build). A small red window: set money, stored energy, CO2 % and which technologies are unlocked,
// and start a local game with 3 players to try the multiplayer interface (plan C, phase 4b) before there are rooms.
import { TECHS } from '../config/buildings.js';
import { newGameState } from '../sim/simulation.js';
import { randomSeed } from '../state/seed.js';
import { nameOf } from '../strings.js';
import { startGame } from '../scenes/MapLoadScene.js';

const CSS = `
#tg-debug { position: fixed; left: 12px; bottom: 12px; z-index: 50; width: 270px; background: #b3261e; color: #fff;
  font: 12px "Segoe UI", Roboto, Arial, sans-serif; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.45); user-select: none; }
#tg-debug header { padding: 6px 10px; font-weight: bold; cursor: pointer; display: flex; justify-content: space-between; }
#tg-debug .body { padding: 4px 10px 10px; }
#tg-debug.closed .body { display: none; }
#tg-debug .row { display: grid; grid-template-columns: 72px 1fr 44px; gap: 6px; align-items: center; margin: 4px 0; }
#tg-debug input[type=number] { width: 100%; box-sizing: border-box; border: 0; border-radius: 4px; padding: 3px 5px; }
#tg-debug button { border: 0; border-radius: 4px; padding: 3px 6px; background: #fff; color: #b3261e; font-weight: bold; cursor: pointer; }
#tg-debug .techs { max-height: 220px; overflow: auto; background: rgba(0,0,0,.18); border-radius: 4px; padding: 4px 6px; margin-top: 4px; }
#tg-debug .techs label { display: block; padding: 1px 0; cursor: pointer; }
#tg-debug .btns { display: flex; gap: 6px; margin-top: 8px; }
#tg-debug .note { opacity: .8; margin: 4px 0; }
`;

/**
 * @param {() => import('../session/GameSession.js').GameSession | null} getSession the running session, if any
 * @param {import('phaser').Game} game
 */
export function mountDebugPanel(getSession, game) {
  const simOf = () => getSession()?.sim ?? null;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'tg-debug';
  el.className = 'closed';   // starts folded so it does not cover the game; click the header to open
  el.innerHTML = `
    <header><span>DEBUG (local only)</span><span class="toggle">+</span></header>
    <div class="body">
      <div class="note state">No game running.</div>
      <div class="btns"><button data-act="mp3">3 PLAYERS</button></div>
      <div class="note">New local game with 3 players (you are player 1). The others get a few buildings but nobody plays them.</div>
      <div class="row"><span>Money $</span><input type="number" data-k="money" step="100" /><button data-set="money">SET</button></div>
      <div class="row"><span>Energy</span><input type="number" data-k="energy" step="10" /><button data-set="energy">SET</button></div>
      <div class="row"><span>CO₂ %</span><input type="number" data-k="co2" step="0.5" min="0" max="100" /><button data-set="co2">SET</button></div>
      <div class="btns"><button data-act="all">UNLOCK ALL</button><button data-act="none">LOCK ALL</button></div>
      <div class="btns"><button data-act="rain">RAIN</button><button data-act="storm">STORM</button><button data-act="snow">SNOW</button><button data-act="clear">CLEAR</button></div>
      <div class="note">Extras (flame, dust, falling rain/snow) show from PARTICLE QUALITY = HIGH; the snow cover always. Buttons override the weather calendar for 2 game minutes; wind and solar production follow it.</div>
      <div class="techs">${TECHS.map((t) => `<label><input type="checkbox" data-tech="${t.slug}" /> T${t.tier} ${nameOf(t.slug)}</label>`).join('')}</div>
    </div>`;
  document.body.appendChild(el);

  // Keys typed into the panel must not move the camera or open menus.
  for (const type of ['keydown', 'keyup']) el.addEventListener(type, (e) => e.stopPropagation());
  el.querySelector('header').addEventListener('click', () => {
    el.classList.toggle('closed');
    el.querySelector('.toggle').textContent = el.classList.contains('closed') ? '+' : '–';
  });

  const input = (k) => el.querySelector(`input[data-k="${k}"]`);
  const setters = {
    money: (sim, v) => sim.debugSet({ money: v }),
    energy: (sim, v) => sim.debugSet({ stock: { energy: v } }),
    co2: (sim, v) => sim.debugSet({ co2Percent: v }),
  };
  el.querySelectorAll('button[data-set]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.set, v = Number(input(k).value);
    const sim = simOf();
    if (!sim || !Number.isFinite(v)) return;
    setters[k](sim, v);
  }));
  el.querySelectorAll('input[data-k]').forEach((i) => i.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.querySelector(`button[data-set="${i.dataset.k}"]`).click();
  }));

  const setUnlocked = (slugs) => simOf()?.debugSet({ unlocked: slugs });
  // "Lock all" keeps the technologies a new save starts with, so the BUILD page is never empty.
  const free = TECHS.filter((t) => t.unlock === 0 && t.prereq.length === 0).map((t) => t.slug);
  el.querySelector('[data-act="all"]').addEventListener('click', () => setUnlocked(TECHS.map((t) => t.slug)));
  el.querySelector('[data-act="none"]').addEventListener('click', () => setUnlocked(free));
  for (const kind of ['rain', 'storm', 'snow']) {
    el.querySelector(`[data-act="${kind}"]`).addEventListener('click', () => getSession()?.sim.forceWeather(kind, 120));
  }
  el.querySelector('[data-act="clear"]').addEventListener('click', () => getSession()?.sim.forceWeather(null, 120));
  el.querySelectorAll('input[data-tech]').forEach((c) => c.addEventListener('change', () => {
    const sim = simOf();
    if (!sim) return;
    const set = new Set(sim.unlockedList());
    if (c.checked) set.add(c.dataset.tech); else set.delete(c.dataset.tech);
    setUnlocked([...set]);
  }));

  el.querySelector('[data-act="mp3"]').addEventListener('click', () => startPlayers(game, getSession, 3));

  // Show the current values; fields being edited are left alone.
  setInterval(() => {
    const sim = simOf();
    el.querySelector('.state').textContent = sim ? `Day ${sim.day} · CO₂ ${sim.co2Percent.toFixed(2)}%${sim.gameOver ? ' · GAME OVER' : ''}` : 'No game running.';
    if (!sim) return;
    const now = { money: Math.floor(sim.money), energy: Math.floor(sim.stock('energy')), co2: +sim.co2Percent.toFixed(2) };
    for (const [k, v] of Object.entries(now)) if (document.activeElement !== input(k)) input(k).value = v;
    el.querySelectorAll('input[data-tech]').forEach((c) => { c.checked = sim.isUnlocked(c.dataset.tech); });
  }, 400);
}

/**
 * Starts a new local game with n players on a random seed (from the menus or over a running game) and gives the
 * other players a coal mine and a wind turbine at their start, so the owner frames and the RANKING page have content.
 * @param {import('phaser').Game} game @param {() => any} getSession @param {number} n
 */
function startPlayers(game, getSession, n) {
  const state = newGameState(randomSeed(), Array.from({ length: n }, (_, k) => `p${k + 1}`));
  const running = getSession();
  if (running) running.loadGame(state, null);
  else {
    const from = game.scene.getScenes(true).find((s) => s.sys.settings.key !== 'Boot');
    if (!from) return;
    startGame(from, { state, slot: null });
  }
  // The new session exists after the Game scene was created: wait for it, then build for the others.
  const old = running;
  const timer = setInterval(() => {
    const s = getSession();
    if (!s || s === old) return;
    clearInterval(timer);
    for (const c of s.sim.companies.slice(1)) {
      const h = c.p.home;
      c.p.money += 20000;
      c.build('coal-mine', h.i + 12, h.j);
      c.build('wind-turbine', h.i + 4, h.j + 8);
      c.p.money -= 15000;
    }
  }, 200);
}
