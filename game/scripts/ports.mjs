// Which of the Firebase emulator ports (firebase.json) are already taken on this machine.
import { connect } from 'node:net';

export const EMULATOR_PORTS = { database: 9000, auth: 9099, ui: 4000 };

/** @param {number} port @returns {Promise<boolean>} something listens on 127.0.0.1:port */
export function portTaken(port) {
  return new Promise((resolve) => {
    const s = connect({ host: '127.0.0.1', port });
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.setTimeout(500, () => done(false));
  });
}

/** @returns {Promise<string[]>} names of the emulator ports in use, e.g. ['database 9000'] */
export async function takenEmulatorPorts() {
  const out = [];
  for (const [name, port] of Object.entries(EMULATOR_PORTS)) if (await portTaken(port)) out.push(`${name} ${port}`);
  return out;
}
