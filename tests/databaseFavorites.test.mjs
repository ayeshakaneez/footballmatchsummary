import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

// Exercise the real hooks without connecting to the Desktop database or browser.
async function setup(flags, signedIn = true) {
  const entries = new Map([['footy.favorites.2', '["match:25"]']]);
  if (flags.authentication !== false) {
    entries.set('user', JSON.stringify({ userId: 2, favoriteToken: signedIn ? 'session' : null }));
  }
  const calls = [];
  const state = [];
  let slot = 0;
  let mounted = false;
  const context = vm.createContext({
    AbortController,
    window: { addEventListener() {}, removeEventListener() {}, alert: assert.fail },
    localStorage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) },
  });
  function mock(exports) {
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const key of Object.keys(exports)) this.setExport(key, exports[key]);
    }, { context });
  }
  const modules = {
    react: mock({
      useState(initial) {
        const index = slot++;
        if (!mounted) state[index] = typeof initial === 'function' ? initial() : initial;
        return [state[index], value => {
          state[index] = typeof value === 'function' ? value(state[index]) : value;
        }];
      },
      useEffect(run) { if (!mounted) run(); },
    }),
    './api.js': mock({
      async fetchFavorites(token) { calls.push(['load', token]); return ['batch:abc']; },
      async addFavorite(id, token) { calls.push(['add', id, token]); return ['batch:abc', id]; },
      async removeFavorite(id, token) { calls.push(['remove', id, token]); return ['batch:abc']; },
    }),
  };
  const path = new URL('../src/services/favorites.js', import.meta.url);
  const hook = new vm.SourceTextModule(await readFile(path, 'utf8'), { context });
  await hook.link(name => modules[name]);
  await hook.evaluate();
  function render() {
    slot = 0;
    const result = hook.namespace.default(flags);
    mounted = true;
    return result;
  }
  render();
  await new Promise(resolve => setImmediate(resolve));
  return { render, calls, entries };
}

test('SQL takes priority and never changes browser favorites', async () => {
  for (const browser of [true, false]) {
    const flags = { favorite_matches_backend: true, favorite_matches: browser };
    const { render, calls, entries } = await setup(flags);
    const match = { matchId: 25 };
    assert.equal(render().isFavorite(match), false);
    assert.equal(render().isFavorite({ batchId: 'abc' }), true);
    await render().setFavorite(match, true);
    assert.equal(render().isFavorite(match), true);
    await render().setFavorite(match, false);
    assert.equal(render().isFavorite(match), false);
    assert.deepEqual(calls, [['load', 'session'], ['add', 'match:25', 'session'], ['remove', 'match:25', 'session']]);
    assert.equal(entries.get('footy.favorites.2'), '["match:25"]');
  }
});

test('browser mode and disabled mode skip all database requests', async () => {
  for (const browser of [true, false]) {
    const { render, calls, entries } = await setup({ favorite_matches_backend: false, favorite_matches: browser });
    assert.equal(render().enabled, browser);
    assert.equal(render().isFavorite({ matchId: 25 }), browser);
    if (browser) render().setFavorite({ matchId: 25 }, false);
    assert.equal(entries.get('footy.favorites.2'), browser ? '[]' : '["match:25"]');
    assert.deepEqual(calls, []);
  }
});

test('a login from before the update cannot silently fall back to another list', async () => {
  const { render, calls } = await setup({ favorite_matches_backend: true, favorite_matches: true }, false);
  assert.equal(render().status, 'signin');
  assert.equal(render().isFavorite({ matchId: 25 }), false);
  assert.deepEqual(calls, []);
});

test('guests use their browser list when guest SQL is off', async () => {
  for (const browser of [true, false]) {
    const flags = { authentication: false, guest_favorites_backend: false, favorite_matches_backend: true, favorite_matches: browser };
    const { render, calls, entries } = await setup(flags);
    assert.equal(render().enabled, browser);
    assert.equal(render().isFavorite({ matchId: 25 }), false);
    if (browser) {
      render().setFavorite({ matchId: 33 }, true);
      assert.equal(entries.get("footy.favorites.guest"), '["match:33"]');
    }
    assert.equal(entries.get("footy.favorites.2"), '["match:25"]');
    assert.deepEqual(calls, []);
  }
});

test('guest SQL loads, saves and removes without a token or a browser list', async () => {
  for (const accountSql of [false, true]) {
    const flags = {
      authentication: false,
      guest_favorites_backend: true,
      favorite_matches_backend: accountSql,
      favorite_matches: accountSql,
    };
    const { render, calls, entries } = await setup(flags);
    const match = { matchId: 25 };
    assert.equal(render().status, 'ready');
    assert.equal(render().isFavorite({ batchId: 'abc' }), true);
    await render().setFavorite(match, true);
    assert.equal(render().isFavorite(match), true);
    await render().setFavorite(match, false);
    assert.equal(render().isFavorite(match), false);
    assert.deepEqual(calls, [['load', null], ['add', 'match:25', null], ['remove', 'match:25', null]]);
    assert.equal(entries.has('footy.favorites.guest'), false);
  }
});

test('a signed-in account ignores the guest SQL switch', async () => {
  const flags = { authentication: true, guest_favorites_backend: true, favorite_matches_backend: false, favorite_matches: true };
  const { render, calls } = await setup(flags);
  assert.equal(render().isFavorite({ matchId: 25 }), true);
  assert.deepEqual(calls, []);
});
