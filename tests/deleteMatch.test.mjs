import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as eventVisibility from '../src/services/eventVisibility.js';
import * as performance from '../src/services/performance.js';
import vm from 'node:vm';
import { createElement, Fragment, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

const file = new URL('../src/components/MatchCard.jsx', import.meta.url);
const { code } = await transformWithOxc(await readFile(file, 'utf8'), 'MatchCard.jsx', {
  jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'Fragment' },
});

async function setup(match, confirmed = true) {
  const calls = [];
  const request = Promise.withResolvers();
  const window = {
    confirm() { calls.push('confirm'); return confirmed; },
    alert() { calls.push('alert'); },
  };
  const imports = {
    react: { useState },
    'react-router-dom': { Link: () => null, useNavigate: () => assert.fail, useOutletContext: () => ({ delete_match: true }) },
    '../theme': { AppColors: {}, FontFamily: 'test' },
    '../services/eventVisibility': eventVisibility,
    '../services/performance': performance,
    './MatchEvents': { default: () => null, FouledPlayer: () => null },
    '../services/api': {
      deleteMatch(card) { calls.push(['delete', card]); return request.promise; },
    },
  };
  let handleDelete;
  function element(tag, props, ...children) {
    if (props?.className === 'delete-match') handleDelete = props.onClick;
    return createElement(tag, props, ...children);
  }
  const context = vm.createContext({ window, element, Fragment });
  const button = new vm.SourceTextModule(code, { context });
  await button.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await button.evaluate();
  renderToStaticMarkup(createElement(button.namespace.default, {
    match,
    favorites: { isFavorite: () => false },
    onDeleted: card => calls.push(['removed', card]),
  }));
  const click = () => handleDelete({ stopPropagation() { calls.push('stop'); } }, match);
  return { calls, click, request };
}

test('cancel stops the card click and leaves the match untouched', async () => {
  const { calls, click } = await setup({ matchId: 25 }, false);
  await click();
  assert.deepEqual(calls, ['stop', 'confirm']);
});

test('the selected single or grouped match is removed only after successful deletion', async () => {
  for (const match of [{ matchId: 25 }, { batchId: 'saved-batch' }]) {
    const { calls, click, request } = await setup(match);
    const pending = click();
    assert.deepEqual(calls, ['stop', 'confirm', ['delete', match]]);
    request.resolve();
    await pending;
    assert.deepEqual(calls, ['stop', 'confirm', ['delete', match], ['removed', match]]);
    assert.equal(calls.at(-1)[1], match);
  }
});

test('a failed deletion alerts the user and keeps the card', async () => {
  const match = { matchId: 25 };
  const { calls, click, request } = await setup(match);
  const pending = click();
  request.reject(new Error('Could not delete this match'));
  await pending;
  assert.deepEqual(calls, ['stop', 'confirm', ['delete', match], 'alert']);
});
