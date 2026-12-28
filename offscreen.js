// Audio never leaves this document. Only a user-requested local download uses the Blob URL.
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_DURATION_MS = 3 * 60 * 60 * 1000;
let state = { phase: 'idle', download: { status: 'none' } };
let stream;
let audioContext;
let source;
let recorder;
let chunks = [];
let byteCount = 0;
let startedAt = 0;
let startedClock = 0;
let stoppedDuration = 0;
let durationLimit;
let stopPromise;
let resolveStop;
let finishing = false;

function snapshot() {
  return {
    ...state,
    elapsedMs: state.phase === 'recording' ? performance.now() - startedClock : stoppedDuration,
    bytes: byteCount,
  };
}

function notify() {
  chrome.runtime.sendMessage({ target: 'background', type: 'STATE_CHANGED' }).catch(() => {});
}

async function releaseAudio() {
  clearTimeout(durationLimit);
  stream?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
  stream = null;
  source?.disconnect();
  source = null;
  if (audioContext && audioContext.state !== 'closed') await audioContext.close().catch(() => {});
  audioContext = null;
}

function revokeRecording() {
  if (state.recording?.url) URL.revokeObjectURL(state.recording.url);
  chunks = [];
  byteCount = 0;
}

function recordingError(error) {
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    return 'Chrome denied audio capture. Open the lecture tab, click the extension again, and retry. Protected content cannot be recorded.';
  }
  if (error.name === 'NotFoundError' || error.name === 'NotReadableError') {
    return 'Audio capture is unavailable for this tab. Check that the lecture is open and no other extension is capturing it.';
  }
  return error.message || 'Recording could not start. Reopen the extension on your lecture tab and try again.';
}

async function start(message) {
  if (!['idle', 'error'].includes(state.phase)) throw new Error('A recording is already active or waiting to be saved.');
  revokeRecording();
  stoppedDuration = 0;
  finishing = false;
  stopPromise = null;
  state = { phase: 'starting', tab: message.tab, download: { status: 'none' } };
  notify();
  try {
    if (!globalThis.MediaRecorder || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('This Chrome version does not support audio recording. Update Chrome and try again.');
    }
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error('WebM audio recording is unavailable. Update Chrome and try again.');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: message.streamId } },
      video: false,
    });
    if (!stream.getAudioTracks().length) throw new Error('This tab did not provide an audio track. Open a lecture video and try again.');

    // Tab capture suppresses normal playback; route it to the speakers exactly once.
    audioContext = new AudioContext();
    source = audioContext.createMediaStreamSource(stream);
    source.connect(audioContext.destination);
    await audioContext.resume();
    if (audioContext.state !== 'running') throw new Error('Chrome could not keep lecture audio audible. Play the lecture, then try again.');

    recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000 });
    recorder.ondataavailable = (event) => {
      if (event.data.size) {
        chunks.push(event.data);
        byteCount += event.data.size;
      }
      if (byteCount >= MAX_BYTES && state.phase === 'recording') {
        stop('The recording reached the 128 MB safety limit. Save this part, then start another recording.');
      }
    };
    recorder.onstop = () => { finish().catch(failFinish); };
    recorder.onerror = () => {
      stop('Chrome encountered a recording error. Any audio captured so far has been kept; check playback before saving.');
    };
    stream.getAudioTracks().forEach((track) => {
      track.onended = () => {
        stop('The lecture tab closed or audio capture ended. Any recorded audio is ready to save.');
      };
    });
    startedAt = Date.now();
    startedClock = performance.now();
    recorder.start(1000);
    state = { ...state, phase: 'recording', startedAt };
    durationLimit = setTimeout(() => {
      stop('The recording reached the 3-hour safety limit. Save this part, then start another recording.');
    }, MAX_DURATION_MS);
    notify();
    return snapshot();
  } catch (error) {
    await releaseAudio();
    recorder = null;
    state = { phase: 'error', error: recordingError(error), download: { status: 'none' } };
    notify();
    throw new Error(state.error);
  }
}

function stop(warning = '') {
  if (state.phase === 'stopping') return stopPromise;
  if (state.phase === 'ready' || state.phase === 'error') return Promise.resolve(snapshot());
  if (state.phase !== 'recording') return Promise.reject(new Error('There is no active recording to stop.'));
  stoppedDuration = performance.now() - startedClock;
  state = { ...state, phase: 'stopping', warning };
  clearTimeout(durationLimit);
  stopPromise = new Promise((resolve) => { resolveStop = resolve; });
  notify();
  // onstop follows the final dataavailable event, so the last audio chunk is included.
  if (recorder.state !== 'inactive') recorder.stop();
  else finish().catch(failFinish);
  return stopPromise;
}

async function finish() {
  if (finishing) return;
  finishing = true;
  if (state.phase === 'recording') {
    stoppedDuration = performance.now() - startedClock;
    state = { ...state, phase: 'stopping', warning: 'Audio capture ended. Check the recording before saving.' };
  }
  const mimeType = recorder.mimeType || 'audio/webm';
  await releaseAudio();
  recorder = null;
  const blob = new Blob(chunks, { type: mimeType });
  chunks = [];
  if (!blob.size) {
    state = { phase: 'error', error: 'No audio data was captured. Play the lecture for a few seconds before stopping, then try again.', download: { status: 'none' } };
  } else {
    const stamp = new Date(startedAt).toISOString().replace(/[:.]/g, '-');
    // Future AI providers can consume this Blob only after a separate, explicit consent flow.
    state = {
      ...state,
      phase: 'ready',
      recording: {
        url: URL.createObjectURL(blob),
        filename: `iSkills-Lecture-${stamp}.webm`,
        size: blob.size,
        durationMs: stoppedDuration,
        mimeType,
      },
    };
  }
  notify();
  resolveStop?.(snapshot());
}

async function failFinish(error) {
  await releaseAudio();
  chunks = [];
  recorder = null;
  state = { phase: 'error', error: `Could not prepare the recording: ${error.message}`, download: { status: 'none' } };
  notify();
  resolveStop?.(snapshot());
}

async function handle(message) {
  switch (message.type) {
    case 'GET_STATE': return snapshot();
    case 'START': return start(message);
    case 'STOP': return stop();
    case 'SET_DOWNLOAD':
      if (state.phase !== 'ready') throw new Error('No recording is ready.');
      state = { ...state, download: message.download };
      return snapshot();
    case 'DISCARD':
      if (['starting', 'recording', 'stopping'].includes(state.phase)) throw new Error('Stop recording before discarding it.');
      if (['choosing', 'in_progress'].includes(state.download.status)) throw new Error('Wait for the download to finish before discarding the recording.');
      revokeRecording();
      stoppedDuration = 0;
      state = { phase: 'idle', download: { status: 'none' } };
      notify();
      return snapshot();
    default: throw new Error('Unknown recorder action.');
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const workerUrl = chrome.runtime.getURL('background.js');
  if (sender.id !== chrome.runtime.id || sender.tab || (sender.url && sender.url !== workerUrl) || message.target !== 'offscreen') return;
  handle(message).then((result) => sendResponse({ ok: true, state: result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
