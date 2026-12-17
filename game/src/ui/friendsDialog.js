// FRIENDS window (spec/multiplayer.md#közösség): add a friend by name#tag; the requests received (ACCEPT / DECLINE /
// BLOCK), the requests sent (CANCEL), the friends with their state (REMOVE / BLOCK) and the blocked players
// (UNBLOCK), in one scrolling list.
// Opened from the account corner (main menu, new game screen).
// The CrazyGames package: the CrazyGames friends (cgFriends/, net/friends.js), no name#tag requests; BLOCK stays.
import { Ui, T } from './Ui.js';
import { S } from '../strings.js';
import { textField } from './domInput.js';
import { confirmDialog } from './dialogs.js';
import { drawAvatar } from './avatar.js';
import { PLAYER_COLORS } from '../config/players.js';
import { followFriends } from '../net/friends.js';
import { starHandle } from '../net/profanity.js';
import { crazyGamesBuild } from '../platform/crazyGames.js';

const ROW = 48;
const HEAD = 34;
const STATE_COLOR = { online: T.c.good, lobby: T.c.accent, game: T.c.warn, offline: T.c.dim };

/** @param {Phaser.Scene} scene @param {{ onClose?: () => void }} [opt] @returns {{ close: () => void }} */
export function openFriends(scene, { onClose = () => {} } = {}) {
  const F = S.friends;
  const ui = new Ui(scene, 1600);
  /** @type {import('../net/friends.js').FriendsView} */
  let view = { uid: null, net: null, data: null };
  let message = '', bad = false, busy = false, closed = false, top = 0;
  let field = null;
  const rebuild = () => scene.time.delayedCall(0, () => { if (!closed) build(); });
  const offFriends = followFriends((v) => { view = v; rebuild(); });
  const dispose = () => { if (closed) return; closed = true; offFriends(); field?.remove(); field = null; scene.input.off('wheel', onWheel); scene.scale.off('resize', onResize); };
  const close = () => { dispose(); scene.time.delayedCall(0, () => ui.clear()); onClose(); };
  scene.events.once('shutdown', dispose);
  let listRect = null;
  const onWheel = (p, _o, _dx, dy) => {
    const r = listRect;
    if (!r || p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return;
    top = Math.max(0, top + Math.sign(dy));
    rebuild();
  };
  scene.input.on('wheel', onWheel);
  // A resize (the CrazyGames frame settling, a window change) rebuilds the dialog, so the DOM field follows its row.
  const onResize = () => rebuild();
  scene.scale.on('resize', onResize);

  /** A friend's name: name#tag, or the CrazyGames username of a CrazyGames friend not yet in the game. */
  const handle = (p, cg = null) => (p ? starHandle(`${p.name}#${p.tag}`) : cg ? starHandle(cg) : F.unknown);
  /** Runs a friends action; errors and results go to the message line. */
  const act = async (fn, done = '') => {
    if (busy || !view.net) return;
    busy = true;
    rebuild();
    try {
      const out = await fn(await import('../net/friends.js'), view.net);
      message = typeof out === 'string' ? out : done;
      bad = false;
    } catch (e) {
      message = F.errors[e?.code] ?? F.errors.failed;
      bad = true;
    } finally {
      busy = false;
      rebuild();
    }
  };
  const send = () => {
    const text = field?.value ?? '';
    act(async (m, net) => {
      const r = await m.sendFriendRequest(net, text);
      if (field) field.value = '';
      return r === 'accepted' ? F.accepted(text.trim()) : F.sent(text.trim());
    });
  };

  function build() {
    ui.clear();
    const W = scene.scale.width, H = scene.scale.height;
    const m = ui.modal(Math.min(780, W - 40), Math.min(660, H - 40), { title: F.title });
    ui.button(m.x + m.w - 46, m.y + 14, 32, 32, 'X', close, { style: 'plain', size: T.f.lg });
    let y = m.y + 64;
    if (crazyGamesBuild) {
      ui.text(m.x + 24, y, F.crazyNote, { size: T.f.sm, color: T.c.dim, wrap: m.w - 48 });
      y += 40;
      if (message) ui.text(m.x + 24, y, message, { size: T.f.sm, color: bad ? T.c.bad : T.c.good, wrap: m.w - 48 });
      y += 30;
    } else {
      ui.text(m.x + 24, y, F.addLabel, { size: T.f.sm, bold: true, color: T.c.accent });
      y += 22;
      const fw = m.w - 48 - 160;
      if (!field) {
        field = textField(m.x + 24, y, fw, 44, { size: T.f.l, maxLength: 21, onInput: () => field?.setInvalid(false), onEnter: send });
        field.el.placeholder = F.placeholder;
      } else field.place(m.x + 24, y, fw, 44);
      field.setInvalid(bad && !!message);
      ui.button(m.x + m.w - 24 - 148, y, 148, 44, F.send, send, { style: 'filled', size: T.f.ml, enabled: !busy && !!view.net });
      y += 52;
      if (message) ui.text(m.x + 24, y, message, { size: T.f.sm, color: bad ? T.c.bad : T.c.good, wrap: m.w - 48 });
      y += 30;
    }

    // The list: requests received and sent, friends, blocked players.
    const lx = m.x + 24, lw = m.w - 48, ly = y, lh = m.y + m.h - 20 - y;
    listRect = { x: lx, y: ly, w: lw, h: lh };
    ui.rect(lx, ly, lw, lh, T.panel, 0.55, { radius: 8 });
    const d = view.data;
    if (!d) { ui.text(lx + 16, ly + 14, F.loading, { size: T.f.m, color: T.c.dim }); return; }
    /** @type {{ h: number, draw: (y: number) => void }[]} */
    const rows = [];
    const header = (text) => rows.push({ h: HEAD, draw: (ry) => ui.text(lx + 14, ry + 10, text, { size: T.f.sm, bold: true, color: T.c.accent }) });
    const person = (p, sub, subColor, buttons, cg = null) => rows.push({
      h: ROW,
      draw: (ry) => {
        ui.rect(lx + 6, ry, lw - 12, ROW - 4, T.panel2, 1, { radius: 6 });
        const color = p ? PLAYER_COLORS[p.color] ?? PLAYER_COLORS[0] : 0x556677;
        drawAvatar(ui, lx + 30, ry + (ROW - 4) / 2, 15, color, p?.photo);
        ui.text(lx + 54, ry + (sub ? 5 : 13), handle(p, cg), { size: T.f.ml, bold: true, color: `#${color.toString(16).padStart(6, '0')}` });
        if (sub) ui.text(lx + 54, ry + 25, sub, { size: T.f.s, bold: true, color: subColor });
        let bx = lx + lw - 12;
        for (const [label, onClick, style] of buttons.slice().reverse()) {
          bx -= 112;
          ui.button(bx, ry + 6, 106, 32, label, onClick, { style, size: T.f.s, enabled: !busy });
        }
      },
    });
    if (d.requests.length && !crazyGamesBuild) {
      header(F.requests(d.requests.length));
      for (const r of d.requests) {
        person(r.profile, '', T.c.dim, [
          [F.accept, () => act((m2, net) => m2.acceptFriend(net, r.uid), F.accepted(handle(r.profile))), 'filled'],
          [F.decline, () => act((m2, net) => m2.declineFriend(net, r.uid)), 'outline'],
          [F.block, () => confirmDialog(scene, F.confirmBlock(handle(r.profile)), () => act((m2, net) => m2.blockPlayer(net, r.uid))), 'danger'],
        ]);
      }
    }
    if (d.sent.length && !crazyGamesBuild) {
      header(F.sentList(d.sent.length));
      for (const r of d.sent) person(r.profile, F.pending, T.c.dim, [[F.cancel, () => act((m2, net) => m2.cancelFriendRequest(net, r.uid)), 'outline']]);
    }
    header(F.list(d.friends.length));
    if (!d.friends.length) rows.push({ h: 52, draw: (ry) => ui.text(lx + 14, ry + 4, crazyGamesBuild ? F.crazyNone : F.none, { size: T.f.sm, color: T.c.dim, wrap: lw - 28 }) });
    for (const f of d.friends) {
      // A CrazyGames friend (only that) cannot be removed here: the friendship is on CrazyGames.
      const name = handle(f.profile, f.cg);
      person(f.profile, f.cg !== null && !f.own ? `${F.states[f.state]} · ${F.crazyFriend}` : F.states[f.state], STATE_COLOR[f.state], [
        ...(f.own ? [[F.remove, () => confirmDialog(scene, F.confirmRemove(name), () => act((m2, net) => m2.removeFriend(net, f.uid))), 'outline']] : []),
        [F.block, () => confirmDialog(scene, F.confirmBlock(name), () => act((m2, net) => m2.blockPlayer(net, f.uid))), 'danger'],
      ], f.cg);
    }
    if (d.blocked.length) {
      header(F.blocked(d.blocked.length));
      for (const b of d.blocked) person(b.profile, '', T.c.dim, [[F.unblock, () => act((m2, net) => m2.unblockPlayer(net, b.uid)), 'outline']]);
    }
    // Scrolling: rows from `top` as long as they fit.
    const total = rows.length;
    let fit = 0, sum = 0;
    for (let k = total - 1; k >= 0 && sum + rows[k].h <= lh - 16; k--) { sum += rows[k].h; fit++; }
    const maxTop = Math.max(0, total - fit);
    top = Math.min(top, maxTop);
    let ry = ly + 8;
    for (let k = top; k < total && ry + rows[k].h <= ly + lh - 8; k++) { rows[k].draw(ry); ry += rows[k].h; }
    if (maxTop > 0) {
      ui.button(lx + lw - 76, ly - 34, 34, 28, '▲', () => { top = Math.max(0, top - 1); rebuild(); }, { style: 'outline', size: T.f.s, enabled: top > 0 });
      ui.button(lx + lw - 36, ly - 34, 34, 28, '▼', () => { top += 1; rebuild(); }, { style: 'outline', size: T.f.s, enabled: top < maxTop });
    }
  }
  build();
  return { close };
}
