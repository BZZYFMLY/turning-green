// `npm run mp`: local multiplayer testing in one command. Starts the Firebase emulators (scripts/emulators.mjs) and,
// once they are ready, the game's dev server (`npm run dev`). Ctrl+C stops both, including the emulator's Java
// process. Then open the game in two browser tabs: every tab is a new player (NEW GAME → MULTIPLAYER).
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { takenEmulatorPorts, EMULATOR_PORTS } from './ports.mjs';

const root = join(import.meta.dirname, '..');
/** @type {import('node:child_process').ChildProcess[]} */
const children = [];
let stopping = false;

function run(label, command, onLine) {
  const child = spawn(command, { cwd: root, shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
  const prefix = (chunk) => String(chunk).split(/\r?\n/).filter((l) => l.trim()).forEach((l) => { console.log(`[${label}] ${l}`); onLine?.(l); });
  child.stdout?.on('data', prefix);
  child.stderr?.on('data', prefix);
  child.on('exit', (code) => { if (!stopping) { console.log(`[${label}] stopped (${code ?? 'signal'})`); stop(code ?? 1); } });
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

const startGame = () => run('game', process.argv.includes('--ai') ? 'npm run dev:ai' : 'npm run dev');   // --ai: the agents' port (AGENTS.md)

const taken = await takenEmulatorPorts();
if (taken.length === Object.keys(EMULATOR_PORTS).length) {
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
  });
}
