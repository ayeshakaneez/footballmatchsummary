import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { createElement, Fragment, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithOxc } from 'vite';

async function setup(fetch) {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  const requests = [];
  // Keep the actual upload code. Only replace the browser's network connection.
  class UploadRequest {
    upload = {};
    status = 202;
    open(method, url) {
      assert.equal(method, 'POST');
      this.path = new URL(url).pathname;
    }
    send(form) {
      this.form = form;
      requests.push(this);
    }
    progress(loaded) {
      this.upload.onprogress({ lengthComputable: true, loaded, total: 1 });
    }
    resolve(data) {
      this.responseText = JSON.stringify(data);
      this.onload();
      this.onloadend();
    }
    abort() {
      this.aborted = true;
      this.onabort();
      this.onloadend();
    }
  }
  const window = new EventTarget();
  window.location = { hostname: 'localhost' };
  const context = vm.createContext({
    window, Event, AbortController, DOMException, localStorage: storage, XMLHttpRequest: UploadRequest, fetch,
  });
  const events = await readFile(new URL('../src/services/eventVisibility.js', import.meta.url), 'utf8');
  const source = await readFile(new URL('../src/services/api.js', import.meta.url), 'utf8');
  const module = new vm.SourceTextModule(source, { context });
  await module.link(specifier => {
    assert.equal(specifier, './eventVisibility.js');
    return new vm.SourceTextModule(events, { context });
  });
  await module.evaluate();
  return {
    tracker: module.namespace,
    storage,
    requests,
    signIn: userId => storage.setItem('user', JSON.stringify({ userId })),
  };
}

// Run the actual screen's file picker, reorder buttons and Start Upload handler.
async function openUpload({ tracker, storage }) {
  const source = await readFile(new URL('../src/screens/UploadScreen.jsx', import.meta.url), 'utf8');
  const { code } = await transformWithOxc(source, 'UploadScreen.jsx', {
    jsx: { runtime: 'classic', pragma: 'element' },
  });
  const controls = {};
  const state = [];
  let index = 0;
  function element(tag, props, ...children) {
    if (tag === 'input') controls.select = props.onChange;
    if (tag === 'button') controls[props['aria-label'] || children[0]] = props.onClick;
    if (tag === 'redirect') controls.redirect = props;
  }
  const imports = {
    react: {
      useEffect() {},
      useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], value => { state[slot] = value; }];
      },
    },
    'react-router-dom': {
      Link: 'a', Navigate: 'redirect', useLocation: () => ({ pathname: '/upload' }), useNavigate: () => {},
    },
    '../theme': { AppColors: {}, FontFamily: 'Arial' },
    '../services/api': tracker,
  };
  const context = vm.createContext({ element, FormData, localStorage: storage });
  const screen = new vm.SourceTextModule(code, { context });
  await screen.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await screen.evaluate();
  function render() {
    index = 0;
    screen.namespace.default();
    return controls;
  }
  return render;
}

test('Upload screen sends one guest video and reopens the accepted job from Home', async () => {
  const app = await setup();
  const render = await openUpload(app);
  render().select({ target: { files: [new File(['first'], 'first.mp4')] } });
  render()['Start Upload']();
  const [request] = app.requests;
  assert.deepEqual([...request.form.keys()], ['video']);
  assert.equal(request.form.get('video').name, 'first.mp4');
  request.resolve({ job_id: 'job-25' });
  await new Promise(resolve => setImmediate(resolve));
  const reopen = await openUpload(app);
  assert.equal(reopen().redirect.to, '/processing');
  assert.equal(reopen().redirect.state.jobId, 'job-25');
});

test('Upload screen sends signed-in clips in the chosen order and resumes the same batch', async () => {
  const app = await setup();
  app.signIn(8);
  const render = await openUpload(app);
  const files = [new File(['A'], 'a.mp4'), new File(['B'], 'b.mp4')];
  render().select({ target: { files } });
  render()['Move b.mp4 earlier']();
  render()['Start Upload']();
  const [request] = app.requests;
  assert.equal(request.path, '/api/batches');
  assert.equal(request.form.get('user_id'), '8');
  assert.deepEqual(request.form.getAll('videos').map(file => file.name), ['b.mp4', 'a.mp4']);
  request.resolve({ batch_id: 'batch-25' });
  await new Promise(resolve => setImmediate(resolve));
  const reopen = await openUpload(app);
  assert.equal(reopen().redirect.to, '/batches/batch-25');
});

function oneVideo() {
  const form = new FormData();
  form.append('video', new File(['match'], 'match.mp4'));
  return form;
}

test('the upload sends the original form with any extra fields and keeps progress after leaving', async () => {
  const { tracker, requests } = await setup();
  const form = oneVideo();
  form.append('user_id', '5');
  form.append('fixture_id', 'example');
  form.append('stadium', 'Wembley');
  const seen = [];
  const stop = tracker.watchUpload(state => seen.push(state));
  const upload = tracker.uploadVideo(form, () => {});
  assert.equal(requests[0].path, '/api/processing/submit-file');
  assert.equal(requests[0].form, form);
  assert.equal(requests[0].form.get('stadium'), 'Wembley');
  stop();
  requests[0].progress(0.6);
  assert.equal(seen.at(-1).progress, 0);
  const watchAgain = tracker.watchUpload(state => seen.push(state));
  assert.equal(seen.at(-1).progress, 0.6);
  requests[0].resolve({ job_id: 'one' });
  await upload;
  assert.equal(seen.at(-1).id, 'one');
  assert.equal(seen.at(-1).fileName, 'match.mp4');
  watchAgain();
});

test('leaving an older processing screen cannot clear a newer active batch', async () => {
  const { tracker } = await setup();
  tracker.rememberAnalysis('job', 'old');
  tracker.rememberAnalysis('batch', 'new');
  tracker.forgetAnalysis('job', 'old');
  tracker.forgetAnalysis('job', 'new');
  assert.equal(tracker.getActiveAnalysis().id, 'new');
  assert.equal(tracker.getActiveAnalysis().type, 'batch');
  tracker.forgetAnalysis('batch', 'new');
  assert.equal(tracker.getActiveAnalysis(), null);
});

test('a second start reuses the existing transfer and acceptance belongs to the account that uploaded', async () => {
  const { tracker, requests, signIn } = await setup();
  signIn(1);
  const form = new FormData();
  form.append('videos', new File(['first'], 'first.mp4'));
  form.append('videos', new File(['second'], 'second.mp4'));
  const submit = () => tracker.uploadVideo(form, () => {});
  const first = submit();
  const duplicate = submit();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/batches');
  assert.deepEqual(requests[0].form.getAll('videos').map(file => file.name), ['first.mp4', 'second.mp4']);
  requests[0].progress(0.5);
  assert.equal(tracker.getUploadState().progress, 0.5);

  signIn(2);
  assert.equal(tracker.getUploadState(), null);
  tracker.rememberAnalysis('job', 'second-user-job');
  requests[0].resolve({ batch_id: 'first-user-batch' });
  await Promise.all([first, duplicate]);
  assert.equal(tracker.getActiveAnalysis().id, 'second-user-job');
  signIn(1);
  assert.equal(tracker.getActiveAnalysis().id, 'first-user-batch');
  assert.equal(tracker.getActiveAnalysis().type, 'batch');
  assert.equal(tracker.getActiveAnalysis().fileName, '2 match chunks');
  await submit();
  assert.equal(requests.length, 1);
});

test('a late cancellation response cannot erase a replacement transfer or its progress', async () => {
  const { tracker, requests } = await setup();
  const accepted = [];
  const submit = () => tracker.uploadVideo(oneVideo(), record => accepted.push(record.id));
  const first = submit();
  tracker.cancelTransfer();
  assert.equal(requests[0].aborted, true);
  assert.equal(tracker.getUploadState(), null);
  const retry = submit();
  requests[1].progress(0.7);
  requests[0].progress(1);
  requests[0].resolve({ job_id: 'cancelled' });
  await first;
  assert.equal(tracker.getActiveAnalysis(), null);
  assert.equal(tracker.getUploadState().progress, 0.7);
  requests[1].resolve({ job_id: 'replacement' });
  await retry;
  assert.deepEqual(accepted, ['replacement']);
  assert.equal(tracker.getActiveAnalysis().id, 'replacement');
});

test('a failed network transfer lets the same account retry', async () => {
  const { tracker, requests } = await setup();
  const first = tracker.uploadVideo(oneVideo(), () => {});
  requests[0].onerror();
  await first;
  assert.equal(tracker.getUploadState().type, 'error');
  assert.equal(tracker.getActiveAnalysis(), null);
  const retry = tracker.uploadVideo(oneVideo(), () => {});
  requests[1].resolve({ job_id: 'retried' });
  await retry;
  assert.equal(tracker.getUploadState().id, 'retried');
});

// Run the real processing screens with a simulated browser dialog and server.
async function openProcessing(type, enabled, status = 'processing', error = null) {
  const id = type + '-25';
  const posts = [];
  const routes = [];
  const reply = Promise.withResolvers();
  const { tracker } = await setup(async (url, options) => {
    const path = new URL(url).pathname;
    if (options.method === 'POST') {
      posts.push(path);
      return reply.promise;
    }
    if (path === '/api/teams') return Response.json([]);
    if (status === 'missing') return Response.json({ detail: 'Not found' }, { status: 404 });
    if (type === 'job') return Response.json({ status, error });
    return Response.json({ batch_id: id, status, error, total: 2, completed: 1, chunks: [
      { index: 0, chunk_id: 'a', status: 'completed', result: { events: [{ clip_url: '/a.mp4' }] } },
      { index: 1, chunk_id: 'b', status: 'processing' },
    ] });
  });
  tracker.rememberAnalysis(type, id);
  const controls = {};
  const dialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
  function element(tag, props, ...children) {
    if (tag === 'dialog') props.ref.current = dialog;
    if (tag === 'button') controls[children[0]] = props;
    return createElement(tag, props, ...children);
  }
  const state = [];
  let index;
  let mounted = false;
  const imports = {
    react: {
      useRef,
      useEffect(effect) { if (!mounted) effect(); },
      useState(initial) {
        const key = index++;
        if (!(key in state)) state[key] = typeof initial === 'function' ? initial() : initial;
        return [state[key], value => { state[key] = value; }];
      },
    },
    'react-router-dom': {
      Link: 'a', Navigate: () => null, useLocation: () => ({}), useParams: () => ({ batchId: id }),
      useNavigate: () => path => routes.push(path), useOutletContext: () => ({ stop_analysis: enabled }),
    },
    '../components/MatchEvents': { FouledPlayer: () => null },
    '../services/eventVisibility': { goalOrFoulDetails: () => null },
    '../services/api': tracker,
  };
  const source = await readFile(new URL('../src/screens/ProcessingScreen.jsx', import.meta.url), 'utf8');
  const { code } = await transformWithOxc(source, 'ProcessingScreen.jsx', {
    jsx: { runtime: 'classic', pragma: 'element', pragmaFrag: 'Fragment' },
  });
  const context = vm.createContext({ element, Fragment, AbortController, setTimeout() {} });
  const screen = new vm.SourceTextModule(code, { context });
  await screen.link(name => new vm.SyntheticModule(Object.keys(imports[name]), function () {
    for (const [key, value] of Object.entries(imports[name])) this.setExport(key, value);
  }, { context }));
  await screen.evaluate();
  function render() {
    index = 0;
    const page = type === 'job' ? screen.namespace.default : screen.namespace.BatchAnalysis;
    return renderToStaticMarkup(createElement(page));
  }
  render();
  mounted = true;
  await new Promise(resolve => setImmediate(resolve));
  render();
  return { controls, dialog, tracker, reply, posts, routes, render };
}

test('Stop Analysis respects its own flag on single, kit and batch screens', async () => {
  for (const [type, status] of [['job', 'processing'], ['job', 'awaiting_team_confirmation'], ['batch', 'processing']]) {
    const off = await openProcessing(type, false, status);
    assert.doesNotMatch(off.render(), />Stop Analysis</);
    const on = await openProcessing(type, true, status);
    assert.match(on.render(), />Stop Analysis</);
    on.controls['Stop Analysis'].onClick();
    assert.equal(on.dialog.open, true);
    on.controls.Continue.onClick();
    assert.equal(on.dialog.open, false);
    assert.deepEqual(on.posts, []);
    assert.equal(on.tracker.getActiveAnalysis().type, type);
  }
});

test('only a confirmed stop discards the active upload and returns to Upload', async () => {
  for (const type of ['job', 'batch']) {
    const app = await openProcessing(type, true);
    if (type === 'batch') assert.match(app.render(), /<video/);
    app.controls['Stop Analysis'].onClick();
    const pending = app.controls['Yes, Stop'].onClick();
    assert.deepEqual(app.posts, [type === 'job' ? '/api/processing/stop/job-25' : '/api/batches/batch-25/stop']);
    assert.equal(app.tracker.getActiveAnalysis().type, type);
    assert.deepEqual(app.routes, []);
    assert.doesNotMatch(app.render(), /<video/);
    assert.equal(app.controls['Yes, Stop'].disabled, true);
    app.reply.resolve(Response.json({ status: 'stopped' }));
    await pending;
    assert.equal(app.tracker.getActiveAnalysis(), null);
    assert.deepEqual(app.routes, ['/upload']);
  }
});

test('a blocked, late or unconfirmed stop keeps the job available and displays an error', async () => {
  for (const status of [403, 409, 500, 200]) {
    const app = await openProcessing('job', true);
    app.controls['Stop Analysis'].onClick();
    const pending = app.controls['Yes, Stop'].onClick();
    app.reply.resolve(Response.json({ detail: 'Cannot stop' }, { status }));
    await pending;
    assert.match(app.render(), /role="alert"/);
    assert.equal(app.controls['Yes, Stop'].disabled, false);
    assert.equal(app.tracker.getActiveAnalysis().id, 'job-25');
    assert.deepEqual(app.routes, []);
  }
});

test('an analysis already removed in another tab is not resumed', async () => {
  for (const type of ['job', 'batch']) {
    const app = await openProcessing(type, true, 'missing');
    assert.equal(app.tracker.getActiveAnalysis(), null);
    assert.doesNotMatch(app.render(), />Stop Analysis</);
  }
});

test('a refresh during cleanup disables a second stop until the server reports a retryable error', async () => {
  for (const type of ['job', 'batch']) {
    const pending = await openProcessing(type, true, 'stopping');
    assert.equal(pending.controls['Stop Analysis'].disabled, true);
    const failed = await openProcessing(type, true, 'stopping', 'Retry clean-up');
    assert.match(failed.render(), /Retry clean-up/);
    assert.equal(failed.controls['Stop Analysis'].disabled, false);
  }
});
