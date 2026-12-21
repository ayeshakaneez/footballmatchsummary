import assert from 'node:assert/strict';
import test from 'node:test';
import { favoriteId, readFavorites, saveFavorite } from '../src/services/favorites.js';

const single = { matchId: 25 };
const batch = { batchId: 'abc', matchId: 25 };

function setup(t) {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  return entries;
}

test('single and grouped uploads have distinct favorite IDs', () => {
  assert.equal(favoriteId(single), 'match:25');
  assert.equal(favoriteId({ M_id: 25 }), 'match:25');
  assert.equal(favoriteId(batch), 'batch:abc');
});

test('adding and removing a favorite twice only changes the selected local entry', t => {
  setup(t);
  const fetch = t.mock.method(globalThis, 'fetch', assert.fail);
  assert.deepEqual(saveFavorite(single, true), ['match:25']);
  assert.deepEqual(saveFavorite(single, true), ['match:25']);
  saveFavorite(batch, true);
  assert.deepEqual(readFavorites().sort(), ['batch:abc', 'match:25']);
  assert.deepEqual(saveFavorite(batch, false), ['match:25']);
  assert.deepEqual(saveFavorite(batch, false), ['match:25']);
  assert.deepEqual(readFavorites(), ['match:25']);
  assert.deepEqual(saveFavorite(single, false), []);
  assert.deepEqual(readFavorites(), []);
  assert.equal(fetch.mock.callCount(), 0);
});

test('each user and the signed-out guest recover their own saved matches', t => {
  setup(t);
  const signIn = userId => localStorage.setItem('user', JSON.stringify({ userId }));
  saveFavorite(single, true);
  signIn(1);
  assert.deepEqual(readFavorites(), []);
  saveFavorite(batch, true);
  signIn(2);
  assert.deepEqual(readFavorites(), []);
  saveFavorite({ matchId: 26 }, true);
  localStorage.removeItem('user');
  assert.deepEqual(readFavorites(), ['match:25']);
  signIn(1);
  assert.deepEqual(readFavorites(), ['batch:abc']);
  signIn(2);
  assert.deepEqual(readFavorites(), ['match:26']);
});

test('a damaged local favorites list can be read and saved again', t => {
  const entries = setup(t);
  saveFavorite(single, true);
  const [key] = entries.keys();
  for (const invalid of ['{', 'null', '{}']) {
    localStorage.setItem(key, invalid);
    assert.deepEqual(readFavorites(), []);
  }
  saveFavorite(batch, true);
  assert.deepEqual(readFavorites(), ['batch:abc']);
});
