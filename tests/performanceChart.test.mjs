import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { cloneElement, createElement, Fragment, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as Recharts from 'recharts';
import { transformWithOxc } from 'vite';
import * as performance from '../src/services/performance.js';

async function readComponent(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { code } = await transformWithOxc(source, path, {
    jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'Fragment' },
  });
  return code;
}

const screenCode = await readComponent('../src/screens/PerformanceScreen.jsx');
const chartCode = await readComponent('../src/components/PerformanceChart.jsx');

// Render the screen with saved records and interact through its visible controls.
async function setup({ teams = [], players = [], roster = [], teamId, flags: overrides, pageState }) {
  const flags = {
    player_performance: true, team_performance: true, performance_search: true,
    player_performance_chart: true, team_performance_chart: true,
    show_player_chart_initially: true, show_team_chart_initially: true,
    show_players_initially: true, show_teams_initially: true,
    performance_comparison: true, performance_line_graph: true,
    performance_bar_graph: true, performance_match_table: true,
    ...overrides,
  };
  const location = { key: 'test', state: teamId == null ? null : { teamId } };
  const buttons = new Map();
  const fields = new Map();
  const requests = [];
  const loads = [];
  const state = [];
  let index = 0;
  let lastChartKey;
  const plot = {};
  function element(tag, props, ...children) {
    // Server rendering has no measured width. Check what the screen gives Recharts.
    if (tag === Recharts.LineChart || tag === Recharts.BarChart) {
      plot.chart = tag;
      plot.rows = Array.from(props.data);
    }
    if (tag === Recharts.Line || tag === Recharts.Bar) plot.series.push([tag, props.dataKey]);
    if (tag === Recharts.Line) plot.widths[props.dataKey] = props.strokeWidth;
    if (tag === Recharts.ReferenceLine) plot.guides.push(props.y);
    if (tag === Recharts.LabelList) plot.labels.push(props.dataKey);
    if (tag === Recharts.XAxis) plot.x = props;
    if (tag === Recharts.YAxis) plot.y = props;
    if (tag === Recharts.Tooltip) plot.tooltip = props.content;
    // React starts fresh when a keyed chart is replaced.
    if (tag === chartModule.namespace.default && props.key !== lastChartKey) {
      state.length = index;
      lastChartKey = props.key;
    }
    if (tag === 'button' && props?.onClick && !props.disabled) {
      const title = children.flat().filter(child => typeof child === 'string' || typeof child === 'number').join('').trim();
      buttons.set(title, props.onClick);
      if (props['aria-label']) buttons.set(props['aria-label'], props.onClick);
    }
    if ((tag === 'input' && props.type === 'search') || tag === 'select') {
      fields.set(props['aria-label'], props.onChange);
    }
    if (tag === 'label' && children[0]?.props?.type === 'checkbox') {
      const title = children.slice(1).join('').trim();
      fields.set(title, children[0].props.onChange);
    }
    return createElement(tag, props, ...children);
  }
  const imports = {
    recharts: Recharts,
    react: {
      useRef,
      useEffect(effect, dependencies) {
        const slot = index++;
        const previous = state[slot];
        if (!previous || dependencies.some((value, i) => !Object.is(value, previous[i]))) {
          state[slot] = dependencies;
          effect();
        }
      },
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], value => {
          state[slot] = typeof value === 'function' ? value(state[slot]) : value;
        }];
      },
    },
    'react-router-dom': {
      Link: 'a', useOutletContext: () => flags,
      useLocation: () => location,
    },
    '../services/api': {
      fetchAllMatches: async () => { loads.push('history'); return []; },
      fetchPlayerTeams: async () => { loads.push('roster'); return roster; },
      requestPerformanceSummary: async (action, selection) => {
        requests.push({ action, selection: JSON.parse(selection) });
        return { summary: 'Overall paragraph.', outdated: false };
      },
    },
    '../services/performance': {
      ...performance, getHistoryRecords: () => ({ teams, players }),
    },
  };
  const history = {
    state: pageState || { key: 'test' },
    replaceState(state, title, address) {
      assert.equal(address, undefined);
      this.state = state;
    },
  };
  const context = vm.createContext({ element, Fragment, AbortController, window: { history } });
  const chartModule = new vm.SourceTextModule(chartCode, { context });
  const screen = new vm.SourceTextModule(screenCode, { context });
  await screen.link(name => {
    if (name === '../components/PerformanceChart') return chartModule;
    return new vm.SyntheticModule(Object.keys(imports[name]), function () {
      for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
    }, { context });
  });
  await screen.evaluate();

  function render() {
    index = 0;
    buttons.clear();
    fields.clear();
    Object.assign(plot, { chart: null, rows: [], series: [], labels: [], widths: {}, guides: [], x: null, y: null, tooltip: null });
    const html = renderToStaticMarkup(createElement(screen.namespace.default));
    state.length = index; // Discard state when a chart unmounts.
    return html.replace(/<style>[\s\S]*?<\/style>/g, '');
  }
  function chart() {
    const html = render();
    return html.match(/<section class="performance-chart"[\s\S]*?<\/section>/)?.[0] || '';
  }
  function click(title) {
    assert.ok(buttons.has(title), 'Button not found: ' + title);
    buttons.get(title)();
    return render();
  }
  function change(label, value) {
    assert.ok(fields.has(label), 'Field not found: ' + label);
    const target = typeof value === 'boolean' ? { checked: value } : { value };
    fields.get(label)({ target });
    return render();
  }
  function tooltip(index) {
    const row = plot.rows[index];
    const payload = plot.series.map(([, dataKey]) => ({ dataKey, value: row[dataKey], payload: row }));
    return renderToStaticMarkup(cloneElement(plot.tooltip, { active: true, label: row.label, payload }));
  }
  render();
  await new Promise(resolve => setImmediate(resolve));
  render();
  return { chart, flags, render, click, change, loads, requests, plot, tooltip, history };
}

test('all four summary buttons send only the selection, independently of graph limits', async () => {
  const matches = Array.from({ length: 18 }, (_, matchId) => ({
    matchId, title: 'Match ' + matchId, goals: 1, fouls: 1,
  }));
  const rows = ['First', 'Second'].map((name, index) => ({
    key: index + 1, name, goals: 18, fouls: 18, matches,
  }));
  for (const type of ['team', 'player']) {
    for (const view of ['breakdown', 'comparison']) {
      const { flags, render, click, requests, plot } = await setup({ teams: rows, players: rows });
      const comparison = view === 'comparison';
      function openView(click) {
        if (type === 'player') click('Player Performance');
        if (!comparison) return click('First');
        click('Second');
        return click('Comparison');
      }
      assert.doesNotMatch(openView(click), /Generate Overall Summary/);
      flags.performance_summary = true;
      flags.save_performance_summary = false;
      assert.match(render(), /Generate Overall Summary/);
      assert.equal(plot.chart, comparison ? Recharts.BarChart : Recharts.LineChart);
      assert.equal(plot.rows.length, comparison ? 2 : 5);
      if (comparison) assert.deepEqual(plot.rows.map(row => row.name), ['Second', 'First']);
      if (!comparison) click('Show all (18)');
      const displayed = plot.rows;
      click(comparison ? 'Line graph' : 'Bar graph');
      assert.equal(plot.chart, comparison ? Recharts.LineChart : Recharts.BarChart);
      assert.deepEqual(plot.rows, displayed);
      assert.equal(requests.length, 0);
      click('Generate Overall Summary');
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(requests, [{ action: 'generate', selection: {
        performance_type: type, view_type: view, keys: comparison ? ['1', '2'] : ['1'],
      } }]);
      assert.match(render(), /Overall paragraph\.[\s\S]*Regenerate Summary/);
      // Reopening the page with chart switches off still offers a summary.
      const reopened = await setup({ teams: rows, players: rows });
      reopened.flags.performance_summary = true;
      reopened.flags.player_performance_chart = reopened.flags.team_performance_chart = false;
      assert.doesNotMatch(reopened.render(), /Generate Overall Summary/);
      assert.match(openView(reopened.click), /Generate Overall Summary/);
    }
  }
});

test('a player summary sends the player identity separately from the team filter', async () => {
  const club = { key: 4, team: 'Chelsea', name: 'Sam', goals: 1, fouls: 0, matches: [{ matchId: 2, goals: 1, fouls: 0 }] };
  const player = { ...club, key: 22, byTeam: [club, { key: 5, team: 'Other', matches: [] }] };
  const { change, click, requests } = await setup({
    players: [player], flags: { performance_summary: true, player_team_filter: true },
  });
  click('Player Performance');
  click('Sam');
  assert.doesNotMatch(change('Filter by team', '5'), /Generate Overall Summary/);
  change('Filter by team', '4');
  click('Generate Overall Summary');
  assert.deepEqual(requests[0].selection, {
    performance_type: 'player', view_type: 'breakdown', keys: ['22'], team_key: '4',
  });
});

test('team overview ranks records without reordering the table and respects initial flags', async () => {
  const rows = [
    { key: 1, name: 'Spain', goals: 3, fouls: 0, matches: [] },
    { key: 2, name: 'France', goals: 2, fouls: 5, matches: [] },
  ];
  const { chart, flags, render, plot } = await setup({ teams: rows });
  const html = chart();
  assert.match(html, /data-graph="bar"/);
  assert.deepEqual(plot.rows.map(row => [row.name, row.label, row.goals, row.fouls]), [
    ['France', 'FRA', 2, 5], ['Spain', 'SPA', 3, 0],
  ]);
  assert.deepEqual(Array.from(plot.y.domain), [0, 5]);
  assert.deepEqual(Array.from(plot.y.ticks), [0, 1, 2, 3, 4, 5]);
  assert.equal(rows[0].name, 'Spain');
  flags.team_performance_chart = false;
  assert.equal(chart(), '');
  assert.match(render(), /<table/);
  flags.show_teams_initially = false;
  assert.doesNotMatch(render(), /<table/);
});

test('a team card opens its breakdown once and changing selections reuses history', async () => {
  const teams = [
    { key: 7, name: 'Spain', goals: 3, fouls: 0, matches: [] },
    { key: 42, name: 'France', goals: 2, fouls: 5, matches: [] },
  ];
  const players = [{ key: 42, name: 'Alex', goals: 2, fouls: 0, matches: [] }];
  const { click, change, render, loads, plot } = await setup({ teams, players, teamId: 42 });
  assert.match(render(), /<h2>France/);
  assert.match(change('Search by team name', 'SPA'), /<h2>Spain/);
  click('Comparison');
  click('Remove Spain');
  assert.match(click('Match breakdown'), /<h2>Spain/);
  click('Comparison');
  click('Player Performance');
  assert.deepEqual(plot.rows.map(row => row.name), ['Alex']);
  assert.match(click('Alex'), /<h2>Alex/);
  assert.match(click('Team Performance'), /aria-label="Team records"/);
  assert.deepEqual(loads, ['history']);
});

test('Back and refresh reopen picks in order with fresh results, without storing the match data', async () => {
  const teams = [
    { key: 0, name: 'France', goals: 1, fouls: 0, matches: [] },
    { key: 1, name: 'Brazil', goals: 5, fouls: 2, matches: [] },
    { key: 2, name: 'Spain', goals: 2, fouls: 1, matches: [] },
  ];
  const first = await setup({ teams });
  first.click('France');
  first.click('Comparison');
  first.click('Remove Brazil');
  const pageState = first.history.state;
  assert.equal(pageState.key, 'test');
  assert.doesNotMatch(JSON.stringify(pageState), /matches|goals|fouls/);
  const fresh = teams.map(team => ({ ...team, goals: team.goals + 1 }));
  const next = await setup({ teams: fresh, pageState });
  assert.deepEqual(next.plot.rows.map(row => [row.name, row.goals]), [['France', 2], ['Spain', 3]]);
  assert.match(next.click('Match breakdown'), /<h2>France/);
  const deleted = await setup({ teams: [teams[1]], pageState });
  assert.match(deleted.render(), /Select teams above/);
});

test('team browsing works without search or comparison and disabled sheets skip history', async () => {
  const teams = [{ key: 42, name: 'Spain', goals: 3, fouls: 0, matches: [] }];
  const { render, click } = await setup({ teams, flags: {
    player_performance: false, performance_search: false,
    performance_comparison: false, show_teams_initially: false,
  } });
  assert.doesNotMatch(render(), /Player Performance|type="search"|>Comparison<|<table/);
  assert.match(click('Show all teams'), /aria-label="Team records"/);
  assert.match(click('Spain'), /<h2>Spain/);
  assert.match(click('‹ All teams'), /aria-label="Team records"/);

  const disabled = await setup({ teams, teamId: 42, flags: {
    player_performance: false, team_performance: false,
  } });
  assert.match(disabled.render(), /Both performance sheets are turned off/);
  assert.deepEqual(disabled.loads, []);
});

test('player chart supports zero counts, empty searches and resetting Show all', async () => {
  const players = Array.from({ length: 8 }, (_, key) => ({
    key, name: 'Player ' + key, team: 'France', goals: 0, fouls: 0, matches: [],
  }));
  const { chart, click, change, plot, tooltip } = await setup({ players });
  click('Player Performance');
  assert.match(change('Search by player name', 'missing'), /No matching player/);
  assert.equal(chart(), '');
  change('Search by player name', '');
  const html = chart();
  assert.doesNotMatch(html, /NaN|Infinity/);
  assert.match(tooltip(0), /Player 0[\s\S]*France[\s\S]*0 goals[\s\S]*0 fouls/);
  assert.equal(plot.rows.length, 5);
  assert.deepEqual(Array.from(plot.y.domain), [0, 1]);
  assert.ok(html.includes('Show all (8)'));
  click('Show all (8)');
  assert.equal(plot.rows.length, 8);
  assert.ok(plot.rows.every(row => row.goals === 0 && row.fouls === 0));
  assert.match(chart(), /Show fewer/);
  click('Show fewer');
  assert.match(chart(), /Show all \(8\)/);
  click('Show all (8)');
  click('Team Performance');
  click('Player Performance');
  assert.match(chart(), /Show all \(8\)/);
});

test('a selected record shows single and multi-clip matches in saved order', async () => {
  const matches = [
    { batchId: 'clips', title: 'First match', goals: 0, fouls: 1 },
    { matchId: 25, title: 'Second match', goals: 2, fouls: 1 },
  ];
  const { chart, flags, click, render, plot, tooltip } = await setup({ players: [{ key: 9, name: 'Alex', goals: 2, fouls: 2, matches }] });
  flags.show_player_chart_initially = false;
  click('Player Performance');
  assert.equal(chart(), '');
  click('Alex');
  const html = chart();
  assert.match(html, /data-graph="line"/);
  assert.deepEqual(plot.rows.map(row => [row.title, row.label, row.goals, row.fouls]), [
    ['First match', 'M1', 0, 1], ['Second match', 'M2', 2, 1],
  ]);
  assert.match(tooltip(1), /Second match[\s\S]*2 goals[\s\S]*1 foul/);
  assert.doesNotMatch(render(), /<table/);
  assert.match(click('Show match table'), /<table[\s\S]*First match[\s\S]*Second match/);
  assert.doesNotMatch(click('Hide match table'), /<table/);
  flags.performance_match_table = false;
  assert.doesNotMatch(render(), /Show match table|<table/);
  assert.match(render(), /Match breakdown/);
  flags.player_performance_chart = false;
  assert.equal(chart(), '');
});

test('changing the selected record starts a new chart and keeps each list in saved order', async () => {
  const matches = Array.from({ length: 7 }, (_, matchId) => ({
    matchId, title: 'Match ' + matchId, opponent: 'Brazil', goals: matchId, fouls: 1,
  }));
  const { chart, click, flags, plot } = await setup({ teams: [
    { key: 1, name: 'Spain', goals: 21, fouls: 7, matches },
    { key: 2, name: 'France', goals: 21, fouls: 7, matches },
  ] });
  assert.match(chart(), /Team comparison/);
  flags.show_team_chart_initially = false;
  assert.equal(chart(), '');
  click('Spain');
  assert.match(chart(), /Match breakdown/);
  assert.deepEqual(Array.from(plot.y.ticks), [0, 2, 4, 6]);
  // Repeated opponents must keep separate positions on both graphs.
  assert.deepEqual(plot.rows.map(row => row[plot.x.dataKey]), [0, 1, 2, 3, 4]);
  assert.deepEqual(plot.rows.map(row => plot.x.tickFormatter(row.position)), Array(5).fill('BRA'));
  click('Show all (7)');
  assert.deepEqual(plot.rows.map(row => row.matchId), [0, 1, 2, 3, 4, 5, 6]);
  click('Select a team');
  click('France');
  assert.deepEqual(plot.rows.map(row => row.matchId), [0, 1, 2, 3, 4]);
});

test('one result has dashed guides and overlapping values keep both colours', async () => {
  const matches = [
    { matchId: 25, opponent: 'France', goals: 1, fouls: 1 },
    { matchId: 26, opponent: 'France', goals: 1, fouls: 1 },
  ];
  const { click, plot } = await setup({ teams: [
    { key: 1, name: 'Argentina', goals: 2, fouls: 2, matches },
    { key: 2, name: 'Portugal', goals: 1, fouls: 0, matches: [{ matchId: 27, goals: 1, fouls: 0 }] },
  ] });
  click('Argentina');
  assert.deepEqual(plot.guides, []);
  assert.ok(plot.widths.goals > plot.widths.fouls);
  click('Select a team');
  click('Portugal');
  assert.equal(plot.rows.length, 1);
  assert.deepEqual(plot.guides, [1, 0]);
  click('Bar graph');
  assert.deepEqual(plot.guides, []);
});

test('line and bar controls switch format without changing goals or fouls', async () => {
  const matches = [{ matchId: 1, title: 'Spain vs Brazil', opponent: 'Brazil', goals: 3, fouls: 1 }];
  const { chart, flags, click, render, plot, tooltip } = await setup({
    teams: [{ key: 1, name: 'Spain', goals: 3, fouls: 1, matches }],
  });
  click('Spain');
  const line = chart();
  assert.match(line, /data-graph="line"/);
  assert.match(line.replace(/<svg.*?<\/svg>/g, ''), /aria-pressed="true">Line graph/);
  assert.equal(plot.chart, Recharts.LineChart);
  assert.equal(plot.x.tickFormatter(plot.rows[0].position), 'BRA');
  assert.deepEqual(plot.series, [[Recharts.Line, 'goals'], [Recharts.Line, 'fouls']]);
  assert.match(tooltip(0), /Spain vs Brazil[\s\S]*3 goals[\s\S]*1 foul/);
  const lineRows = plot.rows;
  const bars = click('Bar graph');
  assert.match(bars, /data-graph="bar"/);
  assert.equal(plot.chart, Recharts.BarChart);
  assert.deepEqual(plot.series, [[Recharts.Bar, 'goals'], [Recharts.Bar, 'fouls']]);
  assert.deepEqual(plot.labels, ['goals', 'fouls']);
  assert.deepEqual(plot.rows, lineRows);
  assert.match(click('Line graph'), /data-graph="line"/);
  flags.performance_line_graph = false;
  assert.match(render(), /data-graph="bar"/);
  flags.performance_bar_graph = false;
  assert.doesNotMatch(render(), /data-graph=/);
  assert.equal(plot.chart, null);
  flags.performance_line_graph = true;
  assert.match(render(), /data-graph="line"/);
});

test('team comparison uses only the picked records and a chip removes a selection', async () => {
  const teams = [
    { key: 1, name: 'Spain', goals: 3, fouls: 1, matches: [] },
    { key: 2, name: 'France', goals: 2, fouls: 4, matches: [] },
    { key: 3, name: 'Brazil', goals: 10, fouls: 0, matches: [] },
  ];
  const { render, chart, click, change, flags, plot } = await setup({ teams });
  click('Comparison');
  assert.deepEqual(plot.rows.map(row => row.name), ['Brazil', 'France', 'Spain']);
  click('Remove Brazil');
  click('Remove France');
  click('Select teams to compare');
  change('Search by team name', 'fra');
  change('France', true);
  const html = chart();
  assert.match(html, /data-graph="bar"/);
  assert.match(html, /Team comparison/);
  assert.deepEqual(plot.rows.map(row => row.name), ['Spain', 'France']);
  assert.match(render(), /aria-label="Remove Spain"/);
  assert.match(render(), /aria-label="Remove France"/);
  assert.match(click('Line graph'), /data-graph="line"/);
  const after = click('Remove Spain');
  assert.deepEqual(plot.rows.map(row => row.name), ['France']);
  assert.doesNotMatch(after, /aria-label="Remove Spain"/);
  assert.match(after, /aria-label="Remove France"/);
  flags.team_performance_chart = false;
  assert.equal(chart(), '');
  assert.match(render(), /<table[^>]*aria-label="Team comparison"/);
  flags.performance_comparison = false;
  assert.doesNotMatch(render(), /aria-label="Remove Spain"|>Comparison<|aria-label="Team comparison"/);
});

test('player comparison stays available independently of team, initial chart and match table flags', async () => {
  const players = [
    { key: 'alex diaz', name: 'Alex Díaz', team: 'France', goals: 4, fouls: 0, matches: [] },
    { key: 'sam', name: 'Sam', team: 'Spain', goals: 0, fouls: 2, matches: [] },
  ];
  const { render, chart, click, flags, plot } = await setup({ players, flags: {
    team_performance: false, show_players_initially: false,
    show_player_chart_initially: false, performance_match_table: false,
  } });
  assert.equal(chart(), '');
  click('Comparison');
  const html = chart();
  assert.match(html, /Player comparison/);
  assert.match(render(), /aria-label="Remove Alex Díaz"[^>]*>Díaz /);
  assert.deepEqual(plot.rows.map(row => [row.label, row.goals, row.fouls]), [
    ['Díaz', 4, 0], ['Sam', 0, 2],
  ]);
  const table = render().match(/<table[^>]*aria-label="Player comparison"[\s\S]*?<\/table>/)?.[0];
  assert.match(table, /Alex Díaz/);
  assert.match(table, /Sam/);
  flags.player_performance_chart = false;
  assert.doesNotMatch(render(), /data-graph=/);
  assert.match(render(), /aria-label="Player comparison"/);
});

test('the player team filter also narrows the graph to matches for that team', async () => {
  const france = { matchId: 1, title: 'France vs Spain', goals: 2, fouls: 0 };
  const club = { matchId: 2, title: 'Paris vs Lyon', goals: 1, fouls: 1 };
  const player = {
    key: 7, name: 'Alex', team: 'All teams', goals: 3, fouls: 1, matches: [france, club],
    byTeam: [
      { key: 10, name: 'Alex', team: 'France', goals: 2, fouls: 0, matches: [france] },
      { key: 20, name: 'Alex', team: 'Paris', goals: 1, fouls: 1, matches: [club] },
    ],
  };
  const { flags, click, change, render, plot } = await setup({
    players: [player], flags: { player_team_filter: true },
  });
  click('Player Performance');
  click('Alex');
  assert.deepEqual(plot.rows.map(row => row.title), ['France vs Spain', 'Paris vs Lyon']);
  change('Filter by team', '20');
  assert.deepEqual(plot.rows.map(row => row.title), ['Paris vs Lyon']);
  flags.player_team_filter = false;
  assert.doesNotMatch(render(), /Filter by team/);
  assert.deepEqual(plot.rows.map(row => row.title), ['France vs Spain', 'Paris vs Lyon']);
});

test('linking duplicate names keeps the chosen team through comparison and resets on unlink', async () => {
  const players = ['France', 'Paris'].map((team, key) => {
    const matches = [{ matchId: key + 1, title: team + ' match', goals: 1, fouls: 0 }];
    const player = { name: 'Sam Smith', team, goals: 1, fouls: 0, matches };
    return { ...player, key, byTeam: [{ ...player, key: key + 10 }] };
  });
  const { click, change, loads, plot, requests } = await setup({
    players, flags: { player_team_filter: true, performance_summary: true },
  });
  click('Player Performance');
  assert.doesNotMatch(change('Search by player name', 'Sam Smith'), /class="record-heading"/);
  click('Sam Smith · Paris');
  assert.deepEqual(plot.rows.map(row => row.matchId), [2]);
  const link = 'Include France records with the same name for this player';
  change(link, true);
  assert.equal(plot.rows.length, 2);
  change('Filter by team', '10');
  assert.deepEqual(plot.rows.map(row => row.matchId), [1]);
  click('Comparison');
  click('Match breakdown');
  assert.deepEqual(plot.rows.map(row => row.matchId), [1]);
  click('Generate Overall Summary');
  assert.deepEqual(requests[0].selection, {
    performance_type: 'player', view_type: 'breakdown', keys: ['sam smith'],
    same_player: true, team_key: '10',
  });
  change(link, false);
  assert.deepEqual(plot.rows.map(row => row.matchId), [2]);
  assert.deepEqual(loads, ['history']);
});

test('full name matching adds unplayed roster teams without another history load', async () => {
  const match = { matchId: 1, title: 'France match', goals: 1, fouls: 0 };
  const player = { name: 'Alex Díaz', team: 'France', goals: 1, fouls: 0, matches: [match] };
  const { click, change, loads, plot } = await setup({
    players: [{ ...player, key: 'alex diaz', byTeam: [{ ...player, key: 10 }] }],
    roster: [{ name: 'Alex Díaz', teamId: 20, team: 'Paris' }],
    flags: { player_team_filter: true, player_full_name_match: true },
  });
  click('Player Performance');
  assert.match(change('Search by player name', 'DIAZ'), /<option value="20">Paris/);
  assert.match(change('Filter by team', '20'), /No record found/);
  assert.equal(plot.chart, null);
  change('Filter by team', '');
  assert.deepEqual(plot.rows.map(row => row.title), ['France match']);
  assert.deepEqual(loads, ['history', 'roster']);
});

test('comparison starts with the chosen record, handles duplicate surnames and works without search', async () => {
  const players = ['Mary Smith', 'Ann Jones', 'Sam Smith', 'Alex Brown'].map((name, key) => ({
    key, name, team: 'France', goals: key, fouls: 0, matches: [],
  }));
  const { flags, render, click, change, plot } = await setup({ players });
  click('Player Performance');
  click('Mary Smith');
  const comparison = click('Comparison');
  assert.match(comparison, /Remove Mary Smith[\s\S]+Remove Alex Brown[\s\S]+Remove Sam Smith/);
  assert.doesNotMatch(comparison, /Remove Ann Jones/);
  assert.match(comparison, /Mary Smith · France/);
  flags.performance_search = false;
  assert.match(render(), /type="checkbox"/);
  assert.doesNotMatch(render(), /type="search"/);
  change('Ann Jones · France', true);
  assert.deepEqual(plot.rows.map(row => row.name), ['Mary Smith', 'Alex Brown', 'Sam Smith', 'Ann Jones']);
  change('Ann Jones · France', false);
  click('Remove Mary Smith');
  click('Remove Alex Brown');
  assert.doesNotMatch(click('Remove Sam Smith'), /data-graph=|<table/);
  assert.match(click('Match breakdown'), /<h2>Mary Smith/);
});
