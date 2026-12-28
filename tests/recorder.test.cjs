const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ROOT = 'chrome-extension://test/';
const tick = () => new Promise((resolve) => setImmediate(resolve));

function createRecorder(options = {}) {
  let listener;
  let mediaRecorder;
  let constraints;
  let contextClosed = false;
  let disconnected = false;
  let connected = false;
  let stopped = false;
  const revoked = [];
  const timers = new Map();
  const track = { onended: null, stop() { stopped = true; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => options.noTrack ? [] : [track] };
  class FakeMediaRecorder {
    static isTypeSupported() { return !options.unsupported; }
    constructor(input, config) {
      assert.equal(input, stream);
      this.mimeType = config.mimeType;
      this.state = 'inactive';
      mediaRecorder = this;
    }
    start(timeslice) { assert.equal(timeslice, 1000); this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      queueMicrotask(() => {
        if (!options.empty) this.ondataavailable({ data: new Blob(['final-audio-chunk']) });
        this.onstop();
      });
    }
  }
  class FakeAudioContext {
    state = 'suspended';
    destination = {};
    createMediaStreamSource(input) {
      assert.equal(input, stream);
      return { connect: () => { connected = true; }, disconnect: () => { disconnected = true; } };
    }
    async resume() { if (!options.suspended) this.state = 'running'; }
    async close() { this.state = 'closed'; contextClosed = true; }
  }
  const sandbox = vm.createContext({
    chrome: { runtime: {
      id: 'test', getURL: (name) => ROOT + name,
      onMessage: { addListener: (fn) => { listener = fn; } },
      sendMessage: async () => ({ ok: true }),
    } },
    navigator: { mediaDevices: { getUserMedia: async (input) => {
      constraints = input;
      if (options.permissionError) throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
      return stream;
    } } },
    MediaRecorder: FakeMediaRecorder, AudioContext: FakeAudioContext, Blob,
    URL: { createObjectURL: () => 'blob:local-audio', revokeObjectURL: (url) => revoked.push(url) },
    Date, performance, console,
    setTimeout: (fn, delay) => { timers.set(delay, fn); return delay; },
    clearTimeout: (id) => timers.delete(id),
  });
  vm.runInContext(fs.readFileSync('offscreen.js', 'utf8'), sandbox);
  function send(type, data = {}, sender = { id: 'test', url: ROOT + 'background.js' }) {
    return new Promise((resolve, reject) => {
      const accepted = listener({ target: 'offscreen', type, ...data }, sender, resolve);
      if (!accepted) reject(new Error('Rejected sender'));
    });
  }
  async function start() {
    return send('START', { streamId: 'user-initiated-id', tab: { id: 7, title: 'Test lecture', host: 'example.com' } });
  }
  return {
    send, start, revoked, track, timers,
    get recorder() { return mediaRecorder; },
    get constraints() { return constraints; },
    get released() { return contextClosed && disconnected && stopped; },
    get connected() { return connected; },
  };
}

test('audio-only capture routes playback and retains the final chunk when stopped', async () => {
  const app = createRecorder();
  const started = await app.start();
  assert.equal(started.ok, true);
  assert.equal(started.state.phase, 'recording');
  assert.equal(app.constraints.video, false);
  assert.equal(app.constraints.audio.mandatory.chromeMediaSource, 'tab');
  assert.equal(app.constraints.audio.mandatory.chromeMediaSourceId, 'user-initiated-id');
  assert.equal(app.connected, true);
  app.recorder.ondataavailable({ data: new Blob(['first-chunk']) });
  const result = await app.send('STOP');
  assert.equal(result.state.phase, 'ready');
  assert.equal(result.state.recording.size, 28);
  assert.ok(result.state.recording.durationMs >= 0);
  assert.match(result.state.recording.filename, /^iSkills-Lecture-.*\.webm$/);
  assert.equal(app.released, true);
  assert.equal(app.timers.size, 0);
  const reopened = await app.send('GET_STATE');
  assert.equal(reopened.state.recording.url, 'blob:local-audio');
  assert.equal((await app.start()).ok, false, 'unsaved audio cannot be overwritten');
  await app.send('DISCARD');
  assert.deepEqual(app.revoked, ['blob:local-audio']);
  assert.equal((await app.send('GET_STATE')).state.phase, 'idle');
  assert.equal((await app.start()).ok, true, 'next session can start after discard');
});

test('rapid duplicate starts and stops do not create another recording', async () => {
  const app = createRecorder();
  const first = app.start();
  const duplicate = await app.start();
  assert.equal(duplicate.ok, false);
  await first;
  const [a, b] = await Promise.all([app.send('STOP'), app.send('STOP')]);
  assert.equal(a.state.recording.url, b.state.recording.url);
  assert.equal(a.state.phase, 'ready');
});

test('permission denial and unsupported format return actionable errors', async () => {
  for (const settings of [{ permissionError: true }, { unsupported: true }, { noTrack: true }, { suspended: true }]) {
    const app = createRecorder(settings);
    const result = await app.start();
    assert.equal(result.ok, false);
    assert.ok(result.error.length > 20);
    assert.equal((await app.send('GET_STATE')).state.phase, 'error');
  }
});

test('empty recordings fail clearly instead of offering an empty download', async () => {
  const app = createRecorder({ empty: true });
  await app.start();
  const result = await app.send('STOP');
  assert.equal(result.state.phase, 'error');
  assert.match(result.state.error, /No audio data/);
  assert.equal(app.released, true);
});

test('closing the source tab finalizes already captured audio', async () => {
  const app = createRecorder();
  await app.start();
  app.track.onended();
  await tick();
  const result = await app.send('GET_STATE');
  assert.equal(result.state.phase, 'ready');
  assert.match(result.state.warning, /tab closed/);
  assert.equal(app.released, true);
});

test('memory and duration limits stop safely and preserve the recording', async () => {
  const memory = createRecorder();
  await memory.start();
  // A sized sentinel exercises the guard without allocating 128 MB in this unit test.
  memory.recorder.ondataavailable({ data: { size: 128 * 1024 * 1024 } });
  await tick();
  assert.match((await memory.send('GET_STATE')).state.warning, /128 MB/);
  const duration = createRecorder();
  await duration.start();
  duration.timers.get(3 * 60 * 60 * 1000)();
  await tick();
  const result = await duration.send('GET_STATE');
  assert.equal(result.state.phase, 'ready');
  assert.match(result.state.warning, /3-hour/);
});

test('discard is blocked during recording and while a download is pending', async () => {
  const app = createRecorder();
  await app.start();
  assert.equal((await app.send('DISCARD')).ok, false);
  await app.send('STOP');
  await app.send('SET_DOWNLOAD', { download: { id: 3, status: 'in_progress' } });
  assert.equal((await app.send('DISCARD')).ok, false);
  await app.send('SET_DOWNLOAD', { download: { id: 3, status: 'complete' } });
  assert.equal((await app.send('DISCARD')).ok, true);
});

test('recorder rejects commands from web tabs, popups, and other extensions', async () => {
  const app = createRecorder();
  for (const sender of [
    { id: 'other' },
    { id: 'test', url: ROOT + 'popup.html' },
    { id: 'test', tab: { id: 7 }, url: 'https://example.com' },
  ]) await assert.rejects(app.send('START', {}, sender), /Rejected sender/);
});
