// Starts the Firebase emulators of the multiplayer (Auth 9099, Realtime Database 9000, UI 4000) for local testing:
// `npm run emulators`, then `npm run dev:game` with VITE_FIREBASE_EMULATOR=1 in game/.env.local (`npm run dev` does both).
// They listen on every network interface (firebase.json host 0.0.0.0), so the game opened from another computer works.
// The database emulator needs Java 11+. If `java` is not on the PATH (e.g. a shell opened before Java was installed),
// a JDK is looked up in JAVA_HOME and the usual install folders (Eclipse Adoptium / Temurin, Microsoft, Zulu).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { takenEmulatorPorts } from './ports.mjs';

// Already running (another terminal, `npm run mp`, an agent's test)? Then a second copy could not start anyway.
const taken = await takenEmulatorPorts();
if (taken.length) {
  console.error(`The Firebase emulator ports are already in use (${taken.join(', ')}).`);
  console.error('An emulator is probably running in another terminal: use that one, or stop it first (Ctrl+C there).');
  process.exit(1);
}

const env = { ...process.env };
const hasJava = () => spawnSync('java -version', { env, shell: true, stdio: 'ignore' }).status === 0;

if (!hasJava()) {
  const roots = ['C:/Program Files/Eclipse Adoptium', 'C:/Program Files/Microsoft', 'C:/Program Files/Zulu', 'C:/Program Files/Java', '/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];
  const homes = [env.JAVA_HOME, ...roots.flatMap((r) => (existsSync(r) ? readdirSync(r).sort().reverse().map((d) => join(r, d)) : []))]
    .filter(Boolean)
    .flatMap((h) => [h, join(h, 'Contents/Home')]);
  const home = homes.find((h) => existsSync(join(h, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')));
  if (!home) {
    console.error('Java 11+ is needed for the Firebase database emulator: install a JDK (e.g. Temurin, https://adoptium.net).');
    process.exit(1);
  }
  env.JAVA_HOME = home;
  env.PATH = `${join(home, 'bin')}${delimiter}${env.PATH ?? env.Path ?? ''}`;
  if (env.Path) env.Path = env.PATH;
  console.log(`Using Java from ${home}`);
}

const child = spawn('npx --yes firebase-tools@latest emulators:start --only database,auth --project turning-green-game', {
  cwd: join(import.meta.dirname, '..', '..'), env, shell: true, stdio: 'inherit',
});
const stop = () => child.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code ?? 0));
