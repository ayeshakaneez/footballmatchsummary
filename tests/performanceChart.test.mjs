import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import { searchName } from '../src/services/performance.js';

async function readComponent(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { code } = await transformWithOxc(source, path, {
    jsx: { runtime: 'classic', pragma: 'element' },
  });
  return code;
}

const screenCode = await readComponent('../src/screens/PerformanceScreen.jsx');
const chartCode = await readComponent('../src/components/PerformanceChart.jsx');

// Render the actual screen with saved records and the same URL parameters as the app.
async function setup({ teams = [], players = [] }) {
  const flags = {
    player_performance: true, team_performance: true, performance_search: true,
    player_performance_chart: true, team_performance_chart: true,
    show_player_chart_initially: true, show_team_chart_initially: true,
    show_players_initially: true, show_teams_initially: true,
  };
  let params;
  let click;
  let mounted = false;
  const state = [];
  let index = 0;
  let lastChartKey;
  function element(tag, props, ...children) {
    // React starts fresh when a keyed chart is replaced.
    if (tag === chartModule.namespace.default && props.key !== lastChartKey) {
      state.length = index;
      lastChartKey = props.key;
    }
    if (tag === 'button' && props['aria-expanded'] !== undefined) click = props.onClick;
    return createElement(tag, props, ...children);
  }
  const imports = {
    react: {
      useEffect: effect => { if (!mounted) effect(); },
      useState(initial) {
        const slot = index++;
        return [state[slot] ?? initial, value => { state[slot] = value; }];
      },
    },
    'react-router-dom': {
      Link: 'a', useOutletContext: () => flags, useSearchParams: () => [params, assert.fail],
    },
    '../services/api': { fetchAllMatches: async () => [], fetchPlayerTeams: assert.fail },
    '../services/performance': {
      getHistoryRecords: () => ({ teams, players }), searchName,
      sameNameRecord: assert.fail, teamsForPlayer: assert.fail,
    },
  };
  const context = vm.createContext({ element, URLSearchParams });
  const chartModule = new vm.SourceTextModule(chartCode, { context });
  const screen = new vm.SourceTextModule(screenCode, { context });
  await screen.link(name => {
    if (name === '../components/PerformanceChart') return chartModule;
    return new vm.SyntheticModule(Object.keys(imports[name]), function () {
      for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
    }, { context });
  });
  await screen.evaluate();

  function chart(query = '') {
    params = new URLSearchParams(query);
    index = 0;
    click = null;
    const html = renderToStaticMarkup(createElement(screen.namespace.default));
    state.length = index; // Discard state when a chart unmounts.
    return html.match(/<section class="performance-chart"[\s\S]*?<\/section>/)?.[0] || '';
  }
  chart();
  mounted = true;
  await new Promise(resolve => setImmediate(resolve));
  return { chart, flags, toggle: () => click() };
}

test('team bars share a scale and sorting leaves the original rows alone', async () => {
  const rows = [
    { key: 1, name: 'Spain', goals: 3, fouls: 0, matches: [] },
    { key: 2, name: 'France', goals: 2, fouls: 5, matches: [] },
  ];
  const { chart, flags } = await setup({ teams: rows });
  const html = chart();
  assert.ok(html.indexOf('France') < html.indexOf('Spain'));
  assert.ok(html.includes('class="goal-bar" style="width:60%"'));
  assert.ok(html.includes('class="foul-bar" style="width:100%"'));
  assert.equal(rows[0].name, 'Spain');
  flags.team_performance_chart = false;
  assert.equal(chart(), '');
});

test('player chart supports zero counts, empty searches and resetting Show all', async () => {
  const players = Array.from({ length: 8 }, (_, key) => ({
    key, name: 'Player ' + key, team: 'France', goals: 0, fouls: 0, matches: [],
  }));
  const { chart, toggle } = await setup({ players });
  assert.equal(chart('player=missing'), '');
  const html = chart('player');
  assert.equal(html.match(/width:0%/g).length, 10);
  assert.ok(html.includes('Show all (8)'));
  assert.ok(html.includes('France'));
  toggle();
  assert.equal(chart('player').match(/width:0%/g).length, 16);
  assert.match(chart('player'), /Show fewer/);
  chart('team');
  assert.match(chart('player'), /Show all \(8\)/);
});

test('a selected record shows single and multi-clip matches in saved order', async () => {
  const matches = [
    { batchId: 'clips', title: 'First match', goals: 0, fouls: 1 },
    { matchId: 25, title: 'Second match', goals: 2, fouls: 1 },
  ];
  const { chart, flags } = await setup({ players: [{ key: 9, name: 'Alex', matches }] });
  flags.show_player_chart_initially = false;
  assert.equal(chart('player'), '');
  const html = chart('player=Alex&id=9');
  assert.ok(html.indexOf('First match') < html.indexOf('Second match'));
  assert.ok(html.includes('aria-label="Goals 2"'));
  assert.ok(html.includes('aria-label="Fouls 1"'));
  flags.player_performance_chart = false;
  assert.equal(chart('player=Alex&id=9'), '');
});

test('changing the selected record starts a new chart and keeps each list in saved order', async () => {
  const matches = Array.from({ length: 7 }, (_, matchId) => ({
    matchId, title: 'Match ' + matchId, goals: matchId, fouls: 1,
  }));
  const { chart, toggle, flags } = await setup({ teams: [
    { key: 1, name: 'Spain', goals: 21, fouls: 7, matches },
    { key: 2, name: 'France', goals: 21, fouls: 7, matches },
  ] });
  assert.match(chart(), /Team comparison/);
  flags.show_team_chart_initially = false;
  assert.equal(chart(), '');
  assert.match(chart('team=Spain'), /Match breakdown/);
  toggle();
  assert.match(chart('team=Spain'), /Match 6/);
  assert.doesNotMatch(chart('team=France'), /Match 6/);
  assert.match(chart('team=France'), /Match 0/);
});
