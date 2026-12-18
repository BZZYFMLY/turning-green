// New game screen (spec/new-game.md), opened by NEW GAME in the main menu.
// SINGLE PLAYER: the map seed with a dice button and START, then the three save cards of this computer with
// CONTINUE (moved here from the main menu).
// MULTIPLAYER (only when Firebase is set, src/net/config.js): on the left, create a room (seed, public or private)
// or join any room by its code; on the right, the scrolling, live list of open public rooms with a JOIN button
// each. All of them go to the lobby (LobbyScene). If this tab is a player of a running game (after a reload), a bar
// above the list returns to it (net/rooms.js findMyGame).
// The Google account (spec/new-game.md#fiók-jobb-felső-sarok) is in the top right corner on both tabs: SIGN IN WITH
// GOOGLE, or the player's colour, name#tag (click: change them) and SIGN OUT. MULTIPLAYER needs the account and a
// player name: signed out the tab only offers the sign-in, and after the first sign-in the name window opens. Local testing runs on the Firebase emulator. The account corner, cloud saves,
// quick match and public rooms come with phases 5–6. Without Firebase this screen has no tabs.
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { drawSaveCards, confirmDialog } from '../ui/dialogs.js';
import { drawCloudList, cloudListHeight } from '../ui/cloudList.js';
import { followCloudSaves } from '../net/cloudSaves.js';
import { textField } from '../ui/domInput.js';
import { slotInfo, loadSlot } from '../state/saveStore.js';
import { S } from '../strings.js';
import { settings } from '../state/settingsStore.js';
import { parseSeed, randomSeed } from '../state/seed.js';
import { firebaseConfigured, useEmulator } from '../net/config.js';
import { MAX_PLAYERS } from '../sim/simulation.js';
import { MIN_PLAYERS, ROOM_NAME_MAX, roomNameProblem } from '../net/rooms.js';
import { starProfanity, starHandle } from '../net/profanity.js';
import { watchAccount, accountState } from '../net/connection.js';
import { crazyGamesBuild } from '../platform/crazyGames.js';
import { nameProblem, NAME_MAX, CG_NAME_MAX } from '../net/profile.js';
import { PLAYER_COLORS } from '../config/players.js';
import { drawAccountCorner, signInMessage, signOutQuietly, signInLabel } from '../ui/accountCorner.js';
import { openFriends } from '../ui/friendsDialog.js';
import { followFriends } from '../net/friends.js';
import { WORLD_SIZES, DEFAULT_WORLD_SIZE } from '../config/worldSizes.js';
import { startGame } from './MapLoadScene.js';


/** The map size chosen last (while the page is open): a new game screen starts with it. */
let lastWorldSize = /** @type {import('../config/worldSizes.js').WorldSize} */ (DEFAULT_WORLD_SIZE);

export class NewGameScene extends Phaser.Scene {
  constructor() { super('NewGame'); }

  /** @param {{ tab?: 'single' | 'multi', notice?: string }} [data] */
  init(data) {
    /** @type {'single' | 'multi'} */
    this.tab = firebaseConfigured() && data?.tab === 'multi' ? 'multi' : 'single';
    /** a message from the lobby (e.g. the creator closed the room) */
    this.notice = data?.notice ?? '';
    /** opened from the main menu's name: the name window opens */
    this.editProfile = !!data?.editProfile;
    /** an accepted invite or a room link: this room is joined as soon as the player is signed in with a name */
    this.joinCode = typeof data?.joinCode === 'string' ? data.joinCode : null;
    /** CrazyGames' instant multiplayer: a new private room with the default settings, once signed in with a name */
    this.instant = !!data?.instant;
    /** @type {string | null} the note shown while a linked room waits for the sign-in */
    this.linkNote = null;
  }

  create() {
    this.ui = new Ui(this);
    this.codeText = '';
    this.codeField = null;
    this.busy = false;
    this.netError = this.notice;
    /** @type {import('../net/rooms.js').Visibility} visibility of a room created here */
    this.visibility = 'public';
    /** name and place count of a room created here ('' name: the default, the player's name) */
    this.roomName = '';
    this.roomSize = MAX_PLAYERS;
    this.nameRoomField = null;
    /** @type {import('../net/rooms.js').PublicRoom[] | null} the open public rooms (null: loading) */
    this.rooms = null;
    /** @type {{ code: string, meta: any } | null} the running game this tab can return to */
    this.myGame = null;
    this.roomScroll = 0;
    this.conn = null;
    this.offRooms = null;
    /** the room list is drawn on its own layer, so a live update does not rebuild the text fields */
    this.listUi = new Ui(this, 1);
    this.listRect = null;
    this.input.on('wheel', (p, _over, _dx, dy) => {
      const r = this.listRect;
      if (this.tab !== 'multi' || !r || p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) return;
      this.scrollRooms(Math.sign(dy));
    });
    this.seedText = String(randomSeed());
    /** the map's size for a new game or room (spec/new-game.md#pályaméret), kept while the page is open */
    this.worldSize = lastWorldSize;
    this.selected = null;
    this.error = '';
    this.field = null;
    this.needsBuild = true;
    this.onResize = () => { this.needsBuild = true; };
    this.scale.on('resize', this.onResize);
    this.offLang = settings.on((k) => { if (k === 'language') this.needsBuild = true; });
    this.input.keyboard.on('keydown-ESC', () => (this.friendsDlg ? this.friendsDlg.close() : this.profileOpen ? this.closeProfile() : this.back()));
    // The Google account and the player's profile (only when Firebase is set).
    /** @type {import('../net/connection.js').AccountState} */
    this.account = accountState();
    this.authBusy = false;
    this.profileOpen = false;
    this.profileName = '';
    this.profileColor = 0;
    this.profileError = '';
    this.profileBusy = false;
    this.nameField = null;
    /** the name window, above everything */
    this.profileUi = new Ui(this, 50);
    this.offAccount = firebaseConfigured() ? watchAccount((a) => this.onAccount(a)) : null;
    // The account's cloud saves above the local cards (spec/new-game.md#felhős-mentések-belépve).
    /** @type {import('../net/cloudSaves.js').CloudView} */
    this.cloud = { uid: null, net: null, saves: undefined };
    /** @type {string | null} the selected cloud save (a local card and a cloud row are never both selected) */
    this.cloudSel = null;
    this.cloudScroll = { top: 0 };
    this.loadingSave = false;
    // The friend requests waiting, for the FRIENDS button; the FRIENDS window (its text field hides the screen's ones).
    this.requests = 0;
    this.friendsDlg = null;
    this.offFriends = firebaseConfigured() ? followFriends((v) => {
      const n = crazyGamesBuild ? 0 : v.data?.requests.length ?? 0;
      if (n !== this.requests) { this.requests = n; this.needsBuild = true; }
    }) : null;
    this.offCloud = firebaseConfigured() ? followCloudSaves((v) => {
      this.cloud = v;
      if (this.cloudSel && !v.saves?.some((c) => c.id === this.cloudSel)) this.cloudSel = null;
      if (this.tab !== 'multi') this.needsBuild = true;
    }) : null;
    // An accepted invite (InviteScene) or a room link: join its room, which opens the lobby; the code waits in the
    // code field until the player is signed in and has a name.
    if (this.joinCode || this.instant) {
      if (this.joinCode) this.codeText = this.joinCode;
      this.time.delayedCall(0, () => this.joinPending());
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offLang();
      this.scale.off('resize', this.onResize);
      this.field?.remove();
      this.field = null;
      this.codeField?.remove();
      this.codeField = null;
      this.nameRoomField?.remove();
      this.nameRoomField = null;
      this.offRooms?.();
      this.offRooms = null;
      this.offAccount?.();
      this.offAccount = null;
      this.offCloud?.();
      this.offCloud = null;
      this.offFriends?.();
      this.offFriends = null;
      this.nameField?.remove();
      this.nameField = null;
    });
  }

  /** The account changed (sign-in, sign-out, profile). @param {import('../net/connection.js').AccountState} a */
  onAccount(a) {
    const before = this.account?.uid ?? null;
    this.account = a;
    if (a.uid !== before) {
      // Another account (or none): the connection, the room list and the remembered game were the old one's.
      this.offRooms?.();
      this.offRooms = null;
      this.rooms = null;
      this.conn = null;
      this.myGame = null;
      this.netError = this.deletedNote ?? '';
      this.deletedNote = null;
      this.profileOpen = false;
      this.deleteAsk = false;
    }
    // The first sign-in: the player chooses a name before anything else (not while the account is being deleted).
    // CrazyGames account (CrazyGames package): the name is its username, saved without asking (net/connection.js).
    if (a.uid && a.profileKnown && !a.profile && !a.autoNaming && !this.profileOpen && !this.deleting) this.openProfile();
    if (this.editProfile && a.profile && !this.profileOpen) { this.editProfile = false; this.openProfile(); }
    this.joinPending();
    this.needsBuild = true;
  }

  /** The room of an invite or a link is joined once the player is signed in with a name. */
  joinPending() {
    if (this.instant && !this.joinCode && this.sys.isActive() && this.account.uid && this.account.profile) {
      this.instant = false;
      this.visibility = 'private';
      this.createRoom();
      return;
    }
    if (!this.joinCode || !this.sys.isActive()) return;
    if (!this.account.uid || !this.account.profile) {
      if (this.account.ready && !this.netError) this.netError = this.linkNote = S.newGameScreen.linkWaiting(this.joinCode);
      return;
    }
    const code = this.joinCode;
    this.joinCode = null;
    if (this.netError === this.linkNote) this.netError = '';
    this.linkNote = null;
    this.joinRoom(code);
  }

  /** @param {boolean} [guest] PLAY AS GUEST */
  async signIn(guest = false) {
    if (this.authBusy) return;
    this.authBusy = true;
    this.netError = '';
    this.needsBuild = true;
    const error = await signInMessage(guest);
    if (this.sys.isActive()) this.netError = error;
    this.authBusy = false;
    this.needsBuild = true;
  }

  signOut() { signOutQuietly(); }

  openProfile() {
    const p = this.account.profile;
    this.profileOpen = true;
    this.profileName = p?.name ?? '';
    this.profileColor = p?.color ?? Math.floor(Math.random() * PLAYER_COLORS.length);
    this.profileError = '';
    this.deleteAsk = false;
    this.needsBuild = true;
  }

  /**
   * DELETE ACCOUNT, confirmed: Google confirms the account in a popup, then the account and all of its data go
   * (net/account.js). The screen then shows the signed-out state with a note.
   */
  async deleteAccount() {
    if (this.deleting) return;
    const A = S.account;
    this.deleting = true;
    this.profileError = '';
    this.needsBuild = true;
    try {
      const { deleteAccount } = await import('../net/connection.js');
      this.deletedNote = A.deleted;
      await deleteAccount();
      if (!this.account.uid) { this.netError = A.deleted; this.deletedNote = null; }
      // CrazyGames: the player is signed in again at once (net/cf/auth.js deleteUser).
      if (crazyGamesBuild) { this.netError = A.crazy.deleted; this.deletedNote = null; }
      this.profileOpen = false;
      this.deleteAsk = false;
    } catch (e) {
      this.deletedNote = null;
      this.profileError = e?.code === 'popup' ? A.deletePopup : A.deleteFailed;
    } finally {
      this.deleting = false;
      this.needsBuild = true;
    }
  }

  /** Closes the name window; not before the first name is chosen (multiplayer needs it). */
  closeProfile() {
    if (!this.account.profile || this.profileBusy || this.deleting) return;
    if (this.deleteAsk) { this.deleteAsk = false; this.profileError = ''; this.needsBuild = true; return; }
    this.profileOpen = false;
    this.needsBuild = true;
  }

  async saveProfile() {
    if (this.profileBusy) return;
    const A = S.account;
    // CrazyGames package: the name is given (the CrazyGames username or Guest), only the colour is chosen here.
    const crazy = this.account.crazyName;
    if (crazy) this.profileName = crazy;
    const problem = nameProblem(this.profileName, crazy ? CG_NAME_MAX : undefined);
    if (problem) { this.profileError = A.nameErrors[problem]; this.nameField?.setInvalid(true); this.needsBuild = true; return; }
    this.profileBusy = true;
    this.profileError = '';
    this.needsBuild = true;
    try {
      const [{ connect }, { saveProfile }] = await Promise.all([import('../net/connection.js'), import('../net/profile.js')]);
      await saveProfile(await connect(), { name: this.profileName, color: this.profileColor, max: crazy ? CG_NAME_MAX : undefined });
      this.profileOpen = false;
    } catch (e) {
      this.profileError = e?.message === 'taken' ? A.nameErrors.taken : A.nameErrors.failed;
    } finally {
      this.profileBusy = false;
      this.needsBuild = true;
    }
  }

  update() {
    if (this.needsBuild) { this.needsBuild = false; this.build(); }
  }

  build() {
    this.buildScreen();
    // The name window covers the screen: the text fields below it (seed, room code) are hidden meanwhile.
    for (const f of [this.field, this.codeField, this.nameRoomField]) if (f) f.el.style.display = this.profileOpen || this.friendsDlg ? 'none' : '';
    this.buildProfile();
  }

  buildScreen() {
    this.hint = null;
    const ui = this.ui;
    const N = S.newGameScreen;
    const hadFocus = this.field && document.activeElement === this.field.el;
    const codeFocus = this.codeField && document.activeElement === this.codeField.el;
    const nameFocus = this.nameRoomField && document.activeElement === this.nameRoomField.el;
    this.field?.remove();
    this.codeField?.remove();
    this.codeField = null;
    this.nameRoomField?.remove();
    this.nameRoomField = null;
    this.startBtn = null;
    ui.clear();
    this.listUi.clear();
    this.listRect = null;
    if (this.tab !== 'multi' && this.offRooms) { this.offRooms(); this.offRooms = null; this.rooms = null; }
    const W = this.scale.width, H = this.scale.height;
    gridBackground(ui, W, H);
    const left = Math.max(32, Math.round(W * 0.08));
    const contentW = Math.min(W - left * 2, 980);
    const right = left + contentW;

    // A low window (the CrazyGames frame, 800 × 400 at the smallest scale: about 1110 × 556 logical px) gets tighter
    // gaps, so the signed-in tab (cloud saves above the local cards) and the multiplayer column fit above BACK.
    const low = H < 640;
    let y = low ? 24 : Math.max(40, Math.round(H * 0.08));
    ui.text(left, y, N.title, { size: T.f.hero, bold: true, color: T.c.accent });
    this.buildAccount(right, y + 6);
    y += low ? 80 : 90;

    // Tabs (only with Firebase): SINGLE PLAYER | MULTIPLAYER.
    if (firebaseConfigured()) {
      const tabW = 220;
      [['single', N.single], ['multi', N.multi]].forEach(([key, label], k) => {
        ui.button(left + k * (tabW + 10), y - 30, tabW, 42, label, () => { if (this.tab !== key && !this.busy) { this.tab = /** @type {any} */ (key); this.needsBuild = true; } },
          { style: this.tab === key ? 'filled' : 'outline', size: T.f.ml });
      });
      y += 40;
    }

    // MULTIPLAYER needs a Google account and a player name.
    if (this.tab === 'multi' && !(this.account.uid && this.account.profile)) {
      this.buildSignedOut(left, y, contentW, H);
      return;
    }

    // Seed: whole number, random by default, the dice draws a new one (spec/new-game.md#seed).
    ui.text(left, y, this.tab === 'multi' ? N.roomSeed : N.seed, { size: T.f.ml, bold: true, color: T.c.accent });
    y += 28;
    // the multiplayer column is narrower: a shorter seed field leaves room for the map size
    const fieldW = this.tab === 'multi' ? 200 : 280, rowH = 50;
    this.field = textField(left, y, fieldW, rowH, {
      value: this.seedText, size: T.f.xl, inputMode: 'numeric', maxLength: 16,
      onInput: (v) => { this.seedText = v; this.refreshSeed(); },
      onEnter: () => (this.tab === 'multi' ? this.createRoom() : this.start()),
    });
    if (hadFocus) this.field.el.focus();
    const dice = ui.button(left + fieldW + 12, y, rowH, rowH, '🎲', () => { this.seedText = String(randomSeed()); this.field.value = this.seedText; this.refreshSeed(); }, { style: 'outline', size: T.f.xxl });
    dice.zone.on('pointerover', () => this.hint?.setText(N.reroll).setColor(T.c.dim)).on('pointerout', () => this.refreshSeed());
    // The map's size (plans/done/terrain-integration-plan.md 7.): one button, a click takes the next size.
    const sizeBtn = ui.button(left + fieldW + rowH + 24, y, 150, rowH, N.mapSize(S.worldSizeKm[this.worldSize]), () => {
      const sizes = /** @type {import('../config/worldSizes.js').WorldSize[]} */ (Object.keys(WORLD_SIZES));
      this.worldSize = lastWorldSize = sizes[(sizes.indexOf(this.worldSize) + 1) % sizes.length];
      this.needsBuild = true;
    }, { style: 'outline', size: T.f.m });
    sizeBtn.zone.on('pointerover', () => this.hint?.setText(N.mapSizeHint(S.worldSizes[this.worldSize])).setColor(T.c.dim)).on('pointerout', () => this.refreshSeed());
    if (this.tab === 'multi') {
      this.hint = ui.text(left, y + rowH + 10, '', { size: T.f.sm });
      this.buildMulti(left, y, contentW, H, codeFocus, nameFocus, low);
      this.refreshSeed();
      return;
    }
    this.startBtn = ui.button(right - 200, y, 200, rowH, `${N.start}  >`, () => this.start(), { style: 'filled', size: T.f.lg });
    this.hint = ui.text(left, y + rowH + 10, '', { size: T.f.sm });
    this.refreshSeed();

    // Cloud saves (signed in), the saves of this computer and CONTINUE (spec/new-game.md#mentések).
    y += rowH + (low ? 34 : 64);
    const g = ui.graphics();
    g.lineStyle(2, T.accent, 1);
    g.lineBetween(left, y, right, y);
    y += low ? 16 : 28;
    const bottom = H - Math.max(32, Math.round(H * 0.06)) - 50;
    // The error line: above the bottom row, or (low window) between BACK and CONTINUE.
    const errorRoom = low ? 10 : 30;
    const labelGap = low ? 26 : 32;
    const cloud = !!this.cloud.uid;
    let cardH = Math.max(110, Math.min(150, H - y - 150));
    if (cloud) {
      // The local cards shrink first (to 64), then the cloud list keeps at least one row.
      cardH = Math.max(64, Math.min(96, bottom - errorRoom - y - cloudListHeight(1) - 8 - labelGap));
      const listH = Math.max(cloudListHeight(1), Math.min(cloudListHeight(5), bottom - errorRoom - y - 8 - labelGap - cardH));
      drawCloudList(ui, left, y, contentW, listH, this.cloud, {
        selected: this.cloudSel,
        onSelect: (id) => { this.cloudSel = id; this.selected = null; this.error = ''; this.needsBuild = true; },
        onRemove: (c) => this.removeCloud(c),
        scroll: this.cloudScroll,
        rebuild: () => { this.needsBuild = true; },
      });
      y += listH + 8;
    }
    ui.text(left, y, N.saves, { size: T.f.ml, bold: true, color: T.c.accent });
    y += labelGap;
    drawSaveCards(ui, left, y, contentW, cardH, this.selected, (slot) => { this.selected = slot; this.cloudSel = null; this.error = ''; this.needsBuild = true; });
    if (this.error) {
      if (low) ui.text(left + 196, bottom + 4, this.error, { size: T.f.m, color: T.c.bad, wrap: contentW - 196 - 216 });
      else ui.text(left, bottom - 30, this.error, { size: T.f.m, color: T.c.bad, wrap: contentW - 240 });
    }
    // a save of the old, flat map cannot be loaded (it is marked on its card / row)
    const cloudOld = this.cloudSel !== null && this.cloud.saves?.find((c) => c.id === this.cloudSel)?.mapVersion === null;
    const canContinue = !this.loadingSave && ((this.selected !== null && !!slotInfo(this.selected) && !slotInfo(this.selected)?.oldMap) || (this.cloudSel !== null && !cloudOld));
    ui.button(right - 200, bottom, 200, 50, this.loadingSave ? S.cloud.loading : S.continue, () => this.continueGame(), { style: 'outline', size: T.f.lg, enabled: canContinue });

    ui.button(left, bottom, 180, 50, S.back, () => this.back(), { style: 'outline', size: T.f.lg });
  }

  /** Removes a cloud save after asking. @param {import('../net/cloudSaves.js').CloudSave} c */
  removeCloud(c) {
    confirmDialog(this, S.cloud.confirmRemove(c.name), async () => {
      try {
        const { removeCloudSave } = await import('../net/cloudSaves.js');
        if (this.cloud.net) await removeCloudSave(this.cloud.net, c.id);
      } catch {
        this.error = S.cloud.errors.failed;
        this.needsBuild = true;
      }
    });
  }

  /** Top right: SIGN IN WITH GOOGLE, or colour, name#tag (click: change) and SIGN OUT. */
  buildAccount(right, y) {
    if (!firebaseConfigured()) return;
    drawAccountCorner(this.ui, right, y, {
      account: this.account, busy: this.authBusy,
      // A failed sign-in is told here on the SINGLE PLAYER tab (MULTIPLAYER shows it in the middle).
      error: this.tab !== 'multi' ? this.netError : '',
      onSignIn: () => this.signIn(), onGuest: () => this.signIn(true), onSignOut: () => this.signOut(), onProfile: () => this.openProfile(),
      requests: this.requests,
      onFriends: this.account.guest ? null : () => { if (!this.friendsDlg) { this.friendsDlg = openFriends(this, { onClose: () => { this.friendsDlg = null; this.needsBuild = true; } }); this.needsBuild = true; } },
      onHover: (over) => (over ? this.hint?.setText(S.account.edit).setColor(T.c.dim) : this.refreshSeed()),
    });
  }

  /** MULTIPLAYER without an account (or a name yet): what it needs and the button for it. */
  buildSignedOut(left, y, contentW, H) {
    const ui = this.ui;
    const A = S.account;
    const bottom = H - Math.max(32, Math.round(H * 0.06)) - 50;
    y += 20;
    if (!this.account.ready) {
      ui.text(left, y, A.signingIn, { size: T.f.l, color: T.c.dim });
    } else if (!this.account.uid) {
      ui.text(left, y, A.needed, { size: T.f.xxl, bold: true, wrap: contentW });
      y += 44;
      ui.text(left, y, A.neededHint, { size: T.f.m, color: T.c.dim, wrap: Math.min(640, contentW) });
      y += 56;
      ui.button(left, y, 360, 56, this.authBusy ? A.signingIn : `${signInLabel()}  >`, () => this.signIn(), { style: 'filled', size: T.f.lg, enabled: !this.authBusy });
      ui.button(left + 380, y, 260, 56, A.guest, () => this.signIn(true), { style: 'outline', size: T.f.lg, enabled: !this.authBusy });
      y += 76;
    } else if (this.account.autoNaming) {
      // CrazyGames package: the name is being given (net/connection.js), nothing to choose.
      ui.text(left, y, '…', { size: T.f.lg, bold: true });
      y += 44;
    } else {
      ui.text(left, y, S.newGameScreen.errors.noProfile, { size: T.f.lg, bold: true, wrap: contentW });
      y += 44;
      ui.button(left, y, 360, 50, `${A.profileTitle}  >`, () => this.openProfile(), { style: 'filled', size: T.f.l });
      y += 70;
    }
    if (this.netError) ui.text(left, y, this.netError, { size: T.f.m, color: this.netError === this.linkNote || this.netError === S.account.deleted || this.netError === S.account.crazy.deleted ? T.c.accent : T.c.bad, wrap: contentW });
    if (useEmulator) ui.text(left, bottom - 34, S.newGameScreen.emulator, { size: T.f.s, color: T.c.dim, wrap: contentW });
    ui.button(left, bottom, 180, 50, S.back, () => this.back(), { style: 'outline', size: T.f.lg });
  }

  /** The name window: name field, colour swatches, SAVE (and CANCEL once a name exists). */
  buildProfile() {
    const ui = this.profileUi;
    ui.clear();
    this.nameField?.remove();
    this.nameField = null;
    if (!this.profileOpen) return;
    const A = S.account;
    if (this.deleteAsk) { this.buildDeleteAsk(); return; }
    const m = ui.modal(560, this.account.profile ? 430 : 380, { title: A.profileTitle });
    const crazy = this.account.crazyName;
    if (crazy) {
      // CrazyGames package: the given name, not editable here (spec/crazygames.md#fiók-mentés).
      ui.text(m.x + 24, m.y + 89, crazy, { size: T.f.xxl, bold: true, origin: [0, 0.5] });
    } else {
      this.nameField = textField(m.x + 24, m.y + 64, m.w - 48, 50, {
        value: this.profileName, size: T.f.xxl, maxLength: NAME_MAX,
        onInput: (v) => { this.profileName = v; this.nameField?.setInvalid(false); },
        onEnter: () => this.saveProfile(),
      });
      if (this.profileError) this.nameField.setInvalid(true);
      this.nameField.el.focus();
    }
    ui.text(m.x + 24, m.y + 126, crazy ? (this.account.guest ? A.crazyGuestHint : A.crazyNameHint) : A.profileHint, { size: T.f.s, color: T.c.dim, wrap: m.w - 48 });
    ui.text(m.x + 24, m.y + 180, A.color, { size: T.f.m, bold: true, color: T.c.accent });
    const g = ui.graphics();
    PLAYER_COLORS.forEach((c, k) => {
      const cx = m.x + 44 + k * 60, cy = m.y + 228;
      g.fillStyle(c, 1);
      g.fillCircle(cx, cy, 17);
      if (k === this.profileColor) { g.lineStyle(3, 0xffffff, 1); g.strokeCircle(cx, cy, 23); }
      ui.zone(cx - 24, cy - 24, 48, 48).on('pointerdown', () => { this.profileColor = k; this.needsBuild = true; });
    });
    if (this.profileError) ui.text(m.x + 24, m.y + 268, this.profileError, { size: T.f.m, color: T.c.bad, wrap: m.w - 48 });
    // The account and all of its data can be deleted (spec/multiplayer.md#adatvédelem-fiók-törlése).
    if (this.account.profile) ui.button(m.x + 24, m.y + 300, crazyGamesBuild ? 260 : 220, 36, crazyGamesBuild ? A.crazy.deleteAccount : A.deleteAccount, () => { this.deleteAsk = true; this.profileError = ''; this.needsBuild = true; }, { style: 'danger', size: T.f.sm, enabled: !this.profileBusy });
    const bw = (m.w - 64) / 2, by = m.y + m.h - 66;
    if (this.account.profile) ui.button(m.x + 24, by, bw, 44, S.cancel, () => this.closeProfile(), { style: 'outline', enabled: !this.profileBusy });
    ui.button(m.x + 40 + bw, by, bw, 44, this.profileBusy ? '…' : A.save, () => this.saveProfile(), { style: 'filled', enabled: !this.profileBusy });
  }

  /** The confirmation of DELETE ACCOUNT: what goes, CANCEL and DELETE FOR GOOD. */
  buildDeleteAsk() {
    const ui = this.profileUi;
    const A = S.account;
    const C = crazyGamesBuild ? A.crazy : A;
    const m = ui.modal(560, 300, { title: C.deleteTitle });
    ui.text(m.x + 24, m.y + 64, C.deleteNote, { size: T.f.m, wrap: m.w - 48 });
    if (this.profileError) ui.text(m.x + 24, m.y + 186, this.profileError, { size: T.f.m, color: T.c.bad, wrap: m.w - 48 });
    const bw = (m.w - 64) / 2, by = m.y + m.h - 66;
    ui.button(m.x + 24, by, bw, 44, S.cancel, () => this.closeProfile(), { style: 'outline', enabled: !this.deleting });
    ui.button(m.x + 40 + bw, by, bw, 44, this.deleting ? A.deleting : A.deleteConfirm, () => this.deleteAccount(), { style: 'danger', enabled: !this.deleting });
  }

  /**
   * MULTIPLAYER tab, two columns. Left (under the seed row): public / private, CREATE ROOM, join by code, the status
   * line. Right: the open public rooms (buildRoomList).
   */
  buildMulti(left, seedY, contentW, H, codeFocus, nameFocus, low = false) {
    const ui = this.ui;
    const N = S.newGameScreen;
    const colW = Math.min(440, Math.round(contentW * 0.46));
    const bottom = H - Math.max(32, Math.round(H * 0.06)) - 50;
    const label = low ? 22 : 26;
    let y = seedY + 50 + (low ? 34 : 40);

    // Name of the new room (the player's name by default).
    ui.text(left, y, N.roomName, { size: T.f.ml, bold: true, color: T.c.accent });
    y += label;
    this.nameRoomField = textField(left, y, colW, 44, {
      value: this.roomName || this.defaultRoomName(), size: T.f.l, maxLength: ROOM_NAME_MAX,
      onInput: (v) => { this.roomName = v; this.nameRoomField?.setInvalid(false); },
      onEnter: () => this.createRoom(),
    });
    if (nameFocus) this.nameRoomField.el.focus();
    y += low ? 50 : 56;

    // Place count (2–8) and visibility of the new room, side by side.
    const sizeW = 150, visX = left + sizeW + 24, vw = Math.round((colW - sizeW - 24 - 8) / 2);
    ui.text(left, y, N.roomSize, { size: T.f.ml, bold: true, color: T.c.accent });
    ui.text(visX, y, N.visibility, { size: T.f.ml, bold: true, color: T.c.accent });
    y += label;
    ui.button(left, y, 40, 40, '−', () => { this.roomSize = Math.max(MIN_PLAYERS, this.roomSize - 1); this.needsBuild = true; }, { style: 'outline', size: T.f.lg, enabled: this.roomSize > MIN_PLAYERS });
    ui.text(left + 75, y + 20, String(this.roomSize), { size: T.f.xxl, bold: true }).setOrigin(0.5);
    ui.button(left + 110, y, 40, 40, '+', () => { this.roomSize = Math.min(MAX_PLAYERS, this.roomSize + 1); this.needsBuild = true; }, { style: 'outline', size: T.f.lg, enabled: this.roomSize < MAX_PLAYERS });
    const visHint = this.visibility === 'public' ? N.publicHint : N.privateHint;
    [['public', N.public], ['private', N.private]].forEach(([key, text], k) => {
      const b = ui.button(visX + k * (vw + 8), y, vw, 40, text, () => { this.visibility = /** @type {any} */ (key); this.needsBuild = true; },
        { style: this.visibility === key ? 'filled' : 'outline', size: T.f.sm });
      // A low window has no room for the visibility note under the buttons: it shows in the hint line on hover.
      if (low) b.zone.on('pointerover', () => this.hint?.setText(key === 'public' ? N.publicHint : N.privateHint).setColor(T.c.dim)).on('pointerout', () => this.refreshSeed());
    });
    if (low) y += 52;
    else {
      y += 46;
      ui.text(left, y, visHint, { size: T.f.s, color: T.c.dim, wrap: colW });
      y += 32;
    }

    // QUICK GAME, then CREATE ROOM beside it.
    const quickW = Math.round(colW * 0.4);
    const quick = ui.button(left, y, quickW, 50, N.quick, () => this.quickGame(), { style: 'outline', size: T.f.ml, enabled: !this.busy });
    this.startBtn = ui.button(left + quickW + 10, y, colW - quickW - 10, 50, `${N.createRoom}  >`, () => this.createRoom(), { style: 'filled', size: T.f.l });
    quick.zone.on('pointerover', () => this.hint?.setText(N.quickHint).setColor(T.c.dim)).on('pointerout', () => this.refreshSeed());
    y += low ? 58 : 70;

    // Errors of creating or joining.
    if (this.busy) ui.text(left, y, N.connecting, { size: T.f.m, color: T.c.dim });
    else if (this.netError) ui.text(left, y, this.netError, { size: T.f.m, color: T.c.bad, wrap: colW });

    // On the right: the running game of this tab (if any), joining any room by its code, then the public rooms.
    const listX = left + colW + 40, listW = left + contentW - listX;
    let listY = seedY - 28;
    if (this.myGame) {
      const bw = Math.min(260, Math.round(listW * 0.5));
      ui.rect(listX, listY - 10, listW, 62, T.panel2, 1, { radius: 8 });
      ui.text(listX + 16, listY + 10, N.myGame(this.myGame.code), { size: T.f.m, bold: true, color: T.c.accent, wrap: listW - bw - 40 });
      ui.button(listX + listW - bw - 10, listY, bw, 42, `${N.rejoin}  >`, () => this.returnToGame(), { style: 'filled', size: T.f.m, enabled: !this.busy });
      listY += 80;
    }
    ui.text(listX, listY, N.joinTitle, { size: T.f.ml, bold: true, color: T.c.accent });
    listY += 26;
    const codeW = Math.min(220, listW - 190);
    this.codeField = textField(listX, listY, codeW, 46, {
      value: this.codeText, size: T.f.xl, maxLength: 8,
      onInput: (v) => { this.codeText = v; this.codeField?.setInvalid(false); },
      onEnter: () => this.joinRoom(),
    });
    this.codeField.el.style.textTransform = 'uppercase';
    if (codeFocus) this.codeField.el.focus();
    ui.button(listX + codeW + 12, listY, Math.min(200, listW - codeW - 12), 46, N.join, () => this.joinRoom(), { style: 'outline', size: T.f.l, enabled: !this.busy });
    listY += 74;
    this.listRect = { x: listX, y: listY, w: left + contentW - listX, h: bottom - 24 - listY };
    this.buildRoomList();
    this.watchRooms();

    // The local-test note (emulator builds only) needs a tall window: otherwise it runs into BACK.
    if (useEmulator && H >= 760) ui.text(left, bottom - 34, N.emulator, { size: T.f.xs, color: T.c.dim, wrap: colW });
    ui.button(left, bottom, 180, 50, S.back, () => this.back(), { style: 'outline', size: T.f.lg });
  }

  /** The public rooms: header, rows with code, players, seed, age and JOIN, scrolled by the wheel or ▲ ▼. */
  buildRoomList() {
    const ui = this.listUi;
    const N = S.newGameScreen;
    ui.clear();
    const r = this.listRect;
    if (!r) return;
    const rows = this.rooms ?? [];
    const rowH = 54, gap = 8, top = r.y + 40;
    const visible = Math.max(1, Math.floor((r.h - 40 + gap) / (rowH + gap)));
    const maxScroll = Math.max(0, rows.length - visible);
    this.roomScroll = Math.max(0, Math.min(this.roomScroll, maxScroll));
    ui.text(r.x, r.y, N.rooms(rows.length), { size: T.f.ml, bold: true, color: T.c.accent });
    if (maxScroll > 0) {
      ui.button(r.x + r.w - 76, r.y - 6, 34, 30, '▲', () => this.scrollRooms(-1), { style: 'outline', size: T.f.s, enabled: this.roomScroll > 0 });
      ui.button(r.x + r.w - 36, r.y - 6, 34, 30, '▼', () => this.scrollRooms(1), { style: 'outline', size: T.f.s, enabled: this.roomScroll < maxScroll });
    }
    ui.rect(r.x, top - 8, r.w, r.h - 32, T.panel, 0.55, { radius: 8 });
    if (this.rooms === null) ui.text(r.x + 16, top + 8, N.connecting, { size: T.f.m, color: T.c.dim });
    else if (!rows.length) ui.text(r.x + 16, top + 8, N.noRooms, { size: T.f.m, color: T.c.dim, wrap: r.w - 32 });
    const now = this.conn ? this.conn.serverNow() : Date.now();
    rows.slice(this.roomScroll, this.roomScroll + visible).forEach((room, k) => {
      const y = top + k * (rowH + gap);
      ui.rect(r.x + 8, y, r.w - 16, rowH, T.panel2, 1, { radius: 6 });
      // Name, then creator · code · seed · age; both cut to the room left of the place count.
      const textW = r.w - 22 - 150 - 140;
      const fit = (t) => {
        const full = t.text;
        for (let n = full.length - 1; t.width > textW && n > 3; n--) t.setText(`${full.slice(0, n)}…`);
        return t;
      };
      fit(ui.text(r.x + 22, y + 7, room.name ? starProfanity(room.name) : room.code, { size: T.f.l, bold: true }));
      const by = room.creatorName ? `${starHandle(room.creatorName)} · ` : '';
      fit(ui.text(r.x + 22, y + 31, `${by}${room.code} · ${S.seedInfo(room.seed)} · ${S.worldSizeKm[room.worldSize] ?? ''} · ${N.ago(Math.max(0, Math.floor((now - room.createdAt) / 60000)))}`, { size: T.f.s, color: T.c.dim }));
      // A running game or a full lobby can be watched (spec/multiplayer.md#nézőmód); a lobby with a free seat joined.
      // A full lobby says FULL; a watch-only room's button carries an eye.
      const full = !room.running && room.players >= room.maxPlayers;
      const watch = room.running || full;
      const status = room.running ? N.roomRunning(room.players) : full ? N.roomFull(room.players, room.maxPlayers) : N.roomPlayers(room.players, room.maxPlayers);
      ui.text(r.x + r.w - 160, y + 27, status, { size: T.f.m, bold: true, color: watch ? T.c.warn : T.c.accent }).setOrigin(1, 0.5);
      const b = ui.button(r.x + r.w - 150, y + 9, 134, 36, watch ? N.watch : N.join, () => this.joinRoom(room.code), { style: watch ? 'outline' : 'filled', size: T.f.m, enabled: !this.busy });
      if (watch) {
        b.label.setX(b.label.x + 11);
        const ex = Math.round(b.label.x - b.label.width / 2 - 14), ey = y + 27;
        const g = ui.graphics();
        g.lineStyle(2, T.accent, this.busy ? 0.4 : 1); g.strokeEllipse(ex, ey, 18, 11);
        g.fillStyle(T.accent, this.busy ? 0.4 : 1); g.fillCircle(ex, ey, 3);
      }
    });
  }

  /** @param {number} step rows */
  scrollRooms(step) {
    this.roomScroll = Math.max(0, this.roomScroll + step);
    this.buildRoomList();
  }

  /** Connects (the first time) and follows the public rooms while the MULTIPLAYER tab is open. */
  async watchRooms() {
    if (this.offRooms || this.watching) return;
    this.watching = true;
    try {
      const [{ connect }, { watchPublicRooms, sweepRooms, findMyGame }] = await Promise.all([import('../net/connection.js'), import('../net/rooms.js')]);
      const conn = await connect();
      if (!this.sys.isActive() || this.tab !== 'multi') return;
      this.conn = conn;
      findMyGame(conn).then((g) => {
        if (!g || !this.sys.isActive()) return;
        this.myGame = g;
        this.needsBuild = true;
      }).catch(() => {});
      sweepRooms(conn).catch(() => {});   // rooms nobody is in any more are deleted
      this.offRooms = watchPublicRooms(conn, (rooms) => {
        this.rooms = rooms;
        if (this.tab === 'multi' && this.sys.isActive()) this.buildRoomList();
      });
    } catch (e) {
      if (!this.sys.isActive()) return;
      this.netError = S.newGameScreen.errors.offline(e?.message ?? String(e), useEmulator);
      this.needsBuild = true;
    } finally {
      this.watching = false;
    }
  }

  /** Runs a room action with the connection; errors go to the status line. @param {(conn: any) => Promise<void>} job */
  async withConnection(job) {
    if (this.busy) return;
    this.busy = true;
    this.netError = '';
    this.needsBuild = true;
    try {
      const { connect } = await import('../net/connection.js');
      await job(await connect());
    } catch (e) {
      if (!this.sys.isActive()) return;
      const E = S.newGameScreen.errors;
      this.netError = e?.code && E[e.code] ? E[e.code] : E.offline(e?.message ?? String(e), useEmulator);
      this.busy = false;
      this.needsBuild = true;
    }
  }

  /** The default name of a new room: "Name szobája". */
  defaultRoomName() {
    return this.account.profile ? S.newGameScreen.defaultRoomName(this.account.profile.name).slice(0, ROOM_NAME_MAX) : '';
  }

  createRoom() {
    const seed = parseSeed(this.seedText);
    if (seed === null) return;
    const name = (this.roomName || this.defaultRoomName()).trim();
    const problem = roomNameProblem(name);
    if (problem) {
      this.nameRoomField?.setInvalid(true);
      this.netError = S.newGameScreen.roomNameErrors[problem];
      this.needsBuild = true;
      return;
    }
    this.withConnection(async (conn) => {
      const { createRoom } = await import('../net/rooms.js');
      const code = await createRoom(conn, { seed, visibility: this.visibility, name, maxPlayers: this.roomSize, worldSize: this.worldSize });
      this.scene.start('Lobby', { conn, code });
    });
  }

  /** QUICK GAME: the public lobby waiting longest, or a new public room of 4 with a random seed. */
  quickGame() {
    this.withConnection(async (conn) => {
      const { quickGame } = await import('../net/rooms.js');
      const code = await quickGame(conn, { name: this.defaultRoomName() || 'Turnin\' Green', seed: randomSeed(), worldSize: this.worldSize });
      this.scene.start('Lobby', { conn, code });
    });
  }

  /** @param {string} [listed] a room code from the public list; without it, the code typed in the field */
  async joinRoom(listed) {
    const { parseCode, joinRoom } = await import('../net/rooms.js');
    const code = listed ?? parseCode(this.codeText);
    if (!code) { this.codeField?.setInvalid(true); this.netError = S.newGameScreen.errors.badCode; this.needsBuild = true; return; }
    this.withConnection(async (conn) => {
      const running = await joinRoom(conn, code);
      if (running?.lobby) this.scene.start('Lobby', { conn, code, watching: true });   // a full lobby: watch it
      else if (running) await this.enterRunning(conn, code, running.meta, running.spectator);
      else this.scene.start('Lobby', { conn, code });
    });
  }

  /** Back into this tab's running game (the bar above the public rooms). */
  returnToGame() {
    const g = this.myGame;
    if (!g) return;
    this.withConnection((conn) => this.enterRunning(conn, g.code, g.meta));
  }

  /**
   * Opens a running game of the room from its latest valid checkpoint (or the seed); the log does the rest.
   * @param {import('../net/connection.js').Connection} conn @param {string} code @param {any} meta
   * @param {boolean} [spectator] not one of its players: only watches (spec/multiplayer.md#nézőmód)
   */
  async enterRunning(conn, code, meta, spectator = false) {
    const { latestCheckpoint } = await import('../net/checkpoints.js');
    const { D, db } = conn;
    const [checkpoint, players] = await Promise.all([
      latestCheckpoint(conn, code, meta.order).catch(() => null),
      D.get(D.ref(db, `rooms/${code}/players`)).then((s) => s.val()).catch(() => null),
    ]);
    if (!this.sys.isActive()) return;
    startGame(this, { net: { conn, code, seed: meta.seed, worldSize: meta.worldSize, order: meta.order, startAt: meta.startAt, checkpoint, roster: players, spectator } });
  }

  /** Valid seed: dim hint, START enabled; invalid: red border, explanation, START disabled. */
  refreshSeed() {
    const ok = parseSeed(this.seedText) !== null;
    this.field?.setInvalid(!ok);
    this.startBtn?.setEnabled(ok && !this.busy);
    this.hint?.setText(ok ? S.newGameScreen.hint : S.newGameScreen.invalid).setColor(ok ? T.c.dim : T.c.bad);
  }

  start() {
    const seed = parseSeed(this.seedText);
    if (seed === null) return;
    startGame(this, { state: null, slot: null, seed, worldSize: this.worldSize });
  }

  continueGame() {
    if (this.cloudSel !== null) { this.continueCloud(this.cloudSel); return; }
    try {
      const state = loadSlot(this.selected);
      if (!state) return;
      startGame(this, { state, slot: this.selected });
    } catch (e) {
      this.error = e?.code === 'oldMap' ? S.menu.oldMap(this.selected) : S.menu.loadFailed(this.selected, e.message);
      this.needsBuild = true;
    }
  }

  /** Loads a cloud save (another computer's too) and starts it. @param {string} id */
  async continueCloud(id) {
    const c = this.cloud.saves?.find((x) => x.id === id);
    if (!c || !this.cloud.net || this.loadingSave) return;
    this.loadingSave = true;
    this.error = '';
    this.needsBuild = true;
    try {
      const { loadCloudSave } = await import('../net/cloudSaves.js');
      const state = await loadCloudSave(this.cloud.net, id);
      if (this.sys.isActive()) startGame(this, { state, slot: null });
    } catch (e) {
      this.error = e?.code ? S.cloud.errors[e.code] ?? S.cloud.errors.failed : S.cloud.loadFailed(c.name, e?.message ?? '');
    } finally {
      this.loadingSave = false;
      this.needsBuild = true;
    }
  }

  back() { this.scene.start('MainMenu'); }
}
