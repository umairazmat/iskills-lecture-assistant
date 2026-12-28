const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ROOT = 'chrome-extension://test/';
function createWorker(options = {}) {
  let listener;
  let downloadListener;
  let offscreen = false;
  let state = { phase: 'idle', download: { status: 'none' } };
  const calls = [];
  const chrome = {
    runtime: {
      id: 'test', getURL: (name) => ROOT + name,
      getContexts: async () => offscreen ? [{}] : [],
      onMessage: { addListener: (fn) => { listener = fn; } },
      sendMessage: async (message) => {
        calls.push(message.type);
        if (message.type === 'START') state = { phase: 'recording', tab: message.tab, download: { status: 'none' } };
        if (message.type === 'STOP') state = { ...state, phase: 'ready', recording: { url: 'blob:local-audio', filename: 'Lecture.webm' } };
        if (message.type === 'DISCARD') state = { phase: 'idle', download: { status: 'none' } };
        if (message.type === 'SET_DOWNLOAD') state = { ...state, download: message.download };
        return { ok: true, state: structuredClone(state) };
      },
    },
    offscreen: {
      createDocument: async (config) => { assert.ok(config.reasons.includes('USER_MEDIA')); calls.push('createDocument'); offscreen = true; },
      closeDocument: async () => { offscreen = false; },
    },
    tabs: { query: async () => [{ id: 7, url: options.url || 'https://example.com/lecture', title: 'Example lecture' }] },
    tabCapture: { getMediaStreamId: async (config) => {
      calls.push('getMediaStreamId');
      assert.equal(config.targetTabId, 7);
      assert.equal(config.consumerTabId, undefined);
      if (options.captureError) throw new Error('denied');
      return 'stream-token';
    } },
    action: {
      setBadgeText: async (data) => calls.push(['badge', data.text]),
      setBadgeBackgroundColor: async () => {}, setTitle: async () => {},
    },
    downloads: {
      onChanged: { addListener: (fn) => { downloadListener = fn; } },
      download: async (config) => {
        assert.equal(config.saveAs, true);
        assert.equal(config.url, 'blob:local-audio');
        if (options.downloadError) throw new Error('canceled');
        return 42;
      },
      search: async () => [{ id: 42, state: options.downloadState || 'complete' }],
    },
  };
  function load() { vm.runInNewContext(fs.readFileSync('background.js', 'utf8'), { chrome, URL, console }); }
  load();
  const send = (type, sender = { id: 'test', url: ROOT + 'popup.html' }) => new Promise((resolve, reject) => {
    if (!listener({ target: 'background', type }, sender, resolve)) reject(new Error('Rejected sender'));
  });
  return { send, calls, load, get state() { return state; }, emitDownload: (value) => downloadListener(value) };
}

test('opening the popup never starts capture; explicit start creates the document before obtaining the token', async () => {
  const app = createWorker();
  assert.equal((await app.send('GET_STATE')).state.phase, 'idle');
  assert.ok(!app.calls.includes('getMediaStreamId'));
  const result = await app.send('START');
  assert.equal(result.state.phase, 'recording');
  assert.ok(app.calls.indexOf('createDocument') < app.calls.indexOf('getMediaStreamId'));
  assert.ok(app.calls.some((value) => Array.isArray(value) && value[1] === 'REC'));
});

test('service-worker restart recovers the active recording from the offscreen document', async () => {
  const app = createWorker();
  await app.send('START');
  app.load();
  assert.equal((await app.send('GET_STATE')).state.phase, 'recording');
  assert.equal((await app.send('START')).ok, false);
  assert.equal((await app.send('STOP')).state.phase, 'ready');
});

test('restricted tabs and capture permission failures return useful errors', async () => {
  const restricted = createWorker({ url: 'chrome://extensions/' });
  const result = await restricted.send('START');
  assert.equal(result.ok, false);
  assert.match(result.error, /regular website/);
  assert.ok(!restricted.calls.includes('getMediaStreamId'));
  const denied = createWorker({ captureError: true });
  assert.match((await denied.send('START')).error, /Chrome could not capture/);
});

test('completed download is confirmed with Chrome rather than assumed from its ID', async () => {
  const app = createWorker();
  await app.send('START');
  await app.send('STOP');
  const result = await app.send('DOWNLOAD');
  assert.equal(result.state.download.status, 'complete');
  assert.equal(result.state.download.id, 42);
});

test('a canceled save leaves the audio available to retry', async () => {
  const app = createWorker({ downloadError: true });
  await app.send('START');
  await app.send('STOP');
  const result = await app.send('DOWNLOAD');
  assert.equal(result.state.phase, 'ready');
  assert.equal(result.state.download.status, 'interrupted');
  assert.equal(result.state.recording.url, 'blob:local-audio');
});

test('download state events survive a worker restart and unrelated downloads are ignored', async () => {
  const app = createWorker({ downloadState: 'in_progress' });
  await app.send('START');
  await app.send('STOP');
  await app.send('DOWNLOAD');
  app.load();
  app.emitDownload({ id: 99, state: { current: 'interrupted' } });
  await new Promise(setImmediate);
  assert.equal(app.state.download.status, 'in_progress');
  app.emitDownload({ id: 42, state: { current: 'interrupted' } });
  await new Promise(setImmediate);
  assert.equal(app.state.download.status, 'interrupted');
});

test('worker rejects web pages and other extensions', async () => {
  const app = createWorker();
  await assert.rejects(app.send('START', { id: 'other', url: ROOT + 'popup.html' }), /Rejected sender/);
  await assert.rejects(app.send('START', { id: 'test', url: 'https://example.com' }), /Rejected sender/);
});

test('manifest declares only the APIs used and blocks outgoing network connections', () => {
  const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.minimum_chrome_version, '116');
  assert.deepEqual(manifest.permissions, ['activeTab', 'tabCapture', 'offscreen', 'downloads']);
  assert.equal(manifest.host_permissions, undefined);
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'none'/);
  const files = [manifest.background.service_worker, manifest.action.default_popup, ...Object.values(manifest.icons)];
  for (const file of files) assert.ok(fs.existsSync(file), `${file} exists`);
});
