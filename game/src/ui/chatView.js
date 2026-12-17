// @ts-check
// The room chat window (spec/multiplayer.md#közösség), the same in the lobby and in the game: the conversation of
// the lobby goes on in the game. Messages show the sender's avatar (no name), the time and the text, newest at the
// bottom; the wheel scrolls back, ▾ jumps to the newest. A text field at the bottom sends with Enter.
import { Ui, T } from './Ui.js';
import { chatDisabled } from '../platform/crazyGames.js';
import { textField } from './domInput.js';
import { drawAvatar } from './avatar.js';
import { S } from '../strings.js';
import { watchChat, sendChat, CHAT_MAX, CHAT_GAP_MS } from '../net/chat.js';

/** The avatar of a sender who is not (or no longer) in the room: grey, so the message is not taken for a player's. */
export const UNKNOWN_SENDER_COLOR = 0x556677;

/** Height of the text field under the messages. */
export const CHAT_FIELD_H = 30;

/** "14:05" of a server time. @param {number} at */
const clock = (at) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * @typedef {{ x: number, y: number, w: number, h: number }} Box
 * @typedef {{ depth?: number, avatar: (uid: string) => { color: number, photo: string | null }, me: string,
 *   onChange?: () => void, onError?: (text: string) => void, readOnly?: boolean }} ChatOptions
 *   onChange: new messages arrived (e.g. to redraw an unread count); onError: a message to show the player;
 *   readOnly: a spectator reads the room's chat but cannot write in it (the rules refuse it)
 */

export class ChatView {
  /**
   * @param {Phaser.Scene} scene @param {import('../net/connection.js').Connection} conn @param {string} code
   * @param {ChatOptions} opt
   */
  constructor(scene, conn, code, opt) {
    this.scene = scene;
    this.conn = conn;
    this.code = code;
    this.opt = opt;
    this.ui = new Ui(scene, opt.depth ?? 36);
    /** @type {import('../net/chat.js').ChatMessage[]} */
    this.messages = [];
    this.scroll = 0;
    /** @type {Box | null} */
    this.box = null;
    /** @type {ReturnType<typeof textField> | null} */
    this.field = null;
    /** server time of the last message seen (null: nothing loaded yet; the first load counts as read) */
    this.seenAt = /** @type {number | null} */ (null);
    this.sent = 0;
    // CrazyGames' settings can turn the chat off (docs/crazy-games/requirements/06-multiplayer.md#chat): no messages
    // are read or sent, the window only says so.
    this.disabled = chatDisabled();
    this.off = this.disabled ? () => {} : watchChat(conn, code, (list) => this.onMessages(list));
  }

  /** Messages of the others not seen yet (while the window is closed). */
  get unread() {
    const seen = this.seenAt ?? Infinity;
    return this.messages.filter((m) => m.at > seen && m.uid !== this.opt.me).length;
  }

  markRead() {
    const last = this.messages[this.messages.length - 1];
    if (last) this.seenAt = last.at;
    else this.seenAt ??= 0;
  }

  /** @param {import('../net/chat.js').ChatMessage[]} list */
  onMessages(list) {
    const first = this.seenAt === null;
    // Keep the window on the same messages while scrolled back (found by key: past CHAT_KEEP the oldest drop off
    // as new ones come); follow the newest otherwise.
    if (this.scroll) {
      const key = this.messages[this.messages.length - 1 - this.scroll]?.key;
      const at = key ? list.findIndex((m) => m.key === key) : -1;
      this.scroll = Math.max(0, Math.min(at >= 0 ? list.length - 1 - at : this.scroll, list.length - 1));
    }
    this.messages = list;
    if (first || this.box) this.markRead();
    if (this.box) this.draw();
    this.opt.onChange?.();
  }

  /**
   * Shows the window in this box (messages above, the field at the bottom), or hides it (null).
   * @param {Box | null} box
   */
  layout(box) {
    const same = box && this.box && this.field && ['x', 'y', 'w', 'h'].every((k) => box[k] === this.box?.[k]);
    if (same) { this.draw(); return; }   // the screen was redrawn: the field keeps its text and focus
    const text = this.field?.value ?? '';
    const focused = !!this.field && document.activeElement === this.field.el;
    this.field?.remove();
    this.field = null;
    this.box = box;
    if (!box) { this.ui.clear(); return; }
    this.markRead();
    if (this.disabled || this.opt.readOnly) { this.draw(); return; }
    this.field = textField(box.x, box.y + box.h - CHAT_FIELD_H, box.w, CHAT_FIELD_H, {
      value: text, size: T.f.sm, maxLength: CHAT_MAX, onEnter: () => this.send(),
    });
    this.field.el.placeholder = S.chat.placeholder;
    if (focused) this.field.el.focus();
    this.draw();
  }

  /** @param {number} by messages (+: older) */
  scrollBy(by) {
    const next = Math.max(0, Math.min(this.messages.length - 1, this.scroll + by));
    if (next !== this.scroll) { this.scroll = next; this.draw(); }
  }

  draw() {
    const ui = this.ui, box = this.box;
    ui.clear();
    if (!box) return;
    const area = { x: box.x, y: box.y, w: box.w, h: box.h - CHAT_FIELD_H - 6 };
    // Wheel up shows older messages, down newer ones.
    ui.zone(area.x, area.y, area.w, area.h).on('wheel', (_p, _dx, dy) => this.scrollBy(dy < 0 ? 1 : -1));
    if (this.opt.readOnly && !this.disabled) {
      ui.text(area.x + area.w / 2, box.y + box.h - CHAT_FIELD_H / 2, S.chat.readOnly, { size: T.f.xs, color: T.c.dim, origin: [0.5, 0.5], wrap: area.w, align: 'center' });
    }
    if (this.disabled || !this.messages.length) {
      ui.text(area.x + area.w / 2, area.y + area.h / 2, this.disabled ? S.chat.disabled : S.chat.empty, { size: T.f.sm, color: T.c.dim, origin: [0.5, 0.5] });
      return;
    }
    let bottom = area.y + area.h;
    for (let k = this.messages.length - this.scroll - 1; k >= 0; k--) {
      const m = this.messages[k];
      // The time's own height: on a small window readableSize() makes it taller than its nominal size.
      const time = ui.text(area.x + 26, 0, clock(m.at), { size: T.f.xs, color: T.c.dim });
      const t = ui.text(area.x + 26, 0, m.body, { size: T.f.sm, wrap: area.w - 30 });
      const head = Math.max(14, Math.ceil(time.height));
      const h = Math.max(22, head + t.height + 2);
      if (bottom - h < area.y) { t.destroy(); time.destroy(); break; }
      const top = bottom - h;
      time.setY(top);
      t.setY(top + head);
      const av = this.opt.avatar(m.uid);
      drawAvatar(ui, area.x + 10, top + 12, 9, av.color, av.photo);
      bottom = top - 4;
    }
    if (this.scroll) {
      ui.button(area.x + area.w - 26, area.y + area.h - 22, 22, 20, '▾', () => { this.scroll = 0; this.draw(); }, { style: 'plain', size: T.f.s, fit: false });
    }
  }

  send() {
    const f = this.field;
    if (!f || !f.value.trim()) return;
    const now = Date.now();
    if (now - this.sent < CHAT_GAP_MS) { this.opt.onError?.(S.chat.tooFast); return; }
    this.sent = now;
    const text = f.value;
    this.scroll = 0;
    // The field is emptied once the message went (a refused one stays, to be sent again).
    sendChat(this.conn, this.code, text)
      .then(() => { if (this.field?.value === text) this.field.value = ''; })
      .catch(() => this.opt.onError?.(S.chat.refused));
  }

  /** Hides the field while something covers the window (a menu, a dialog). @param {boolean} covered */
  cover(covered) {
    const f = this.field;
    if (!f) return;
    const display = covered ? 'none' : '';
    if (f.el.style.display !== display) { f.el.style.display = display; if (covered) f.el.blur(); }
  }

  destroy() {
    this.off();
    this.field?.remove();
    this.field = null;
    this.ui.clear();
  }
}
