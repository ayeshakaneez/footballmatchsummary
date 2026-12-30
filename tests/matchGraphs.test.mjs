import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import * as performance from '../src/services/performance.js';

const file = '../src/components/MatchGraphs.jsx';
const source = await readFile(new URL(file, import.meta.url), 'utf8');
const { code } = await transformWithOxc(source, file, {
  jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'Fragment' },
});

const teams = [{ teamId: 1, teamName: 'Argentina' }, { teamId: 2, teamName: 'France' }];
const match = { batchId: 'clips', teams, events: [
  { eventId: 1, sourceMatchId: 29, eventType: 'goal', teamName: 'Argentina', playerName: 'Messi', playerId: 10 },
  { eventId: 2, sourceMatchId: 30, eventType: 'foul', teamName: 'France', playerName: 'Dembele', playerId: 11 },
] };
const older = { matchId: 25, teams, events: [
  { eventId: 3, eventType: 'goal', teamName: 'France', playerName: 'Dembele', playerId: 11 },
  { eventId: 4, eventType: 'goal', teamName: 'France', playerName: 'Mbappe', playerId: 12 },
] };

// Run the summary controls and inspect what they send to the shared chart.
async function setup(switches) {
  const flags = { performance_line_graph: true, performance_bar_graph: true, ...switches };
  const buttons = new Map();
  const state = [];
  const plots = [];
  let index, loads = 0;
  function element(tag, props, ...children) {
    if (tag === 'button') buttons.set(children.join('').trim(), props.onClick);
    return createElement(tag, props, ...children);
  }
  const imports = {
    react: {
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], next => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }];
      },
      useEffect(effect, deps) {
        const previous = state[index];
        state[index++] = deps;
        if (!previous || deps.some((value, i) => value !== previous[i])) effect();
      },
    },
    'react-router-dom': { useOutletContext: () => flags },
    '../services/api': { fetchAllMatches: async () => { loads++; return [match, older]; } },
    '../services/performance': performance,
    './PerformanceChart': { default: ({ data }) => { plots.push(data); return null; } },
  };
  const context = vm.createContext({ element, Fragment });
  const component = new vm.SourceTextModule(code, { context });
  await component.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await component.evaluate();
  function render() {
    index = 0;
    buttons.clear();
    plots.length = 0;
    const teamNames = teams.map(team => team.teamName);
    renderToStaticMarkup(createElement(component.namespace.default, { match, team: '', teamNames }));
  }
  async function view(button) {
    if (button) buttons.get(button)();
    render();
    await new Promise(resolve => setImmediate(resolve));
    render();
    return Object.fromEntries(plots.flat().map(row => [row.name, [row.goals, row.fouls]]));
  }
  return { view, loads: () => loads };
}

test('each Match Summary graph works on its own and disabling all skips history', async () => {
  for (const [flags, names, loads] of [
    [{}, [], 0],
    [{ history_team_graph: true, performance_line_graph: false, performance_bar_graph: false }, [], 0],
    [{ match_team_graph: true }, ['Argentina', 'France'], 0],
    [{ match_player_graph: true }, ['Dembele', 'Messi'], 0],
    [{ history_team_graph: true }, ['Argentina', 'France'], 1],
    [{ history_player_graph: true }, ['Dembele', 'Messi'], 1],
  ]) {
    const page = await setup(flags);
    assert.deepEqual(Object.keys(await page.view()).sort(), names);
    assert.equal(page.loads(), loads);
  }
});

test('the open batch counts once and Track Record only includes its participants', async () => {
  const page = await setup({
    match_team_graph: true, match_player_graph: true,
    history_team_graph: true, history_player_graph: true,
  });
  const current = { Argentina: [1, 0], France: [0, 1], Messi: [1, 0], Dembele: [0, 1] };
  assert.deepEqual(await page.view(), current);
  assert.equal(page.loads(), 0);
  assert.deepEqual(await page.view('Track Record'), { ...current, France: [2, 1], Dembele: [1, 1] });
  assert.deepEqual(await page.view('Current Match'), current);
  await page.view('Track Record');
  assert.equal(page.loads(), 1);
});
