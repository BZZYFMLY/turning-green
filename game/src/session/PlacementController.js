// @ts-check
// Placement of a building or an attachment (excavator, vehicles): the ghost preview under the pointer,
// the price/reason shown by the HUD hint, and the build itself. Buildings turn in quarter turns (R / Shift+R
// or the HUD button); the turn is kept for the next placement of the session. Attachments follow their host. Pointer positions come in as
// normalised device coordinates (ndc), so this class knows nothing about Phaser input.
import { reasonText } from '../strings.js';
import { isAttachment } from '../config/attachments.js';

/**
 * @typedef {{ ok: boolean, reason?: string, warning?: string, price: number, fine: number, total: number, host?: number, i?: number, j?: number, co2?: number }} GhostInfo
 *   co2: change of the CO2 emission per minute if built here (placement forecast)
 */

export class PlacementController {
  /** @param {import('./GameSession.js').GameSession} session @param {() => {x: number, y: number}} pointerNdc */
  constructor(session, pointerNdc) {
    this.session = session;
    this.pointerNdc = pointerNdc;
    /** @type {string | null} slug being placed */
    this.slug = null;
    /** @type {GhostInfo | null} what the HUD hint shows */
    this.info = null;
    /** Quarter turns (0..3) of the building being placed. */
    this.rot = 0;
  }

  get sim() { return this.session.sim; }
  get world() { return this.session.world; }
  get active() { return this.slug !== null; }
  /** Attachments stand on fixed places: they cannot be turned. */
  get canRotate() { return this.slug !== null && !isAttachment(this.slug); }

  /** Turns the building being placed by a quarter turn (dir 1 = clockwise, -1 = back). */
  rotate(dir = 1) {
    if (!this.canRotate) return;
    this.rot = (this.rot + dir + 4) % 4;
    this.update(this.pointerNdc());
  }

  start(slug) {
    this.slug = slug;
    this.info = null;
    this.world.setGhost(slug);
    this.update(this.pointerNdc());
  }

  stop() {
    if (!this.slug) return;
    this.slug = null;
    this.info = null;
    this.world.setGhost(null);
  }

  hidePreview() { this.world.hideGhost(); }

  /** Building under the pointer that could take an attachment (pointing at a vehicle means its host). */
  hostUnder(ndc) {
    const id = this.world.unitAt(ndc.x, ndc.y);
    const u = id ? this.sim.unit(id) : null;
    return u?.host ?? u;
  }

  /** Moves the ghost to the pointer and refreshes the hint. */
  update(ndc) {
    if (!this.slug || !this.world.hasGhost) return;
    if (isAttachment(this.slug)) { this.updateAttach(ndc); return; }
    const a = this.world.anchorUnder(ndc.x, ndc.y, this.slug, this.rot);
    if (!a) { this.hidePreview(); return; }
    const chk = this.sim.canPlace(this.slug, a.i, a.j, this.rot);
    this.world.placeGhost(a.i, a.j, !chk.ok ? 'bad' : chk.warning ? 'warn' : 'ok', this.rot);
    // CO2 forecast of this place (J1): what the building adds, or what a scrubber here takes away.
    this.info = { ...chk, i: a.i, j: a.j, co2: this.sim.emissionDelta(this.slug, a.i, a.j, this.rot) };
  }

  /** Excavator / vehicles: the ghost jumps onto a free place of the building under the pointer. */
  updateAttach(ndc) {
    const host = this.hostUnder(ndc);
    const chk = this.sim.canAttach(this.slug, host?.id);
    if (chk.ok) {
      this.world.placeGhostPose(this.world.slotPose(chk.host, chk.slot, this.slug), 'ok');
    } else {
      const g = this.world.groundAt(ndc.x, ndc.y);
      if (!g) this.hidePreview(); else this.world.placeGhostPose({ pos: g, rot: 0 }, 'bad');
    }
    this.info = { ok: chk.ok, reason: chk.reason, price: chk.price, fine: 0, total: chk.total, host: host?.id };
  }

  /** Builds at the pointer. @param {boolean} keepPlacing Shift held: stay in placement mode */
  place(ndc, keepPlacing) {
    const slug = this.slug;
    if (!slug) return;
    let res, pose = null;
    if (isAttachment(slug)) {
      const host = this.hostUnder(ndc)?.id;
      const chk = this.sim.canAttach(slug, host);
      // Refused here at once (multiplayer would send it and learn it a second later).
      if (!chk.ok) { this.session.toast(reasonText(chk.reason), 'bad'); return; }
      pose = this.world.slotPose(chk.host, chk.slot, slug);
      res = this.session.command({ type: 'build', slug, i: 0, j: 0, ...(host ? { host } : {}) });
    } else {
      const a = this.world.anchorUnder(ndc.x, ndc.y, slug, this.rot);
      if (!a) return;
      const chk = this.sim.canPlace(slug, a.i, a.j, this.rot);
      if (!chk.ok) { this.session.toast(reasonText(chk.reason), 'bad'); return; }
      pose = this.world.poseAt(slug, a.i, a.j, this.rot);
      res = this.session.command({ type: 'build', slug, i: a.i, j: a.j, r: this.rot });
    }
    if (!res.ok) { this.session.toast(reasonText(res.reason), 'bad'); return; }
    // Multiplayer: the command runs about a second later; until then the building is shown as placed.
    if (res.pending && res.key && pose) this.world.pending.add(res.key, slug, pose);
    this.session.emit('placed', slug);
    if (keepPlacing) this.update(ndc); else this.stop();
  }
}
