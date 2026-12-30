import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';
import * as performance from '../src/services/performance.js';
import * as theme from '../src/theme.js';
import * as eventVisibility from '../src/services/eventVisibility.js';

const matches = [
  { matchId: 25, teams: [{ teamName: 'Brentford' }, { teamName: 'Sunderland' }],
    play: [{ score: 0 }, { score: 1 }], eventCount: 3, events: [
      { eventId: 11, eventType: 'goal', playerName: 'Talbi', jerseyNumber: 7, clipFileLocation: '/goal.mp4' },
      { eventId: 12, eventType: 'foul', playerName: 'Collins', clipFileLocation: '/foul.mp4' },
      { eventId: 13, eventType: 'pass', clipFileLocation: '/pass.mp4' },
    ] },
  { batchId: 'abc', teams: [{ teamName: 'Argentina' }, { teamName: 'France' }], eventCount: 0, events: [] },
];

// Run the real components without a browser or database, like performanceChart.test.mjs.
async function setup(props = {}, flags = {}, component = './MatchList', exportName = 'default') {
  let mounted = false;
  const state = [];
  let index;
  let buttons;
  const requests = [];
  const routes = [];
  const favoriteChanges = [];
  function element(tag, props, ...children) {
    if (tag === 'button') buttons.push({ text: props['aria-label'] || children.join(''), click: props.onClick });
    return createElement(tag, props, ...children);
  }
  const imports = {
    react: {
      useEffect: effect => { if (!mounted) effect(); },
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = initial;
        return [state[slot], value => { state[slot] = typeof value === 'function' ? value(state[slot]) : value; }];
      },
    },
    'react-router-dom': {
      Link: ({ to, state, children }) => createElement('a', { href: to, 'data-team-id': state?.teamId }, children),
      useNavigate: () => (path, options) => routes.push({ path, ...options?.state }),
      useOutletContext: () => flags,
    },
    '../services/api': {
      fetchAllMatches: async () => { requests.push('history'); return matches; },
      resolveVideoUrl: path => path,
      deleteMatch: assert.fail,
    },
    '../services/favorites': {
      default: () => ({
        enabled: flags.favorite_matches,
        isFavorite: match => !!match.batchId,
        setFavorite: (match, add) => favoriteChanges.push([match.batchId || match.matchId, add]),
      }),
    },
    '../theme': theme,
    '../services/performance': performance,
    '../services/eventVisibility': eventVisibility,
  };

  const context = vm.createContext({ element, Fragment, window: { scrollTo() {} } });
  const modules = new Map();
  async function load(name) {
    if (imports[name]) {
      return new vm.SyntheticModule(Object.keys(imports[name]), function () {
        for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
      }, { context });
    }
    const file = name.split('/').pop().replace(/\.jsx$/, '') + '.jsx';
    if (!modules.has(file)) {
      const source = await readFile(new URL('../src/components/' + file, import.meta.url), 'utf8');
      const { code } = await transformWithOxc(source, file, { jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'Fragment' } });
      modules.set(file, new vm.SourceTextModule(code, { context, identifier: file }));
    }
    return modules.get(file);
  }
  const list = await load(component);
  await list.link(load);
  await list.evaluate();
  function render() {
    index = 0;
    buttons = [];
    return renderToStaticMarkup(createElement(list.namespace[exportName], props));
  }
  render();
  mounted = true;
  await new Promise(resolve => setImmediate(resolve));
  const click = (text, n = 0) => buttons.filter(button => button.text.startsWith(text))[n].click({ stopPropagation() {} });
  return { render, click, requests, routes, favoriteChanges };
}

test('Home uses the requested limit and keeps its event preview', async () => {
  const home = await setup({ home: true, limit: 1 }, { show_history_events: true });
  const html = home.render();
  assert.match(html, /Brentford/);
  assert.match(html, /#7 Talbi/);
  assert.doesNotMatch(html, /Argentina|Show events/);
  assert.equal(home.requests.length, 1);
});

test('Home can reuse Show events only when the flag is enabled', async () => {
  const props = { home: true, showEvents: true, limit: 1 };
  const enabled = await setup(props, { show_history_events: true });
  assert.match(enabled.render(), /Show events/);
  const disabled = await setup(props, { show_history_events: false });
  assert.doesNotMatch(disabled.render(), /Show events/);
});

test('MatchTotals counts goals and fouls in the supplied matches without fetching data', async () => {
  const extra = { events: [{ eventType: 'goal' }] };
  const totals = await setup({ matches: [...matches, extra] }, {}, './MatchTotals');
  const html = totals.render();
  assert.match(html, /Total Goals: 2/);
  assert.match(html, /Total Fouls: 1/);
  assert.equal(totals.requests.length, 0);
});

test('History shows every match and preserves both highlight IDs and summary links', async () => {
  const list = await setup({ page: true }, { show_history_events: false, delete_match: true });
  const html = list.render();
  assert.match(html, /Match History/);
  assert.match(html.replace(/<[^>]*>/g, ''), /2Matches3Events/);
  assert.match(html, /href="\/summary"/);
  assert.match(html, /href="\/summary\/batch\/abc"/);
  assert.match(html, /Delete Brentford/);
  assert.doesNotMatch(html, /Show events/);
  list.click('Show Highlights');
  list.click('Show Highlights', 1);
  assert.deepEqual(list.routes, [
    { path: '/highlights', matchId: 25, batchId: undefined },
    { path: '/highlights', matchId: undefined, batchId: 'abc' },
  ]);
});

test('Favorites only shows saved matches, allows removal and never offers database deletion', async () => {
  const list = await setup({ page: true, favoritesOnly: true }, { favorite_matches: true, delete_match: true });
  const html = list.render();
  assert.match(html, /Remove Argentina/);
  assert.match(html.replace(/<[^>]*>/g, ''), /1Match0Events/);
  assert.doesNotMatch(html, /Brentford|Delete Argentina/);
  list.click('Remove Argentina');
  assert.deepEqual(list.favoriteChanges, [['abc', false]]);
  assert.deepEqual(list.routes, []);
});

test('Favorites stays unavailable when the feature is disabled', async () => {
  const list = await setup({ page: true, favoritesOnly: true }, { favorite_matches: false });
  assert.match(list.render(), /Favorites unavailable/);
});

test('Each match can show and filter its own events without fetching the list again', async () => {
  const list = await setup({}, { show_history_events: true });
  assert.doesNotMatch(list.render(), /<video|Delete Brentford/);
  list.click('Show events');
  const all = list.render();
  assert.match(all, /goal\.mp4/);
  assert.match(all, /foul\.mp4/);
  assert.doesNotMatch(all, /pass\.mp4/);
  list.click('Goals');
  assert.doesNotMatch(list.render(), /foul\.mp4/);
  list.click('Show events');
  const both = list.render();
  assert.match(both, /No events recorded/);
  assert.match(both, /goal\.mp4/);
  assert.doesNotMatch(both, /foul\.mp4/);
  list.click('Fouls');
  const fouls = list.render();
  assert.match(fouls, /foul\.mp4/);
  assert.doesNotMatch(fouls, /goal\.mp4/);
  list.click('Hide events');
  assert.doesNotMatch(list.render(), /<video/);
  assert.equal(list.requests.length, 1);
});

test('Home can add a single match and unstar a combined one without opening a summary', async () => {
  const list = await setup({ home: true }, { favorite_matches: true });
  list.render();
  list.click('Favorite Brentford');
  list.click('Favorited Argentina');
  assert.deepEqual(list.favoriteChanges, [[25, true], ['abc', false]]);
  assert.deepEqual(list.routes, []);
});

test('Optional performance links open each team by ID and respect the team flag', async () => {
  const match = { batchId: 'abc', teams: [
    { teamName: 'France', teamId: 42 }, { teamName: 'Argentina', teamId: 15 },
  ] };
  const show = await setup({ match }, { team_performance: true }, './MatchCard', 'PerformanceButton');
  const html = show.render();
  assert.ok(html.includes('href="/performance" data-team-id="42">France performance'));
  assert.ok(html.includes('href="/performance" data-team-id="15">Argentina performance'));
  assert.equal(show.requests.length, 0);
  const hide = await setup({ match }, { team_performance: false, player_performance: true }, './MatchCard', 'PerformanceButton');
  assert.equal(hide.render(), '');
  const history = await setup({ page: true }, { team_performance: true });
  assert.ok(history.render().includes('href="/performance">Performance'));
  assert.doesNotMatch(history.render(), /France performance|Argentina performance/);
});

test('A name-only team uses the same key as the performance screen', async () => {
  const match = { matchId: 25, teams: [{ teamName: 'São Paulo' }] };
  const team = await setup({ match }, { team_performance: true }, './MatchCard', 'PerformanceButton');
  assert.ok(team.render().includes('href="/performance" data-team-id="sao paulo"'));
});
