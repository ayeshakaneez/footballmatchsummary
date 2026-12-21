import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';

async function setup() {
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
    window, Event, AbortController, DOMException, localStorage: storage, XMLHttpRequest: UploadRequest,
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
