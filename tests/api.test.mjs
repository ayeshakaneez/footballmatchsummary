import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { getGoalBuildUp, getPassDetails, getGoalAssister, countPassesByTeam, countGoalsAndFouls, eventsForTeam, isPass, goalOrFoulDetails, unassignedGoalNotice, visibleClips } from '../src/services/eventVisibility.js';

test('scoreboard filter keeps goals, committed fouls and passes for one team in match order', () => {
  const events = [
    { eventType: 'foul', teamName: 'France', clipFileLocation: '/one/foul.mp4' },
    { eventType: 'goal', teamName: 'Argentina', clipFileLocation: '/one/goal.mp4' },
    { eventType: 'pass', teamName: 'Argentina' },
    { eventType: 'foul', teamName: ' ARGENTINA ', clipFileLocation: '/two/foul.mp4' },
    { eventType: 'goal', teamName: 'France', clipFileLocation: '/two/goal.mp4' },
    { eventType: 'foul', teamName: null },
  ];
  const argentina = eventsForTeam(events, 'Argentina');
  assert.deepEqual(argentina, [events[1], events[2], events[3]]);
  assert.deepEqual(countGoalsAndFouls(argentina), { goalCount: 1, foulCount: 1 });
  assert.deepEqual(visibleClips({ events: argentina }).map(clip => clip.url), ['/one/goal.mp4', '/two/foul.mp4']);
  assert.deepEqual(eventsForTeam(events, 'France'), [events[0], events[4]]);
  assert.deepEqual(eventsForTeam(events, 'Other'), []);
  assert.equal(eventsForTeam(events, ''), events);
  assert.equal(events.length, 6);
});

test('live team filter uses the fouler, scorer and passer when the event lacks a team', () => {
  const foul = { event: 'foul', actors: [
    { role: 'fouled', team_name: 'Red' }, { role: 'fouler', team_name: 'Blue' },
  ] };
  const goal = { event: 'goal', scorer: { team_name: 'Red' } };
  const pass = { event: 'cross', actors: [{ role: 'passer', team_name: 'Blue' }] };
  const events = [foul, goal, pass, { event: 'foul', actors: [{ role: 'fouled', team_name: 'Red' }] }];
  assert.deepEqual(eventsForTeam(events, 'Blue'), [foul, pass]);
  assert.deepEqual(eventsForTeam(events, 'Red'), [goal]);
  assert.equal(countPassesByTeam(events, ['Red', 'Blue'])[1].count, 1);
});

test('each goal uses its own saved assister, even when two clips have the same time', () => {
  const match = {
    occurBy: [
      { eventId: 12, role: 'assister', detectedPlayerName: 'Jules' },
      { eventId: 9, role: 'scorer', detectedPlayerName: 'Talbi', detectedJerseyNo: 7 },
      { eventId: 9, role: 'assister', playerId: 37, detectedPlayerName: 'Ta Bi', detectedJerseyNo: 37 },
      { eventId: 15, role: 'assister', playerId: 37 },
      { eventId: 17, role: 'assister', detectedJerseyNo: 11 },
    ],
    players: [{ playerId: 37, name: 'Ta Bi', jerseyNo: 14 }],
  };
  const goal = { eventType: 'goal', timeSec: 10 };
  assert.equal(getGoalAssister({ ...goal, eventId: 9 }, match), '#37 Ta Bi');
  assert.equal(getGoalAssister({ ...goal, eventId: 12 }, match), 'Jules');
  assert.equal(getGoalAssister({ ...goal, eventId: 15 }, match), '#14 Ta Bi');
  assert.equal(getGoalAssister({ ...goal, eventId: 17 }, match), null);
  assert.equal(getGoalAssister({ ...goal, eventId: 18 }, match), null);
  assert.equal(getGoalAssister({ eventId: 9, eventType: 'foul' }, match), null);
});

test('live goal only shows a confirmed assister and never guesses from a pass', () => {
  const helper = { role: 'assister', player_name: 'Alex', jersey_number: 8 };
  const goal = { event: 'goal', actors: [{ role: 'scorer', player_name: 'Sam' }, helper] };
  assert.equal(getGoalAssister(goal, {}), '#8 Alex');
  assert.equal(getGoalAssister({ ...goal, event: 'pass' }, {}), null);
  helper.unconfirmed = true;
  assert.equal(getGoalAssister(goal, {}), null);
});

test('a saved goal shows the last three connected passes in playing order', () => {
  const goal = { eventId: 5, eventType: 'goal', teamName: 'France', timeSec: 21 };
  const match = { events: [goal], occurBy: [], players: [] };
  const players = ['First', 'Alex', 'Sam', 'Lee', 'Kai'];
  for (let i = 0; i < players.length; i++) {
    match.players.push({ playerId: i + 1, name: players[i], jerseyNo: i + 7 });
  }
  for (const id of [4, 1, 3, 2]) {
    match.events.push({ eventId: id, eventType: 'pass', teamName: 'France', timeSec: id * 4 });
    match.occurBy.push({ eventId: id, role: 'receiver', playerId: id + 1 });
    match.occurBy.push({ eventId: id, role: 'passer', playerId: id });
  }
  match.occurBy.push({ eventId: 5, role: 'scorer', playerId: 5 });
  match.occurBy.push({ eventId: 5, role: 'assister', playerId: 4 });
  const passes = getGoalBuildUp(goal, match);
  assert.deepEqual(passes.map(pass => pass.eventId), [2, 3, 4]);
  assert.deepEqual(getPassDetails(passes[2], match), { passer: '#10 Lee', receiver: '#11 Kai' });
  assert.deepEqual(match.events.map(row => row.eventId), [5, 4, 1, 3, 2]);

  // A known assist by a different player rules out the guessed sequence.
  match.occurBy.at(-1).playerId = 2;
  assert.deepEqual(getGoalBuildUp(goal, match), []);
});

function livePass(frame, from, to, team = 'France') {
  return { event: 'pass', frame, team_name: team, actors: [
    { role: 'passer', jersey_number: from },
    { role: 'receiver', jersey_number: to },
  ] };
}

test('goal build-up supports shirt-only live events and stops at a broken connection', () => {
  const goal = { event: 'goal', frame: 100, team_name: 'France', scorer: { jersey_number: 10 } };
  const first = livePass(10, 4, 7);
  const last = livePass(80, 7, 10);
  const future = livePass(110, 6, 10);
  const match = { events: [first, last, goal, future] };
  assert.deepEqual(getGoalBuildUp(goal, match), [first, last]);
  assert.deepEqual(getPassDetails(last, match), { passer: '#7', receiver: '#10' });
  for (const interruption of [
    livePass(40, 3, 7, 'Argentina'), livePass(40, 6, 9), livePass(40, null, 7),
    { event: 'foul', frame: 40 }, { event: 'goal', frame: 40 }, { event: 'corner', frame: 40 },
  ]) {
    match.events = [first, interruption, last, goal];
    assert.deepEqual(getGoalBuildUp(goal, match), [last]);
  }
  assert.deepEqual(getGoalBuildUp(last, match), []);
  assert.deepEqual(getGoalBuildUp(goal, { events: [first, goal] }), []);
  assert.deepEqual(getGoalBuildUp(goal, { events: [{ ...last, end_frame: 105 }, goal] }), []);
  assert.deepEqual(getGoalBuildUp({ ...goal, scorer: {} }, match), []);
});

test('combined clips with the same clock use only passes from the correct video', () => {
  const first = { ...livePass(10, 4, 7), sourceMatchId: 25 };
  const last = { ...livePass(18, 7, 10), event: 'cross', sourceMatchId: 26 };
  const goal = { event: 'goal', frame: 20, team_name: 'France', sourceMatchId: 26, scorer: { jersey_number: 10 } };
  const otherGoal = { ...goal, sourceMatchId: 25, scorer: { jersey_number: 7 } };
  const match = { events: [first, otherGoal, last, goal] };
  assert.deepEqual(getGoalBuildUp(goal, match), [last]);
  assert.deepEqual(getGoalBuildUp(otherGoal, match), [first]);
});

test('a name-only pass can precede the scoring shot but never crosses team or player IDs', () => {
  const pass = { eventId: 2, eventType: 'pass', timeSec: 8, teamName: 'France' };
  const shot = { eventId: 3, eventType: 'shot', timeSec: 9, teamName: 'France' };
  const goal = { eventId: 4, eventType: 'goal', timeSec: 10, teamName: 'France', playerName: 'Kai' };
  const match = { events: [goal, shot, pass], occurBy: [
    { eventId: 2, role: 'passer', detectedPlayerName: 'Sam' },
    { eventId: 2, role: 'receiver', detectedPlayerName: 'Kai', playerId: 7 },
    { eventId: 3, role: 'shooter', detectedPlayerName: 'Kai' },
  ] };
  assert.deepEqual(getGoalBuildUp(goal, match), [pass]);
  pass.teamName = 'Argentina';
  assert.deepEqual(getGoalBuildUp(goal, match), []);
  pass.teamName = 'France';
  goal.playerId = 8;
  assert.deepEqual(getGoalBuildUp(goal, match), []);
});

test('passers and receivers share an event ID, even when the receiver was saved first', () => {
  const first = { eventId: 41, eventType: 'pass', teamName: 'France', sourceMatchId: 25, timeSec: 10 };
  const second = { eventId: 42, eventType: 'pass', teamName: 'France', sourceMatchId: 26, timeSec: 10 };
  const match = {
    players: [{ playerId: 99, name: 'Jordan', jerseyNo: 12 }],
    occurBy: [
      { eventId: 42, role: 'passer', playerId: 99, detectedJerseyNo: 8 },
      { eventId: 41, role: 'receiver', detectedJerseyNo: 7 },
      { eventId: 41, role: 'passer', detectedPlayerName: 'Alex', detectedJerseyNo: 4 },
      { eventId: 42, role: 'receiver', detectedPlayerName: 'Sam' },
    ],
  };
  assert.deepEqual(getPassDetails(first, match), { passer: '#4 Alex', receiver: '#7' });
  assert.deepEqual(getPassDetails(second, match), { passer: '#8 Jordan', receiver: 'Sam' });
  const events = [first, { eventType: 'goal' }, second];
  const teams = ['France', 'Argentina'];
  const totals = countPassesByTeam(events, teams, true);
  assert.equal(totals[0].count, 2);
  assert.deepEqual(totals[0].passes, [first, second]);
  assert.equal(totals[1].count, 0);
  assert.equal(countPassesByTeam(events, teams, false)[0].passes, undefined);
});

test('live passes keep shirt numbers and hide unconfirmed names and tracking IDs', () => {
  const event = { event: 'cross', actors: [
    { role: 'passer', jersey_number: 8, unconfirmed: true, player_name: 'Guess' },
    { role: 'receiver', jersey_number: 11, player_name: 'Unknown player' },
  ] };
  assert.deepEqual(getPassDetails(event, {}), { passer: '#8', receiver: '#11' });
  event.actors = [{ role: 'receiver', jersey_number: 5, player_name: 'Lee' }, { role: 'passer', track_id: 887 }];
  assert.deepEqual(getPassDetails(event, {}), { passer: 'Unknown', receiver: '#5 Lee' });
  assert.deepEqual(getPassDetails({ event: 'pass' }, {}), { passer: 'Unknown', receiver: 'Unknown' });
});

test('team pass totals count saved and live events once, including combined matches', () => {
  const events = [
    { eventId: 1, eventType: 'pass', teamName: 'France', playerName: 'Alex', sourceMatchId: 25 },
    { eventId: 2, eventType: 'pass', teamName: 'France', sourceMatchId: 26 },
    { event: 'cross', team_name: 'Argentina' },
    { event: 'pass', team_name: ' FRANCE ', actors: [{ role: 'passer' }, { role: 'receiver' }] },
    { eventType: 'pass', teamName: null },
    { eventType: 'goal', teamName: 'France', actors: [{ role: 'assister' }] },
    { eventType: 'foul', teamName: 'Argentina' },
  ];
  const teams = ['France', 'Argentina'];
  assert.deepEqual(countPassesByTeam(events, teams), [
    { team: 'France', count: 3 }, { team: 'Argentina', count: 1 }, { team: 'Team unconfirmed', count: 1 },
  ]);
  assert.deepEqual(countPassesByTeam([events[0]], teams), [
    { team: 'France', count: 1 }, { team: 'Argentina', count: 0 },
  ]);
  assert.deepEqual(countPassesByTeam([], teams), []);
  assert.deepEqual(events.filter(event => !isPass(event)), events.slice(-2));
  assert.equal(events[0].playerName, 'Alex');
});

test('highlight captions follow full clip URLs across chunks and group shared footage', () => {
  const first = '/clips/first/goal-01.mp4';
  const second = '/clips/second/goal-01.mp4';
  const resolve = path => new URL(path, 'http://localhost:8001').href;
  const goal = { eventType: 'goal', clipFileLocation: resolve(first) };
  const foul = { event: 'foul', clip_url: second };
  const shot = { type: 'shot', video_path: first };
  const pass = { eventType: 'pass' };
  const data = { clips: [{ url: first }, { url: second }], events: [foul, pass, shot, goal] };
  assert.deepEqual(visibleClips(data, resolve).map(clip => clip.events), [[shot, goal], [foul]]);
  assert.deepEqual(visibleClips({ events: data.events }, resolve).map(clip => clip.events), [[foul], [shot, goal]]);
});

test('a detected goal with an unknown team is visible in live and saved scores', () => {
  const events = [{ event: 'goal' }, { event: 'foul' }];
  assert.equal(unassignedGoalNotice({ events, score_sheet: [{ score: 0 }, { score: 0 }] }), '1 goal · team unconfirmed');
  assert.equal(unassignedGoalNotice({ events: [{ eventType: 'goal' }], play: [{ score: 0 }] }), '1 goal · team unconfirmed');
  assert.equal(unassignedGoalNotice({ events, play: [{ score: 1 }] }), '');
  assert.equal(unassignedGoalNotice({ events: [...events, { event: 'goal' }], play: [{ score: 1 }] }), '2 goals · 1 unassigned');
  assert.equal(unassignedGoalNotice({ events: [], play: [{ score: 0 }] }), '');
});

async function loadApi(fetch, user = null) {
  const localStorage = {
    getItem(key) {
      if (key === 'user' && user) return JSON.stringify(user);
      return null;
    },
  };
  const window = { location: { hostname: 'localhost' }, localStorage };
  const context = vm.createContext({ window, localStorage, fetch, console });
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

test('overall summary reads and generation use the same selection without a user ID', async () => {
  const actions = [];
  const selection = { performance_type: 'team', view_type: 'comparison', keys: ['1', '2'] };
  const api = await loadApi(async (url, request) => {
    assert.equal(request.method, 'POST');
    assert.deepEqual(JSON.parse(request.body), selection);
    actions.push(url);
    return response({ summary: 'Shared.', outdated: false });
  }, { userId: 25 });
  for (const action of ['read', 'generate']) {
    const result = await api.requestPerformanceSummary(action, JSON.stringify(selection));
    assert.equal(result.summary, 'Shared.');
  }
  assert.deepEqual(actions, [
    'http://localhost:8001/api/performance/summary/read',
    'http://localhost:8001/api/performance/summary/generate',
  ]);
});

test('team summaries encode the selected team and keep the normal match and batch URLs', async () => {
  const urls = [];
  const api = await loadApi(async (url, settings) => {
    assert.equal(settings.method, 'POST');
    urls.push(url.replace('http://localhost:8001', ''));
    return response({ summary: 'Goal.' });
  });
  await api.fetchWrittenSummary(25, null);
  await api.fetchWrittenSummary(25, null, undefined, 'A & B');
  await api.fetchWrittenSummary(null, 'abc', undefined, 'Argentina');
  await api.fetchWrittenSummary(null, 'abc', undefined, '');
  assert.deepEqual(urls, [
    '/api/matches/25/written-summary', '/api/matches/25/written-summary?team=A%20%26%20B',
    '/api/batches/abc/written-summary?team=Argentina', '/api/batches/abc/written-summary',
  ]);
});

test('opening a saved summary reads the match, batch or selected team without generating text', async () => {
  const urls = [];
  const signal = new AbortController().signal;
  const api = await loadApi(async (url, settings) => {
    assert.equal(settings.method, 'GET');
    assert.equal(settings.signal, signal);
    urls.push(url.replace('http://localhost:8001', ''));
    return response({ summary: url.includes('?team=') ? null : 'Saved recap.' });
  });
  assert.equal((await api.fetchSavedWrittenSummary(25, null, signal)).summary, 'Saved recap.');
  assert.equal((await api.fetchSavedWrittenSummary(25, null, signal, 'A & B')).summary, null);
  assert.equal((await api.fetchSavedWrittenSummary(null, 'abc', signal)).summary, 'Saved recap.');
  assert.equal((await api.fetchSavedWrittenSummary(null, 'abc', signal, 'France')).summary, null);
  assert.deepEqual(urls, [
    '/api/matches/25/written-summary', '/api/matches/25/written-summary?team=A%20%26%20B',
    '/api/batches/abc/written-summary', '/api/batches/abc/written-summary?team=France',
  ]);
});

test('player team lookup requests the current database roster', async () => {
  const roster = [{ name: 'Alex Smith', teamId: 2, team: 'France' }];
  const api = await loadApi(async (url, settings) => {
    assert.equal(url, 'http://localhost:8001/api/players/roster-teams');
    assert.equal(settings.method, 'GET');
    return response(roster);
  });
  assert.deepEqual(await api.fetchPlayerTeams(), roster);
});

test('separate highlights use each reel once and keep older clips in match order', async () => {
  const api = await loadApi();
  const events = [
    { eventType: 'goal', typeReelUrl: '/goals.mp4', clipFileLocation: '/first.mp4' },
    { eventType: 'foul', clipFileLocation: '/one/foul-01.mp4' },
    { eventType: 'goal', typeReelUrl: '/goals.mp4', clipFileLocation: '/second.mp4' },
    { event: 'foul', clip_url: '/two/foul-01.mp4' },
    { event: 'foul', clip_url: '/two/foul-01.mp4' },
    { eventType: 'goal' },
  ];
  assert.deepEqual([...api.getEventVideos(events, 'goal')], ['http://localhost:8001/goals.mp4']);
  assert.deepEqual([...api.getEventVideos(events, 'foul')], [
    'http://localhost:8001/one/foul-01.mp4', 'http://localhost:8001/two/foul-01.mp4',
  ]);
  assert.deepEqual([...api.getEventVideos([], 'goal')], []);
});

test('saved highlights show the scorer and shirt number without legacy assist text', async () => {
  const goal = {
    eventType: 'goal', playerId: 657, playerName: 'Chemsdine Talbi',
    teamName: 'Sunderland', jerseyNumber: 7, clipFileLocation: '/goal.mp4',
    description: 'Goal by Talbi, assisted by Ta Bi (ID 657)',
  };
  const api = await loadApi(async () => response({ events: [goal] }));
  const [highlight] = await api.fetchHighlights(6);
  assert.equal(highlight.title, 'Goal');
  assert.equal(highlight.player, '#7 Chemsdine Talbi');
  assert.equal(highlight.team, 'Sunderland');
  assert.equal(highlight.description, '');
});

test('a live foul uses the fouler when the victim appears first', () => {
  const victim = { role: 'fouled', player_name: 'A Sunderland player', jersey_number: 5 };
  const fouler = { role: 'fouler', player_name: 'Nathan Collins', jersey_number: 22 };
  assert.deepEqual(goalOrFoulDetails({
    event: 'foul', team_name: 'Brentford', actors: [victim, fouler],
  }), {
    label: 'Foul', player: '#22 Nathan Collins', team: 'Brentford',
    fouledPlayer: { label: '#5 A Sunderland player', team: undefined },
  });
  const unknownFouler = goalOrFoulDetails({
    event: 'foul', team_name: 'Brentford', scorer: victim, actors: [victim], playerId: 657,
  });
  assert.equal(unknownFouler.player, 'Fouler unknown');
  assert.equal(unknownFouler.fouledPlayer, undefined);
  assert.equal(goalOrFoulDetails({
    event: 'foul', actors: [fouler, { ...victim, unconfirmed: true }],
  }).fouledPlayer, undefined);
});

test('a saved foul highlight includes only the fouled player for that event', async () => {
  const foul = {
    eventId: 4, eventType: 'foul', jerseyNumber: 22, playerName: 'Nathan Collins',
    teamName: 'Brentford', clipFileLocation: '/foul.mp4',
  };
  const victim = {
    eventId: 4, role: 'fouled', detectedPlayerName: 'Test Opponent', detectedJerseyNo: 5,
    teamName: 'Sunderland', playerId: 657,
  };
  const api = await loadApi(async () => response({
    events: [foul], occurBy: [{ ...victim, eventId: 3, detectedPlayerName: 'Other event' }, victim],
  }));
  const [highlight] = await api.fetchHighlights(6);
  assert.equal(highlight.player, '#22 Nathan Collins');
  assert.equal(highlight.fouledPlayer.label, '#5 Test Opponent');
  assert.equal(highlight.fouledPlayer.team, 'Sunderland');
  assert.equal(highlight.description, '');
});

test('guests and signed-in users both see the same shared history and latest match', async () => {
  // The latest match belongs to someone other than the signed-in user.
  const matches = [{ matchId: 26, userId: 7 }, { matchId: 25, userId: 2 }];
  for (const user of [null, { userId: 2, favoriteToken: 'test-session' }]) {
    const historyRequests = [];
    const api = await loadApi(async (url, settings) => {
      if (new URL(url).pathname === '/api/history') {
        historyRequests.push(url);
        assert.equal(settings.method, 'GET');
        assert.equal(settings.body, undefined);
        return response(matches);
      }
      return response({ teams: [], events: [] });
    }, user);

    const cards = await api.fetchAllMatches();
    assert.deepEqual(Array.from(cards, card => card.matchId), [26, 25]);
    assert.equal((await api.fetchLatestMatch()).matchId, 26);
    assert.deepEqual(historyRequests, [
      'http://localhost:8001/api/history',
      'http://localhost:8001/api/history',
    ]);
  }
});

test('match cards map scores to team IDs when backend play order differs', async () => {
  const api = await loadApi(async url => url.endsWith('/api/history')
    ? response([{ matchId: 5 }])
    : response({ teams: [{ teamId: 1 }, { teamId: 2 }], play: [{ teamId: 2, score: 3 }, { teamId: 1, score: 1 }], events: [] }));
  const matches = await api.fetchAllMatches();
  assert.equal(matches[0].play[0].score, 1);
  assert.equal(matches[0].play[1].score, 3);
});

test('a combined history entry opens the same match, reel and events from History and Highlights', async () => {
  const entry = { batchId: 'saved-batch', matchDate: '2026-12-06' };
  const requests = [];
  const api = await loadApi(async url => {
    requests.push(new URL(url).pathname);
    if (url.endsWith('/api/history')) return response([entry]);
    assert.ok(url.endsWith('/api/batches/saved-batch/match'));
    return response({ batchId: entry.batchId, match: entry, teams: [{ teamId: 2 }, { teamId: 1 }],
      play: [{ teamId: 1, score: 1 }, { teamId: 2, score: 1 }], reelUrl: '/combined.mp4',
      events: ['foul', 'goal', 'foul', 'goal'].map((eventType, i) => ({
        eventId: i + 1, eventType, clipFileLocation: '/' + i + '.mp4',
      })) });
  });
  const cards = await api.fetchAllMatches();
  assert.equal(cards.length, 1);
  assert.equal(cards[0].eventCount, 4);
  assert.equal(cards[0].reelUrl, '/combined.mp4');
  assert.equal((await api.fetchLatestMatch()).batchId, entry.batchId);
  const highlights = await api.fetchHighlights(null, entry.batchId);
  assert.equal(highlights.length, 4);
  assert.ok(highlights.every(h => h.batchId === entry.batchId));
  assert.ok(!requests.some(url => url.includes('/matches/')));
});

test('Home groups only goal and foul videos, with one saved master reel per match or batch', async () => {
  const requests = [];
  const api = await loadApi(async url => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (path === '/api/history') return response([{ batchId: 'abc' }, { matchId: 25 }, { matchId: 26 }]);
    if (path === '/api/batches/abc/match') return response({
      reelUrl: '/combined.mp4',
      events: [
        { eventType: 'foul', eventId: 1, clipFileLocation: '/first/foul.mp4', teamName: 'Blue' },
        { eventType: 'goal', eventId: 2, clipFileLocation: '/second/goal.mp4', playerName: 'Alex', jerseyNumber: 7 },
        { eventType: 'pass', eventId: 3, clipFileLocation: '/pass.mp4' },
      ],
    });
    if (path === '/api/matches/25') return response({
      reelUrl: '/match.mp4',
      events: [{ eventType: 'goal', clipFileLocation: '/match/goal.mp4' }, { eventType: 'foul' }],
    });
    if (path === '/api/matches/26') return response({
      events: [{ eventType: 'foul', clipFileLocation: '/old/foul.mp4' }],
    });
    assert.fail('Unexpected request ' + path);
  });
  const groups = await api.fetchHomeHighlights();
  const paths = videos => Array.from(videos, video => new URL(video.videoPath).pathname);
  assert.deepEqual(paths(groups.All), ['/first/foul.mp4', '/second/goal.mp4', '/match/goal.mp4', '/old/foul.mp4']);
  assert.deepEqual(paths(groups.Goals), ['/second/goal.mp4', '/match/goal.mp4']);
  assert.deepEqual(paths(groups.Fouls), ['/first/foul.mp4', '/old/foul.mp4']);
  assert.deepEqual(paths(groups['Master Highlights']), ['/combined.mp4', '/match.mp4']);
  assert.equal(groups.Goals[0].details.player, '#7 Alex');
  assert.equal(groups.Fouls[0].details.team, 'Blue');
  assert.equal(groups['Master Highlights'][0].match.batchId, 'abc');
  assert.equal(requests.length, 4);
});

test('new empty database has no invented latest match or highlights', async () => {
  const api = await loadApi(async () => response([]));
  assert.equal(await api.fetchLatestMatch(), null);
  assert.equal((await api.fetchHighlights()).length, 0);
  const groups = await api.fetchHomeHighlights();
  for (const videos of Object.values(groups)) assert.equal(videos.length, 0);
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
  const login = await api.signIn({ email: 'test@example.com', password: 'test-password' });
  const registration = await api.signUp({ username: 'tester', email: 'test@example.com', password: 'test-password' });
  assert.equal(login.userId, 1);
  assert.equal(registration.userId, 1);
  assert.equal(calls[0].url, 'http://localhost:8001/api/users/login');
  assert.equal(calls[1].url, 'http://localhost:8001/api/users/register');
  assert.equal(JSON.parse(calls[1].options.body).username, 'tester');
});

test('database favorites send the login token and never call History deletion', async () => {
  const calls = [];
  const api = await loadApi(async (url, options) => {
    calls.push([options.method, new URL(url).pathname, options.headers?.Authorization]);
    return response([]);
  });
  await api.fetchFavorites('test-session');
  await api.addFavorite('match:25', 'test-session');
  await api.removeFavorite('batch:abc', 'test-session');
  await api.signOut('test-session');
  await api.fetchFeatures();
  assert.deepEqual(calls, [
    ['GET', '/api/favorites', 'Bearer test-session'],
    ['PUT', '/api/favorites/match%3A25', 'Bearer test-session'],
    ['DELETE', '/api/favorites/batch%3Aabc', 'Bearer test-session'],
    ['POST', '/api/users/logout', 'Bearer test-session'],
    ['GET', '/api/features', undefined],
  ]);
});

test('JSON requests keep backend messages, HTTP status and cancellation', async () => {
  const signal = new AbortController().signal;
  const api = await loadApi(async (url, options) => {
    assert.equal(options.signal, signal);
    return response({ detail: 'Batch not found.' }, false, 404);
  });
  await assert.rejects(api.getBatchStatus('gone', signal), { message: 'Batch not found.', status: 404 });
});

test('batch actions and both written summaries use the same routes as FastAPI', async () => {
  const calls = [];
  const api = await loadApi(async (url, options) => {
    assert.equal(options.method, 'POST');
    calls.push([new URL(url).pathname, options.body]);
    return response({ summary: 'Match recap' });
  });
  const names = { team_1_name: 'Argentina', team_2_name: 'France' };
  await api.updateChunk('b', 'c', 'teams', names);
  await api.updateChunk('b', 'c', 'retry');
  await api.updateChunk('b', 'c', 'exclude');
  await api.retryBatchHighlight('b');
  assert.equal((await api.fetchWrittenSummary(25)).summary, 'Match recap');
  await api.fetchWrittenSummary(null, 'b');
  assert.deepEqual(calls, [
    ['/api/batches/b/chunks/c/teams', JSON.stringify(names)],
    ['/api/batches/b/chunks/c/retry', undefined],
    ['/api/batches/b/chunks/c/exclude', undefined],
    ['/api/batches/b/retry-highlight', undefined],
    ['/api/matches/25/written-summary', undefined],
    ['/api/batches/b/written-summary', undefined],
  ]);
});

test('deleting a card during loading leaves other cards visible', async () => {
  const api = await loadApi(async url => {
    if (url.endsWith('/history')) return response([{ matchId: 25 }, { matchId: 26 }]);
    if (url.endsWith('/25')) return response({ detail: 'Match not found.' }, false, 404);
    return response({ teams: [], events: [] });
  });
  const cards = await api.fetchAllMatches();
  assert.equal(cards.length, 1);
  assert.equal(cards[0].matchId, 26);
});

test('delete sends only the selected single or batch ID, even when a batch has a match ID', async () => {
  const calls = [];
  const api = await loadApi(async (url, options) => {
    calls.push(options.method + ' ' + new URL(url).pathname);
    return response(null, true, 204);
  });
  await api.deleteMatch({ matchId: 25 });
  await api.deleteMatch({ batchId: 'a-b', matchId: 26 });
  assert.throws(() => api.deleteMatch({}), /no match ID/);
  assert.deepEqual(calls, ['DELETE /api/matches/25', 'DELETE /api/batches/a-b']);
});

test('teams, settings and the player photo picker use the backend API', async () => {
  const calls = [];
  const api = await loadApi(async (url, options) => {
    calls.push({ path: new URL(url).pathname, ...options });
    return response({});
  });
  const form = new FormData();
  await api.fetchTeams();
  await api.fetchFeatures();
  await api.fetchRoster();
  await api.fetchPlayerPhotos(10);
  await api.uploadPlayerPhotos(10, form);
  await api.deletePlayerPhoto(10, 'a/b');
  assert.deepEqual(calls.map(call => call.method + ' ' + call.path), [
    'GET /api/teams', 'GET /api/features', 'GET /api/players/roster',
    'GET /api/players/10/reference-images',
    'POST /api/players/10/reference-images', 'DELETE /api/players/10/reference-images/a%2Fb',
  ]);
  assert.equal(calls[4].body, form);
  assert.equal(calls[4].headers, undefined);
});
