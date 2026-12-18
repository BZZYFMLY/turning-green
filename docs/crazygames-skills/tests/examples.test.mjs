import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playAgain, followNext, memoryStore } from '../cg-play-again-together/references/play-again-together.js';
import { friendMap } from '../cg-friends/references/friends-sync.js';
import { safePhoto, placeholder } from '../cg-avatar/references/avatar.js';
import { allowedHost, allowedOrigin } from '../cg-sitelock/references/sitelock.js';
import * as cg from '../cg-sdk-init/references/crazygames-platform.js';

test('play again: two players racing end in one lobby, the loser drops its own', async () => {
  const store = memoryStore();
  await store.set('rooms/OLD/meta', { visibility: 'private', maxPlayers: 4 });
  let n = 0;
  const lobbies = new Set();
  const rooms = {
    createRoom: async () => { const c = `NEW${++n}`; lobbies.add(c); return c; },
    joinRoom: async () => {},
    leaveRoom: async (/** @type {string} */ c) => { lobbies.delete(c); },
  };
  /** @type {string[]} */
  const followed = [];
  followNext(store, 'OLD', (c) => followed.push(c));
  const [a, b] = await Promise.all([playAgain(store, 'OLD', rooms), playAgain(store, 'OLD', rooms)]);
  assert.equal(a, b);
  assert.deepEqual([...lobbies], [a]);
  assert.deepEqual(followed, [a]);
  assert.equal(await playAgain(store, 'OLD', rooms), a);   // a later press joins it
});

test('friends: account ids, own id and bad ids dropped, empty list deletes', () => {
  assert.deepEqual(friendMap('cg-me12345', [
    { id: 'abcd1234', username: 'SunMedusa.cWV0' }, { id: 'me12345', username: 'me' }, { id: 'x/../y', username: 'bad' },
  ]), { 'cg-abcd1234': 'SunMedusa.cWV0' });
  assert.equal(friendMap('cg-me12345', []), null);
});

test('avatar: only CrazyGames image URLs', () => {
  assert.equal(safePhoto('https://images.crazygames.com/userportal/avatars/4.png'), 'https://images.crazygames.com/userportal/avatars/4.png');
  for (const u of ['http://images.crazygames.com/a.png', 'https://images.crazygames.com.evil.com/a.png', 'javascript:alert(1)', 42, null])
    assert.equal(safePhoto(u), null);
  assert.deepEqual(placeholder('bob'), placeholder('bob'));
  assert.equal(placeholder('bob').initial, 'B');
});

test('sitelock: CrazyGames hosts and localhost only', () => {
  for (const h of ['crazygames.com', 'www.crazygames.com', 'cubes-2048-io.game-files.crazygames.com', 'localhost']) assert.ok(allowedHost(h), h);
  for (const h of ['crazygames.com.evil.com', 'evilcrazygames.com', 'example.com']) assert.ok(!allowedHost(h), h);
  assert.ok(allowedOrigin('https://x.game-files.crazygames.com'));
  assert.ok(allowedOrigin('http://localhost:5173'));
  for (const o of [null, 'http://x.game-files.crazygames.com', 'https://game-files.crazygames.com.evil.com', 'nonsense']) assert.ok(!allowedOrigin(o), String(o));
});

test('platform module outside CrazyGames: everything is a harmless no-op', async () => {
  assert.equal(cg.crazyGamesBuild, false);
  assert.equal(await cg.loadCrazyGames(), null);
  cg.setPlaying(true);
  cg.setPlaying(false);
  await cg.midgameAd();
  assert.equal(await cg.rewardedAd(), false);
  assert.equal(cg.rewardedAvailable(), false);
  assert.equal(cg.invitedRoom(), null);
  assert.equal(cg.instantMultiplayer(), false);
  assert.equal(cg.crazyInviteLink('ABC'), null);
  assert.equal(await cg.crazyFriends(), null);
  /** @type {boolean[]} */
  const muted = [];
  cg.setAudioMuter((m) => muted.push(m));
  cg.setPlayerSound(false);
  cg.setPlayerSound(true);
  assert.deepEqual(muted, [false, true, false]);
});

test('leaderboard: the encrypted score decrypts with the key (AES-GCM, iv + ciphertext)', async () => {
  const keyBytes = crypto.getRandomValues(new Uint8Array(32));
  const key = Buffer.from(keyBytes).toString('base64');
  const enc = Buffer.from(await cg.encryptScore(152.1, key), 'base64');
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.subarray(0, 12) }, k, enc.subarray(12));
  assert.equal(new TextDecoder().decode(plain), '152.1');
});
