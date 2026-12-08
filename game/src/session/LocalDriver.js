// @ts-check
// Single player: a command is checked and applied to the local Simulation at once, as before the command layer.
// The multiplayer driver (plans/multiplayer-plan-firebase-only.md, LedgerDriver) offers the same submit() but writes
// the command into the room's command log and answers { ok: true, pending: true }.
import { parseCommand, applyCommand } from '../sim/commands.js';

export class LocalDriver {
  /** @param {import('../sim/simulation.js').Simulation} sim */
  constructor(sim) { this.sim = sim; }

  /**
   * @param {import('../sim/commands.js').Command} cmd
   * @returns {import('../sim/commands.js').CommandResult}
   */
  submit(cmd) {
    const c = parseCommand(cmd);
    if (!c) return { ok: false, reason: 'invalidCommand' };
    return applyCommand(this.sim, c);
  }

  dispose() {}
}
