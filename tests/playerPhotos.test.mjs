import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

const file = new URL('../src/screens/PlayerPhotos.jsx', import.meta.url);
const { code } = await transformWithOxc(await readFile(file, 'utf8'), 'PlayerPhotos.jsx', {
  jsx: { runtime: 'classic', pragma: 'element' },
});

async function setup(enabled) {
  const player = { id: 42, name: 'Alex Smith', team: 'France', number: 7 };
  const calls = [];
  const controls = {};
  const state = [];
  let index = 0;
  let mounted = false;

  // Keep state between server renders and capture the real form handlers.
  function element(tag, props, ...children) {
    if (tag === 'select' || tag === 'form') controls[tag] = props;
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
    'react-router-dom': { Link: 'a', useOutletContext: () => ({ player_reference_images: enabled }) },
    '../services/api': {
      async fetchRoster() { calls.push('roster'); return [player]; },
      async fetchPlayerPhotos(id) {
        calls.push(id);
        return { ...player, jersey_no: player.number, images: ['photo-1'], max_images: 10 };
      },
      uploadPlayerPhotos: assert.fail, deletePlayerPhoto: assert.fail,
    },
  };
  const context = vm.createContext({ AbortController, element });
  const screen = new vm.SourceTextModule(code, { context });
  await screen.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await screen.evaluate();
  function render() {
    index = 0;
    const html = renderToStaticMarkup(createElement(screen.namespace.default));
    mounted = true;
    return html;
  }
  render();
  // Wait for the async roster request to finish before checking the dropdown.
  await new Promise(resolve => setImmediate(resolve));
  return { render, controls, calls };
}

test('disabled player photos hide the form and skip the roster request', async () => {
  const { render, calls } = await setup(false);
  const html = render();
  assert.match(html, /Player photos are disabled/);
  assert.doesNotMatch(html, /<form|<select/);
  assert.deepEqual(calls, []);
});

test('choosing a roster player loads their gallery by database ID', async () => {
  const { render, controls, calls } = await setup(true);
  assert.match(render(), /<option value="42">France — #7 Alex Smith<\/option>/);
  controls.select.onChange({ target: { value: '42' } });
  assert.match(render(), /type="number"[^>]*value="42"/);
  controls.form.onSubmit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['roster', '42']);
  assert.match(render(), /1 of 10 images stored/);
  controls.select.onChange({ target: { value: '' } });
  assert.doesNotMatch(render(), /images stored/);
});
