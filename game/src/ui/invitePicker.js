// INVITE FRIENDS window of the lobby (spec/new-game.md#lobby): the friends with their state; INVITE sends an invite
// to the room (net/invites.js). A friend already in the room is marked, an invited one shows INVITED.
import { Ui, T } from './Ui.js';
import { S } from '../strings.js';
import { drawAvatar } from './avatar.js';
import { PLAYER_COLORS } from '../config/players.js';
import { watchFriends } from '../net/friends.js';
import { sendInvite } from '../net/invites.js';
import { starHandle } from '../net/profanity.js';

const ROW = 52;
const STATE_COLOR = { online: T.c.good, lobby: T.c.accent, game: T.c.warn, offline: T.c.dim };

/**
 * @param {Phaser.Scene} scene @param {import('../net/connection.js').Connection} conn @param {string} code
 * @param {{ inRoom: () => Set<string>, onClose?: () => void }} opt
 * @returns {{ close: () => void, refresh: () => void }}
 */
export function openInvitePicker(scene, conn, code, { inRoom, onClose = () => {} }) {
  const I = S.invites;
  const ui = new Ui(scene, 1600);
  /** @type {import('../net/friends.js').FriendsData | null} */
  let data = null;
  /** @type {Set<string>} */
  const invited = new Set();
  let message = '', closed = false, top = 0;
  const rebuild = () => scene.time.delayedCall(0, () => { if (!closed) build(); });
  const off = watchFriends(conn, (d) => { data = d; rebuild(); });
  const dispose = () => { if (closed) return; closed = true; off(); };
  const close = () => { dispose(); scene.time.delayedCall(0, () => ui.clear()); onClose(); };
  scene.events.once('shutdown', dispose);

  const invite = (uid) => {
    invited.add(uid);
    message = '';
    rebuild();
    sendInvite(conn, uid, code).catch(() => { invited.delete(uid); message = I.failed; rebuild(); });
  };

  function build() {
    ui.clear();
    const H = scene.scale.height;
    const m = ui.modal(620, Math.min(560, H - 40), { title: I.pickTitle });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', close, { style: 'plain', size: T.f.lg });
    const lx = m.x + 24, lw = m.w - 48, ly = m.y + 64, lh = m.h - 64 - (message ? 48 : 24);
    ui.rect(lx, ly, lw, lh, T.panel, 0.55, { radius: 8 });
    if (message) ui.text(lx, m.y + m.h - 38, message, { size: T.f.sm, color: T.c.bad });
    if (!data) { ui.text(lx + 16, ly + 14, S.friends.loading, { size: T.f.m, color: T.c.dim }); return; }
    if (!data.friends.length) { ui.text(lx + 16, ly + 14, I.noFriends, { size: T.f.m, color: T.c.dim, wrap: lw - 32 }); return; }
    const here = inRoom();
    for (const id of here) invited.delete(id);   // joined: if they leave again, they can be invited again
    const visible = Math.max(1, Math.floor((lh - 16) / ROW));
    const maxTop = Math.max(0, data.friends.length - visible);
    top = Math.min(top, maxTop);
    data.friends.slice(top, top + visible).forEach((f, k) => {
      const ry = ly + 8 + k * ROW;
      ui.rect(lx + 6, ry, lw - 12, ROW - 6, T.panel2, 1, { radius: 6 });
      const p = f.profile;
      const color = p ? PLAYER_COLORS[p.color] ?? PLAYER_COLORS[0] : 0x556677;
      drawAvatar(ui, lx + 30, ry + (ROW - 6) / 2, 15, color, p?.photo);
      ui.text(lx + 54, ry + 5, p ? starHandle(`${p.name}#${p.tag}`) : f.cg ? starHandle(f.cg) : S.friends.unknown, { size: T.f.ml, bold: true, color: `#${color.toString(16).padStart(6, '0')}` });
      ui.text(lx + 54, ry + 25, S.friends.states[f.state], { size: T.f.s, bold: true, color: STATE_COLOR[f.state] });
      const inside = here.has(f.uid);
      const label = inside ? I.inRoom : invited.has(f.uid) ? I.invited : I.invite;
      ui.button(lx + lw - 12 - 130, ry + 7, 130, 32, label, () => invite(f.uid), { style: inside || invited.has(f.uid) ? 'outline' : 'filled', size: T.f.sm, enabled: !inside && !invited.has(f.uid) });
    });
    if (maxTop > 0) {
      ui.button(m.x + m.w - 130, m.y + 16, 34, 28, '▲', () => { top = Math.max(0, top - 1); rebuild(); }, { style: 'outline', size: T.f.s, enabled: top > 0 });
      ui.button(m.x + m.w - 92, m.y + 16, 34, 28, '▼', () => { top += 1; rebuild(); }, { style: 'outline', size: T.f.s, enabled: top < maxTop });
    }
  }
  build();
  return { close, refresh: rebuild };
}
