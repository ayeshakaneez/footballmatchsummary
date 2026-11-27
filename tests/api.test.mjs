import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { unassignedGoalNotice } from '../src/services/eventVisibility.js';

test('a detected goal with an unknown team is visible in live and saved scores', () => {
  const events = [{ event: 'goal' }, { event: 'foul' }];
  assert.equal(unassignedGoalNotice({ events, score_sheet: [{ score: 0 }, { score: 0 }] }), '1 goal · team unconfirmed');
  assert.equal(unassignedGoalNotice({ events: [{ eventType: 'goal' }], play: [{ score: 0 }] }), '1 goal · team unconfirmed');
  assert.equal(unassignedGoalNotice({ events, play: [{ score: 1 }] }), '');
  assert.equal(unassignedGoalNotice({ events: [...events, { event: 'goal' }], play: [{ score: 1 }] }), '2 goals · 1 unassigned');
  assert.equal(unassignedGoalNotice({ events: [], play: [{ score: 0 }] }), '');
});

async function loadApi(fetch) {
  const context = vm.createContext({ window: { location: { hostname: 'localhost' } }, fetch, console });
  const visibility = new vm.SourceTextModule(await readFile(new URL('../src/services/eventVisibility.js', import.meta.url), 'utf8'), { context });
  await visibility.link(() => { throw new Error('Unexpected dependency'); });
  const module = new vm.SourceTextModule(await readFile(new URL('../src/services/api.js', import.meta.url), 'utf8'), {
    context, initializeImportMeta(meta) { meta.env = { VITE_API_BASE_URL: 'http://localhost:8001' }; },
  });
  await module.link(specifier => {
    assert.equal(specifier, './eventVisibility.js');
    return visibility;
  });
  await module.evaluate();
  return module.namespace;
}

function response(data, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

test('match cards map scores to team IDs when backend play order differs', async () => {
  const api = await loadApi(async url => url.endsWith('/api/matches')
    ? response([{ matchId: 5 }])
    : response({ teams: [{ teamId: 1 }, { teamId: 2 }], play: [{ teamId: 2, score: 3 }, { teamId: 1, score: 1 }], events: [] }));
  const matches = await api.fetchAllMatches();
  assert.equal(matches[0].play[0].score, 1);
  assert.equal(matches[0].play[1].score, 3);
});

test('new empty database has no invented latest match or highlights', async () => {
  const api = await loadApi(async () => response([]));
  assert.equal(await api.fetchLatestMatch(), null);
  assert.equal((await api.fetchHighlights()).length, 0);
});

test('team confirmation preserves the original JSON names and endpoint', async () => {
  let sent;
  const api = await loadApi(async (url, options) => { sent = { url, options }; return response({ status: 'queued' }); });
  await api.confirmTeams('job/one', { team_1_name: 'Team One', team_2_name: 'Team Two' });
  assert.equal(sent.url, 'http://localhost:8001/api/processing/confirm-teams/job%2Fone');
  assert.equal(sent.options.method, 'POST');
  assert.deepEqual(JSON.parse(sent.options.body), { team_1_name: 'Team One', team_2_name: 'Team Two' });
});

test('processing errors and validation messages reach the caller', async () => {
  const api = await loadApi(async () => response({ detail: [{ msg: 'Team is required' }] }, false, 422));
  await assert.rejects(() => api.getJobStatus('job-one'), /Team is required/);
});

test('job result requires the actual backend result object', async () => {
  const api = await loadApi(async () => response({ status: 'processing' }));
  await assert.rejects(() => api.getJobResult('job-one'), /no analysis result/);
});

test('login and registration retain the backend authentication contract', async () => {
  const calls = [];
  const api = await loadApi(async (url, options) => { calls.push({ url, options }); return response({ userId: 1 }); });
  await api.signIn({ email: 'test@example.com', password: 'test-password' });
  await api.signUp({ username: 'tester', email: 'test@example.com', password: 'test-password' });
  assert.equal(calls[0].url, 'http://localhost:8001/api/users/login');
  assert.equal(calls[1].url, 'http://localhost:8001/api/users/register');
  assert.equal(JSON.parse(calls[1].options.body).username, 'tester');
});
