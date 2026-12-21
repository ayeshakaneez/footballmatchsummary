import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// Load the same JSX the browser uses, without opening a network port.
const vite = await createServer({
  configFile: false,
  define: { 'window.location.hostname': '"localhost"' },
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
});
after(() => vite.close());
const { PerformanceChart } = await vite.ssrLoadModule('/src/screens/PerformanceScreen.jsx');

function chart(type, rows) {
  return renderToStaticMarkup(createElement(PerformanceChart, { rows, type }));
}

test('team bars share a scale and sorting leaves the original rows alone', () => {
  const rows = [
    { key: 1, name: 'Spain', goals: 3, fouls: 0 },
    { key: 2, name: 'France', goals: 2, fouls: 5 },
  ];
  const html = chart('team', rows);
  assert.ok(html.indexOf('France') < html.indexOf('Spain'));
  assert.ok(html.includes('class="goal-bar" style="width:60%"'));
  assert.ok(html.includes('class="foul-bar" style="width:100%"'));
  assert.equal(rows[0].name, 'Spain');
});

test('player chart supports zero goals and fouls, empty searches and long lists', () => {
  assert.equal(chart('player', []), '');
  const rows = Array.from({ length: 8 }, (_, key) => ({
    key, name: 'Player ' + key, team: 'France', goals: 0, fouls: 0,
  }));
  const html = chart('player', rows);
  assert.equal(html.match(/width:0%/g).length, 10);
  assert.ok(html.includes('Show all (8)'));
  assert.ok(html.includes('France'));
});

test('a selected record shows single and multi-clip matches in saved order', () => {
  const html = chart('match', [
    { batchId: 'clips', title: 'First match', goals: 0, fouls: 1 },
    { matchId: 25, title: 'Second match', goals: 2, fouls: 1 },
  ]);
  assert.ok(html.indexOf('First match') < html.indexOf('Second match'));
  assert.ok(html.includes('aria-label="Goals 2"'));
  assert.ok(html.includes('aria-label="Fouls 1"'));
});
