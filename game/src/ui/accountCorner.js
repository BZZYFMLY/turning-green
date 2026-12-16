// The account in the top right corner (spec/main-menu.md, spec/new-game.md#fiók-jobb-felső-sarok): signed out
// SIGN IN WITH GOOGLE and PLAY AS GUEST (and the error of a failed sign-in under them); signed in the profile picture
// in the player's colour, name#tag (click: change the name and colour) and SIGN OUT, for a guest SIGN IN WITH GOOGLE
// instead of SIGN OUT. Without a name yet: a PLAYER NAME button. The Cloudflare build signs in with CrazyGames.
import { T } from './Ui.js';
import { S } from '../strings.js';
import { PLAYER_COLORS } from '../config/players.js';
import { fullName } from '../net/profile.js';
import { drawAvatar } from './avatar.js';
import { cloudflareBackend } from '../net/config.js';
import { crazyGamesBuild } from '../platform/crazyGames.js';

/** The sign-in button's text: Google, or CrazyGames in the Cloudflare build. */
export const signInLabel = () => (cloudflareBackend ? S.account.signInCg : S.account.signIn);

const css = (c) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * Sign-in in the popup, or as a guest. @param {boolean} [guest] PLAY AS GUEST
 * @returns {Promise<string>} '' when signed in, else the error to show
 */
export async function signInMessage(guest = false) {
  try {
    const { signIn, playAsGuest } = await import('../net/connection.js');
    await (guest ? playAsGuest() : signIn());
    return '';
  } catch (e) {
    const text = S.account.errors[e?.code] ?? S.account.errors.failed;
    return e?.detail && e.code === 'failed' ? `${text} (${e.detail})` : text;
  }
}

export async function signOutQuietly() {
  const { signOut } = await import('../net/connection.js');
  await signOut().catch(() => {});
}

/**
 * Draws the corner, right-aligned to `right`, 42 px high from `y`.
 * @param {import('./Ui.js').Ui} ui
 * @param {{ account: import('../net/connection.js').AccountState, busy: boolean, error?: string,
 *   onSignIn: () => void, onGuest: () => void, onSignOut: () => void, onProfile: () => void,
 *   onHover?: (over: boolean) => void, requests?: number, onFriends?: () => void }} o
 */
export function drawAccountCorner(ui, right, y, { account, busy, error = '', onSignIn, onGuest, onSignOut, onProfile, onHover = () => {}, requests = 0, onFriends = null }) {
  if (!account.ready) return;
  const A = S.account;
  if (!account.uid) {
    ui.button(right - 280, y, 280, 42, busy ? A.signingIn : signInLabel(), onSignIn, { style: 'outline', size: T.f.m, enabled: !busy });
    ui.button(right - 280 - 12 - 200, y, 200, 42, A.guest, onGuest, { style: 'outline', size: T.f.m, enabled: !busy });
    if (error) ui.text(right, y + 50, error, { size: T.f.sm, color: T.c.bad, wrap: 420, align: 'right', origin: [1, 0] });
    return;
  }
  // A guest signs in (keeping the name on Google); an account signs out, except in the CrazyGames package: CrazyGames
  // does not allow signing out in the game (docs/crazy-games/requirements/05-account-integration.md#logout--account-linking).
  const bw = account.guest ? 280 : crazyGamesBuild ? 0 : 130;
  if (account.guest) ui.button(right - bw, y, bw, 42, busy ? A.signingIn : signInLabel(), onSignIn, { style: 'outline', size: T.f.m, enabled: !busy });
  else if (bw) ui.button(right - bw, y, bw, 42, A.signOut, onSignOut, { style: 'outline', size: T.f.m });
  if (error) ui.text(right, y + 50, error, { size: T.f.sm, color: T.c.bad, wrap: 420, align: 'right', origin: [1, 0] });
  const p = account.profile;
  if (!p) {
    if (account.profileKnown) ui.button(right - bw - (bw ? 12 : 0) - 200, y, 200, 42, A.profileTitle, onProfile, { style: 'filled', size: T.f.m });
    return;
  }
  // FRIENDS, with the number of requests waiting (spec/multiplayer.md#közösség).
  let x = right - bw;
  if (onFriends) {
    const fw = requests ? 170 : 130;
    x -= (bw ? 12 : 0) + fw;
    ui.button(x, y, fw, 42, S.friends.button(requests), onFriends, { style: requests ? 'filled' : 'outline', size: T.f.m });
  }
  const color = PLAYER_COLORS[p.color] ?? PLAYER_COLORS[0];
  const t = ui.text(x - 18, y + 21, fullName(p), { size: T.f.l, bold: true, color: css(color), origin: [1, 0.5] });
  drawAvatar(ui, Math.round(t.x - t.width - 22), y + 21, 15, color, account.photo);
  const z = ui.zone(Math.round(t.x - t.width - 40), y, Math.round(t.width + 44), 42);
  z.on('pointerdown', onProfile);
  z.on('pointerover', () => onHover(true));
  z.on('pointerout', () => onHover(false));
}
