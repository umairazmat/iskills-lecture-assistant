// The offscreen document owns session state and audio, including across worker restarts.
const OFFSCREEN_URL = chrome.runtime.getURL('offscreen.html');
const POPUP_URL = chrome.runtime.getURL('popup.html');
let creatingOffscreen;
let commandBusy = false;

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [OFFSCREEN_URL],
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['USER_MEDIA', 'BLOBS'],
      justification: 'Record explicitly requested tab audio, keep it audible, and hold the local recording for download.',
    }).finally(() => { creatingOffscreen = null; });
  }
  await creatingOffscreen;
}

async function recorderCommand(type, payload = {}) {
  const response = await chrome.runtime.sendMessage({ target: 'offscreen', type, ...payload });
  if (!response?.ok) throw new Error(response?.error || 'The audio recorder did not respond. Reopen the extension and try again.');
  return response.state;
}

async function getState() {
  if (!(await hasOffscreen())) return { phase: 'idle', download: { status: 'none' } };
  return recorderCommand('GET_STATE');
}

async function updateBadge(state) {
  const recording = state.phase === 'recording';
  const finishing = state.phase === 'stopping';
  await Promise.all([
    chrome.action.setBadgeText({ text: recording ? 'REC' : finishing ? '…' : state.phase === 'ready' ? '✓' : '' }),
    chrome.action.setBadgeBackgroundColor({ color: recording ? '#16714b' : '#365b49' }),
    chrome.action.setTitle({ title: recording ? 'Recording lecture — click to stop' : 'iSkills Lecture Assistant' }),
  ]);
}

async function startCapture() {
  const current = await getState();
  if (!['idle', 'error'].includes(current.phase)) {
    throw new Error('Finish or discard the current recording before starting another lecture.');
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//i.test(tab.url || '')) {
    throw new Error('Open a lecture on a regular website, then click Start Lecture Capture. Chrome pages and local files cannot be captured.');
  }
  await ensureOffscreen();
  let streamId;
  try {
    // Do not set consumerTabId: Chrome 116+ can consume this ID in our offscreen document.
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  } catch {
    throw new Error('Chrome could not capture this tab. Reopen the extension on the lecture tab and try again. Protected pages or another active capture may prevent recording.');
  }
  return recorderCommand('START', {
    streamId,
    tab: { id: tab.id, title: tab.title || 'Lecture', host: new URL(tab.url).hostname },
  });
}

async function downloadRecording() {
  const state = await getState();
  if (state.phase !== 'ready' || !state.recording?.url) throw new Error('There is no completed recording to download yet.');
  if (['choosing', 'in_progress'].includes(state.download.status)) return state;
  await recorderCommand('SET_DOWNLOAD', { download: { status: 'choosing' } });
  try {
    const id = await chrome.downloads.download({
      url: state.recording.url,
      filename: state.recording.filename,
      saveAs: true,
      conflictAction: 'uniquify',
    });
    await recorderCommand('SET_DOWNLOAD', { download: { id, status: 'in_progress' } });
    // A small download can finish before the onChanged event is associated with its ID.
    const [item] = await chrome.downloads.search({ id });
    if (item && item.state !== 'in_progress') await syncDownload(item);
  } catch (error) {
    await recorderCommand('SET_DOWNLOAD', {
      download: { status: 'interrupted', error: 'Download canceled or unavailable. Your recording is still here; try downloading again.' },
    });
  }
  return getState();
}

async function syncDownload(item) {
  const state = await getState();
  if (state.download.id !== item.id) return;
  await recorderCommand('SET_DOWNLOAD', {
    download: {
      id: item.id,
      status: item.state,
      error: item.state === 'interrupted' ? 'The download did not finish. Your recording is still available. Try again.' : '',
    },
  });
}

chrome.downloads.onChanged.addListener((delta) => {
  if (!delta.state) return;
  syncDownload({ id: delta.id, state: delta.state.current }).catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || message.target !== 'background') return;
  const fromPopup = sender.url === POPUP_URL;
  const fromRecorder = sender.url === OFFSCREEN_URL;
  if (!fromPopup && !fromRecorder) return;
  if (fromRecorder && message.type !== 'STATE_CHANGED') return;

  (async () => {
    if (message.type === 'STATE_CHANGED') {
      // Query the source of truth instead of applying possibly stale event snapshots.
      await updateBadge(await getState());
      return { ok: true };
    }
    if (message.type === 'GET_STATE') {
      const state = await getState();
      await updateBadge(state);
      return { ok: true, state };
    }
    if (commandBusy) throw new Error('Please wait for the current action to finish.');
    commandBusy = true;
    try {
      let state;
      switch (message.type) {
        case 'START': state = await startCapture(); break;
        case 'STOP': state = await recorderCommand('STOP'); break;
        case 'DOWNLOAD': state = await downloadRecording(); break;
        case 'DISCARD':
          state = await recorderCommand('DISCARD');
          // Nothing remains in memory, so the document can now be released.
          await chrome.offscreen.closeDocument();
          break;
        default: throw new Error('Unknown recorder action.');
      }
      await updateBadge(state);
      return { ok: true, state };
    } finally {
      commandBusy = false;
    }
  })().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});
