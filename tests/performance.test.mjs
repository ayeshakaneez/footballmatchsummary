import test from 'node:test';
import assert from 'node:assert/strict';
import { getPerformance, getHistoryRecords, getSummaryGraphs, sameNameRecord, searchName, teamsForPlayer } from '../src/services/performance.js';

const teams = [
  { teamId: 1, teamName: 'Argentina' },
  { teamId: 2, teamName: 'France' },
];

test('a single match uses its saved ID, and team chips limit the player history to that team', () => {
  const flags = { player_team_filter: true, player_full_name_match: true };
  const opened = { match: { matchId: 25 }, teams, events: [
    { eventType: 'goal', playerName: 'Sam Smith', playerId: 5, teamName: 'France' },
    { eventType: 'foul', teamName: 'Argentina' },
  ] };
  const history = [
    { ...opened, matchId: 25 },
    { matchId: 24, teams, events: [
      { eventType: 'foul', playerName: 'Sam Smith', playerId: 6, teamName: 'Argentina' },
    ] },
  ];
  const current = getSummaryGraphs(opened, [], '', flags);
  assert.deepEqual(current.teams.map(row => [row.name, row.goals, row.fouls]), [['Argentina', 0, 1], ['France', 1, 0]]);
  assert.equal(current.players.length, 1);
  assert.equal(current.players[0].matches[0].matchId, 25);
  const all = getSummaryGraphs(opened, [], '', flags, history);
  assert.equal(all.players[0].matches.length, 2);
  const france = getSummaryGraphs(opened, [], 'France', flags, history);
  assert.equal(france.teams.length, 1);
  assert.equal(france.players[0].name, 'Sam Smith');
  assert.equal(france.players[0].matches.length, 1);
  assert.equal(france.players[0].fouls, 0);
  assert.deepEqual(getSummaryGraphs(opened, [], 'Argentina', flags, history).players, []);
  assert.equal(getSummaryGraphs(opened, [], '', {}, history).players[0].matches.length, 1);
});

test('a live result keeps the zero team, excludes passes and credits only confirmed scorers and foulers', () => {
  const live = { events: [
    { event: 'goal', scorer: { player_name: 'Alex', team_name: 'France' } },
    { event: 'foul', actors: [{ role: 'fouler', player_name: 'Pat', team_name: 'France', unconfirmed: true }] },
    { event: 'pass', team_name: 'Argentina' },
  ] };
  const current = getSummaryGraphs(live, ['France', 'Argentina'], '', {});
  assert.deepEqual(current.teams.map(row => [row.name, row.goals, row.fouls]), [['Argentina', 0, 0], ['France', 1, 1]]);
  assert.deepEqual(current.players.map(row => row.name), ['Alex']);
});

test('search works with a partial name, uppercase letters, spacing or accents', () => {
  assert.equal(searchName('  OUSMANE    Dembélé '), 'ousmane dembele');
  assert.ok(searchName('Ousmane Dembélé').includes(searchName('DEMBele')));
});

test('history combines single uploads and batches by ID, even after a shirt change', () => {
  const matches = [
    {
      teams, batchId: 'batch1',
      events: [{ eventId: 1, eventType: 'foul' }, { eventId: 2, eventType: 'goal' }],
      occurBy: [
        { eventId: 1, playerId: 9, role: 'fouler', detectedPlayerName: 'Alex', teamName: 'France', detectedJerseyNo: 11 },
        { eventId: 2, playerId: 9, role: 'scorer', detectedPlayerName: 'Alex', teamName: 'France', detectedJerseyNo: 11 },
      ],
    },
    {
      teams, matchId: 25,
      events: [{ eventId: 3, eventType: 'goal' }, { eventId: 4, eventType: 'goal' }],
      occurBy: [
        { eventId: 3, playerId: 9, role: 'scorer', detectedPlayerName: 'Alex', teamName: 'France', detectedJerseyNo: 7 },
        { eventId: 4, playerId: 10, role: 'scorer', detectedPlayerName: 'Alex', teamName: 'Argentina' },
      ],
    },
  ];
  const history = getHistoryRecords(matches);
  assert.equal(history.players.length, 2);
  const alex = history.players.find(p => p.key === 9);
  assert.deepEqual([alex.goals, alex.fouls], [2, 1]);
  assert.deepEqual(alex.matches.map(m => m.number), [11, 7]);
  const france = history.teams.find(team => team.name === 'France');
  assert.deepEqual([france.matches.length, france.goals, france.fouls], [2, 2, 1]);
  assert.deepEqual(france.matches.map(match => match.opponent), ['Argentina', 'Argentina']);
});

test('a missing opponent stays unknown in both team and player records', () => {
  const history = getHistoryRecords([{
    matchId: 7, teams: [teams[0]],
    events: [{ eventId: 1, eventType: 'goal', teamName: 'Argentina', playerName: 'Alex' }],
  }]);
  assert.equal(history.teams[0].matches[0].opponent, '');
  assert.equal(history.players[0].matches[0].opponent, '');
});

test('full name mode groups two roster IDs, including accents, while keeping separate team totals', () => {
  const matches = [
    { matchId: 1, teams, events: [
      { eventId: 1, eventType: 'goal', playerId: 7, playerName: 'Alex García', teamName: 'France' },
    ] },
    { batchId: 'clips', teams, events: [
      { eventId: 2, eventType: 'foul', playerId: 8, playerName: 'Alex Garcia', teamName: 'Argentina' },
    ] },
  ];
  const automatic = getHistoryRecords(matches, false, true, true);
  const manual = getHistoryRecords(matches, false, true, false);
  assert.equal(automatic.players.length, 1);
  const player = automatic.players[0];
  assert.deepEqual([player.matches.length, player.goals, player.fouls], [2, 1, 1]);
  assert.deepEqual(player.byTeam.map(t => [t.team, t.goals, t.fouls]), [
    ['France', 1, 0], ['Argentina', 0, 1],
  ]);
  assert.deepEqual(automatic.teams, manual.teams);
  assert.equal(manual.players.length, 2);
  assert.ok(sameNameRecord(manual.players[0], manual.players));
  assert.equal(getHistoryRecords(matches, false, false, true).players.length, 2);
});

test('the team picker includes unplayed teams once and excludes partial name matches', () => {
  const match = { matchId: 6, teams, events: [
    { eventId: 1, eventType: 'foul', playerId: 1052, playerName: 'Ousmane Dembele', teamName: 'France' },
  ] };
  const player = getHistoryRecords([match], false, true, true).players[0];
  const roster = [
    { teamId: 2, team: 'France', name: 'Ousmane Dembele' },
    { teamId: 85, team: 'Paris Saint-Germain', name: 'OUSMANE  Dembélé' },
    { teamId: 85, team: 'Paris Saint-Germain', name: 'Ousmane Dembele' },
    { teamId: 9, team: 'Other', name: 'Ousmane Dembele Jr' },
  ];
  const options = teamsForPlayer(player, roster);
  assert.deepEqual(options.map(t => [t.key, t.matches.length]), [[2, 1], [85, 0]]);
  assert.equal(player.byTeam.length, 1);
  assert.equal(player.matches.length, 1);
});

test('a missing name does not lose a team goal or give it to the goalkeeper', () => {
  const history = getHistoryRecords([{
    teams, matchId: 3,
    players: [{ playerId: 22, name: 'Keeper', teamId: 1 }],
    events: [{ eventId: 6, eventType: 'goal', teamName: 'France' }],
    occurBy: [
      { eventId: 6, role: 'scorer', teamName: 'France' },
      { eventId: 6, role: 'goalkeeper', playerId: 22, teamName: 'Argentina' },
    ],
  }]);
  assert.equal(history.teams.find(t => t.name === 'France').goals, 1);
  assert.deepEqual(history.players, []);
});

test('player filter follows the event team across matches and preserves All teams', () => {
  const matches = [
    {
      matchId: 20, teams, play: [{ playId: 40, teamId: 1 }],
      players: [{ playerId: 9, name: 'Alex', teamId: 2 }],
      events: [{ eventId: 1, eventType: 'goal' }, { eventId: 2, eventType: 'foul' }],
      occurBy: [
        { eventId: 1, role: 'scorer', playerId: 9, playId: 40, detectedJerseyNo: 11 },
        { eventId: 2, role: 'fouler', playerId: 9, playId: 40, detectedJerseyNo: 11 },
      ],
    },
    {
      batchId: 'clips', teams, play: [{ playId: 50, teamId: 2 }],
      players: [{ playerId: 9, name: 'Alex', teamId: 2 }],
      events: [{ eventId: 3, eventType: 'foul' }, { eventId: 4, eventType: 'goal' }],
      occurBy: [
        { eventId: 3, role: 'fouler', playerId: 9, playId: 50, detectedJerseyNo: 7 },
        { eventId: 4, role: 'scorer', playerId: 8, playId: 50, detectedPlayerName: 'Sam' },
        { eventId: 4, role: 'assister', playerId: 9, playId: 50, detectedJerseyNo: 7 },
      ],
    },
  ];
  const original = getHistoryRecords(matches, true, false);
  const filtered = getHistoryRecords(matches, true, true);
  assert.equal(original.players[0].byTeam, undefined);
  assert.deepEqual(original.teams, filtered.teams);
  const alex = filtered.players[0];
  assert.deepEqual(alex.matches, original.players[0].matches);
  assert.deepEqual(alex.matches.map(match => match.opponent), ['France', 'Argentina']);
  assert.deepEqual([alex.goals, alex.fouls, alex.assists], [1, 2, 1]);
  assert.deepEqual(alex.byTeam.map(t => [t.key, t.team, t.goals, t.fouls, t.assists]), [
    [1, 'Argentina', 1, 1, 0], [2, 'France', 0, 1, 1],
  ]);
  assert.deepEqual(alex.byTeam[0].matches, [alex.matches[0]]);
  assert.deepEqual(alex.byTeam[1].matches, [alex.matches[1]]);
  assert.equal(getHistoryRecords(matches, false, true).players[0].byTeam[1].assists, 0);
});

test('an old named player only gets the credited team, never the opponent', () => {
  const match = { matchId: 5, teams, events: [
    { eventId: 1, eventType: 'goal', playerName: 'Sam', teamName: 'France' },
  ] };
  const oldMatch = { ...match, matchId: 4, teams: [] };
  for (const history of [[oldMatch, match], [match, oldMatch]]) {
    const player = getHistoryRecords(history, false, true).players[0];
    assert.deepEqual(player.byTeam.map(t => [t.key, t.team, t.goals]), [[2, 'France', 2]]);
  }
});

test('a saved assist can have a team even when the scorer is missing', () => {
  const match = {
    matchId: 8, teams, play: [{ playId: 55, teamId: 2 }],
    events: [{ eventId: 1, eventType: 'goal' }],
    occurBy: [{ eventId: 1, playId: 55, playerId: 9, detectedPlayerName: 'Sam', role: 'assister' }],
  };
  const player = getHistoryRecords([match], true, true).players[0];
  assert.deepEqual(player.byTeam.map(t => [t.team, t.goals, t.assists]), [['France', 0, 1]]);
});

test('same full name on two rosters can be viewed together without changing either player', () => {
  const matches = [
    { matchId: 5, matchDate: '2026-01-01', teams, events: [
      { eventId: 1, eventType: 'goal', playerName: 'Alex Smith', playerId: 9, teamName: 'France' },
    ] },
    { batchId: 'clips', matchDate: '2026-02-01', teams, events: [
      { eventId: 2, eventType: 'foul', playerName: 'Alex Smith', playerId: 10, teamName: 'Argentina' },
    ] },
  ];
  const { players } = getHistoryRecords(matches, false, true);
  const selected = players.find(p => p.key === 9);
  const combined = sameNameRecord(selected, players);
  assert.deepEqual(combined.otherTeams, ['Argentina']);
  assert.deepEqual(combined.byTeam.map(t => t.key), [2, 1]);
  assert.deepEqual([combined.goals, combined.fouls, combined.matches.length], [1, 1, 2]);
  assert.equal(combined.matches[0].batchId, 'clips');
  assert.deepEqual([selected.goals, selected.fouls, selected.matches.length], [1, 0, 1]);
  const opponents = getHistoryRecords([{ matchId: 1, teams, events: matches.flatMap(m => m.events) }], false, true);
  assert.equal(sameNameRecord(opponents.players[0], opponents.players), null);
  const oldMatch = { matchId: 6, teams: [], events: [{ ...matches[0].events[0], playerId: 10 }] };
  const sameTeam = getHistoryRecords([matches[0], oldMatch], false, true);
  assert.equal(sameNameRecord(sameTeam.players[0], sameTeam.players), null);
});

test('assisters are optional and never receive a goal for an assist', () => {
  const match = {
    teams, matchId: 10,
    players: [{ playerId: 7, name: 'Helper', jerseyNo: 37, teamId: 2 }],
    events: [{ eventId: 10, eventType: 'goal' }, { eventId: 11, eventType: 'foul' }],
    occurBy: [
      { eventId: 10, role: 'scorer', playerId: 9, detectedPlayerName: 'Alex', teamName: 'France' },
      { eventId: 10, role: 'assister', playerId: 7 },
      { eventId: 10, role: 'goalkeeper', playerId: 2, detectedPlayerName: 'Keeper' },
      { eventId: 11, role: 'fouler', playerId: 9, detectedPlayerName: 'Alex', teamName: 'France' },
      { eventId: 11, role: 'fouled', playerId: 3, detectedPlayerName: 'Victim' },
    ],
  };
  const without = getHistoryRecords([match], false);
  const withAssists = getHistoryRecords([match], true);
  assert.deepEqual(without.players.map(p => p.name), ['Alex']);
  assert.deepEqual(withAssists.teams, without.teams);
  assert.deepEqual(withAssists.players.map(p => [p.name, p.goals, p.fouls, p.assists]), [
    ['Alex', 1, 1, 0], ['Helper', 0, 0, 1],
  ]);
  const helper = withAssists.players[1];
  assert.equal(helper.team, 'France');
  assert.equal(helper.matches[0].assists, 1);
  assert.equal(helper.matches[0].number, 37);
});

test('an assist-only match disappears when assists are off but a foul in another match remains', () => {
  const matches = [
    { teams, batchId: 'clips', events: [{ eventId: 1, eventType: 'goal' }], occurBy: [
      { eventId: 1, role: 'scorer', detectedPlayerName: 'Alex', teamName: 'France' },
      { eventId: 1, role: 'assister', detectedPlayerName: 'Sam', teamName: 'France' },
    ] },
    { teams, matchId: 2, events: [{ eventId: 2, eventType: 'foul', playerName: 'Sam', teamName: 'France' }] },
  ];
  const without = getHistoryRecords(matches, false).players.find(p => p.name === 'Sam');
  const withAssists = getHistoryRecords(matches, true).players.find(p => p.name === 'Sam');
  assert.deepEqual(without.matches.map(m => m.matchId), [2]);
  assert.deepEqual([withAssists.matches.length, withAssists.fouls, withAssists.assists], [2, 1, 1]);
});

test('credit each goal or foul once, using roles and not shirt numbers', () => {
  const match = {
    teams,
    play: [{ playId: 50, teamId: 2 }, { playId: 70, teamId: 1 }],
    players: [
      { playerId: 1, name: 'Messi', teamId: 1, jerseyNo: 10 },
      { playerId: 2, name: 'Mbappe', teamId: 2, jerseyNo: 10 },
    ],
    events: [
      { eventId: 1, eventType: 'goal' },
      { eventId: 2, eventType: 'foul' },
      { eventId: 3, eventType: 'goal' },
      { eventId: 4, eventType: 'pass' },
    ],
    occurBy: [
      { eventId: 1, role: 'goalkeeper', playId: 50 },
      { eventId: 1, role: 'scorer', playerId: 1, playId: 70 },
      { eventId: 1, role: 'assister', playId: 70 },
      { eventId: 2, role: 'fouled', playerId: 1, playId: 70 },
      { eventId: 2, role: 'fouler', playerId: 2, playId: 50 },
      { eventId: 3, role: 'scorer', playerId: 1, playId: 70 },
    ],
  };
  const result = getPerformance(match);
  assert.deepEqual(result.players.map(p => [p.name, p.number, p.goals, p.fouls]), [
    ['Messi', 10, 2, 0], ['Mbappe', 10, 0, 1],
  ]);
  assert.deepEqual(result.teams.map(t => [t.name, t.goals, t.fouls]), [
    ['Argentina', 2, 0], ['France', 0, 1],
  ]);
});

test('keep unnamed and unassigned events without blaming the victim', () => {
  const match = {
    teams,
    events: [
      { eventId: 1, eventType: 'foul', playerName: 'Victim' },
      { eventId: 2, eventType: 'goal', teamName: 'France', jerseyNumber: 20 },
    ],
    occurBy: [{ eventId: 1, role: 'fouled', detectedPlayerName: 'Victim' }],
  };
  const result = getPerformance(match);
  assert.equal(result.players[0].name, 'Unidentified');
  assert.equal(result.players[1].number, 20);
  assert.equal(result.teams[0].goals, 0);
  assert.equal(result.teams[1].goals, 1);
  assert.equal(result.teams[2].name, 'Unassigned');
  assert.equal(result.teams[2].fouls, 1);
});

test('legacy matches group saved names by team, and empty teams keep zero totals', () => {
  const result = getPerformance({
    teams,
    events: [
      { eventId: 3, eventType: 'goal', teamName: 'France', playerName: 'Alex' },
      { eventId: 4, eventType: 'foul', teamName: 'France', playerName: 'Alex' },
    ],
  });
  assert.equal(result.players.length, 1);
  assert.equal(result.players[0].goals, 1);
  assert.equal(result.players[0].fouls, 1);
  assert.deepEqual(getPerformance({ teams }).teams.map(t => t.goals), [0, 0]);
});

test('count older names with a unique team and player ID, keeping one row per match', () => {
  const oldGoal = { eventId: 1, eventType: 'goal', teamName: 'france', playerName: 'Dembélé' };
  const foul = { eventId: 2, eventType: 'foul', teamName: 'France', playerName: 'Dembele', playerId: 7 };
  const matches = [
    { matchId: 1, teams, events: [oldGoal] },
    { matchId: 2, teams, events: [oldGoal, foul] },
  ];
  const history = getHistoryRecords(matches);
  assert.equal(history.teams.length, 2);
  assert.equal(history.players.length, 1);
  const player = history.players[0];
  assert.deepEqual([player.key, player.goals, player.fouls], [7, 2, 1]);
  assert.deepEqual(player.matches.map(m => [m.goals, m.fouls]), [[1, 0], [1, 1]]);

  // A second person with the same name on this team makes the old goal ambiguous.
  matches.push({ matchId: 3, teams, events: [{ ...foul, playerId: 8 }] });
  const separate = getHistoryRecords(matches).players;
  assert.equal(separate.length, 3);
  assert.equal(separate.find(row => row.key === 7).goals, 0);
  assert.equal(separate.find(row => row.key === 8).goals, 0);
});
