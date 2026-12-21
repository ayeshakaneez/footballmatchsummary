import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

const file = new URL('../src/components/MatchCard.jsx', import.meta.url);
const { code } = await transformWithOxc(await readFile(file, 'utf8'), 'MatchCard.jsx', {
  jsx: { runtime: 'classic', pragma: 'element' },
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
    'react-router-dom': { Link: 'a', useNavigate: () => assert.fail },
    '../services/eventVisibility': { goalOrFoulDetails: assert.fail },
    '../services/api': {
      resolveVideoUrl: assert.fail,
      deleteMatch(card) { calls.push(['delete', card]); return request.promise; },
    },
  };
  let onClick;
  function element(tag, props, ...children) {
    if (tag === 'button') onClick = props.onClick;
    return createElement(tag, props, ...children);
  }
  const context = vm.createContext({ window, element });
  const button = new vm.SourceTextModule(code, { context });
  await button.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await button.evaluate();
  const onDeleted = card => calls.push(['removed', card]);
  renderToStaticMarkup(createElement(button.namespace.DeleteMatchButton, { match, onDeleted }));
  const click = () => onClick({ stopPropagation() { calls.push('stop'); } });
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
