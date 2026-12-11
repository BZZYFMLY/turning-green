// `npm run dev` (and its old name `npm run mp`): the game's dev server with the local multiplayer in one command.
// Starts the Firebase emulators (scripts/emulators.mjs) and, once they are ready, the dev server (`npm run dev:game`,
// Vite with --host: other computers of the network can open it, and the game finds the emulators on the same host,
// src/net/connection.js). Ctrl+C stops both, including the emulator's Java process. Then open the game in two browser
// tabs or on two computers: every tab is a new player (NEW GAME → MULTIPLAYER).
// Without VITE_FIREBASE_EMULATOR=1 in .env.local (or .env), or if the emulators cannot start (no Java), only the game
// starts. `--ai`: the agents' dev server (`npm run dev:ai`, AGENTS.md).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { takenEmulatorPorts, EMULATOR_PORTS } from './ports.mjs';

const root = join(import.meta.dirname, '..');
/** @type {import('node:child_process').ChildProcess[]} */
const children = [];
let stopping = false;

/** @param {(code: number | null) => boolean} [onExit] returns true if it handled the exit (the rest keeps running) */
function run(label, command, onLine, onExit) {
  const child = spawn(command, { cwd: root, shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
  const prefix = (chunk) => String(chunk).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => { console.log(`[${label}] ${l}`); onLine?.(l); });
  child.stdout?.on('data', prefix);
  child.stderr?.on('data', prefix);
  child.on('exit', (code) => {
    if (stopping) return;
    console.log(`[${label}] stopped (${code ?? 'signal'})`);
    if (!onExit?.(code)) stop(code ?? 1);
  });
  children.push(child);
  return child;
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null || !c.pid) continue;
    // A shell child has its own children (npx, vite, java): stop the whole tree.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else { try { process.kill(-c.pid, 'SIGINT'); } catch { c.kill('SIGINT'); } }
  }
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

const startGame = () => run('game', process.argv.includes('--ai') ? 'npm run dev:ai' : 'npm run dev:game');   // --ai: the agents' port (AGENTS.md)

/** The game is set to use the emulators: VITE_FIREBASE_EMULATOR=1 in .env.local or .env (as Vite reads them). */
const wantsEmulator = ['.env.local', '.env'].some((f) => {
  const p = join(root, f);
  return existsSync(p) && /^\s*VITE_FIREBASE_EMULATOR\s*=\s*['"]?1['"]?\s*$/m.test(readFileSync(p, 'utf8'));
});

const taken = await takenEmulatorPorts();
if (!wantsEmulator) {
  console.log('[mp] No VITE_FIREBASE_EMULATOR=1 in .env.local: the game starts without the emulators.');
  startGame();
} else if (taken.length === Object.keys(EMULATOR_PORTS).length) {
  console.log('[mp] The Firebase emulators are already running: only the game starts.');
  startGame();
} else if (taken.length) {
  console.error(`[mp] Some emulator ports are taken by something else (${taken.join(', ')}): free them first.`);
  process.exit(1);
} else {
  let gameStarted = false;
  run('emulators', 'node scripts/emulators.mjs', (line) => {
    if (gameStarted || !line.includes('All emulators ready')) return;
    gameStarted = true;
    startGame();
  }, () => {
    // The emulators did not start (e.g. no Java): the game still starts, single player works, multiplayer does not.
    if (gameStarted) return false;
    gameStarted = true;
    console.log('[mp] The emulators did not start: the game starts without them (multiplayer will not connect).');
    startGame();
    return true;
  });
}
