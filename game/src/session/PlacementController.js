// @ts-check
// Placement of a building or an attachment (excavator, vehicles): the ghost preview under the pointer,
// the price/reason shown by the HUD hint, and the build itself. Pointer positions come in as
// normalised device coordinates (ndc), so this class knows nothing about Phaser input.
import { services } from '../services.js';
import { reasonText } from '../strings.js';
import { isAttachment } from '../config/attachments.js';

/**
 * @typedef {{ ok: boolean, reason?: string, warning?: string, price: number, fine: number, total: number, host?: number, i?: number, j?: number }} GhostInfo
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
  }

  get sim() { return this.session.sim; }
  get world() { return this.session.world; }
  get active() { return this.slug !== null; }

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

  hidePreview() { if (this.world.ghost) this.world.ghost.visible = false; }

  /** Building under the pointer that could take an attachment (pointing at a vehicle means its host). */
  hostUnder(ndc) {
    const id = this.world.unitAt(ndc.x, ndc.y);
    const u = id ? this.sim.unit(id) : null;
    return u?.host ?? u;
  }

  /** Moves the ghost to the pointer and refreshes the hint. */
  update(ndc) {
    if (!this.slug || !this.world.ghost) return;
    if (isAttachment(this.slug)) { this.updateAttach(ndc); return; }
    const a = this.world.anchorUnder(ndc.x, ndc.y, this.slug);
    if (!a) { this.hidePreview(); return; }
    const chk = this.sim.canPlace(this.slug, a.i, a.j);
    this.world.placeGhost(a.i, a.j, !chk.ok ? 'bad' : chk.warning ? 'warn' : 'ok');
    this.info = { ...chk, i: a.i, j: a.j };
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
    let res;
    if (isAttachment(slug)) {
      res = this.sim.build(slug, 0, 0, { host: this.hostUnder(ndc)?.id });
    } else {
      const a = this.world.anchorUnder(ndc.x, ndc.y, slug);
      if (!a) return;
      res = this.sim.build(slug, a.i, a.j);
    }
    if (!res.ok) { this.session.toast(reasonText(res.reason), 'bad'); return; }
    services.audio.playPlace();
    if (keepPlacing) this.update(ndc); else this.stop();
  }
}
