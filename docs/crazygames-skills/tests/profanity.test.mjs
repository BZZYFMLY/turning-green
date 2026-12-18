import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProfane, starProfanity, normalize } from '../cg-chat-moderation/references/profanity-filter.js';

test('normalises case, accents, leetspeak and repeats', () => {
  assert.equal(normalize('FÚÚcKk'), 'fuck');
  assert.equal(normalize('$H1T'), 'shit');
});

test('catches vulgar names in disguise', () => {
  for (const n of ['fuck', 'FuUuCkK', 'sh1t', 'MotherFucker', 'f u c k', 'f.u.c.k', 'ass', 'a$$', 'tits', 'Bad Bitch']) assert.ok(isProfane(n), n);
});

test('leaves ordinary words alone', () => {
  for (const n of ['assassin', 'cocktail', 'Scunthorpe', 'peacock', 'grape juice', 'class', 'title', 'Nigeria', 'therapist', 'Good night'])
    assert.ok(!isProfane(n), n);
});

test('stars only the vulgar words in chat', () => {
  assert.equal(starProfanity('you are a bitch, ok?'), 'you are a ****** ok?');   // the whole token, punctuation too
  assert.equal(starProfanity('f u c k this'), '* * * * this');
  assert.equal(starProfanity('nice cocktail'), 'nice cocktail');
});
