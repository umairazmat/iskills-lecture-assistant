const $ = (id) => document.getElementById(id);
let state;
let busy = false;
let refreshing = false;
let actionError = '';
let previewUrl = '';
let activeTab = { title: 'Open a lecture to get started', host: 'Choose a regular website tab' };

function formatDuration(ms = 0) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remaining}` : `${String(minutes).padStart(2, '0')}:${remaining}`;
}

function formatSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function request(type) {
  const response = await chrome.runtime.sendMessage({ target: 'background', type });
  if (!response?.ok) throw new Error(response?.error || 'The recorder is unavailable. Close and reopen the extension to reconnect.');
  return response.state;
}

function render() {
  const phase = state?.phase || 'loading';
  const ready = phase === 'ready';
  const recording = phase === 'recording';
  const pending = busy || ['loading', 'starting', 'stopping'].includes(phase);
  const download = state?.download || { status: 'none' };
  const downloading = ['choosing', 'in_progress'].includes(download.status);
  const saved = download.status === 'complete';
  const tab = state?.tab || activeTab;
  $('tab-label').textContent = ['recording', 'stopping', 'ready'].includes(phase) ? 'LECTURE SOURCE' : 'CURRENT TAB';
  $('tab-title').textContent = tab.title;
  $('tab-title').title = tab.title;
  $('tab-host').textContent = tab.host;
  $('recorder').dataset.phase = phase;
  $('recorder').setAttribute('aria-busy', String(pending));
  $('status-text').textContent = {
    loading: 'Connecting', idle: 'Ready to capture', starting: 'Starting capture',
    recording: 'Recording', stopping: 'Preparing audio', ready: saved ? 'Downloaded' : 'Recording ready', error: 'Try again',
  }[phase];
  $('timer').textContent = formatDuration(state?.elapsedMs);
  $('timer-caption').textContent = recording ? 'CAPTURING THIS TAB’S AUDIO' : ready ? 'LECTURE CAPTURED' : 'YOUR LECTURE, AT YOUR PACE';
  $('start').hidden = !['loading', 'idle', 'error', 'starting'].includes(phase);
  $('start').disabled = pending;
  $('stop').hidden = !['recording', 'stopping'].includes(phase);
  $('stop').disabled = pending;
  $('download').hidden = !ready;
  $('download').disabled = pending || downloading;
  $('download-label').textContent = downloading ? 'Saving recording…' : saved ? 'Download again' : 'Download recording';
  $('recording-meta').hidden = !ready;
  $('recording-file').hidden = !ready;
  $('preview').hidden = !ready;
  $('new-recording').hidden = !ready;
  $('another').disabled = pending || downloading;
  $('confirm-discard').disabled = pending || downloading;
  if (ready) {
    $('duration').textContent = `${formatDuration(state.recording.durationMs)} recorded`;
    $('file-size').textContent = formatSize(state.recording.size);
    $('recording-file').textContent = state.recording.filename;
  }
  const nextUrl = ready ? state.recording.url : '';
  if (nextUrl !== previewUrl) {
    $('preview').pause();
    if (nextUrl) $('preview').src = nextUrl;
    else $('preview').removeAttribute('src');
    $('preview').load();
    previewUrl = nextUrl;
  }
  $('recorder-hint').textContent = recording
    ? 'Keep listening. You can close this popup.'
    : phase === 'stopping' ? 'Finishing your recording. Please wait.'
    : ready ? (saved ? 'Download complete. Your audio is saved locally.' : 'Preview, then download before closing Chrome.')
    : phase === 'starting' ? 'Connecting to your lecture’s audio…'
    : 'Play your lecture, then start capturing.';
  const error = actionError || state?.error || download.error || '';
  $('error').textContent = error;
  $('error').hidden = !error;
  $('warning').textContent = state?.warning || '';
  $('warning').hidden = !state?.warning;
  if (ready) {
    $('headline').textContent = saved ? 'A lecture worth keeping.' : 'Ready for your next replay.';
    $('intro-text').textContent = 'Your audio stays with you. Listen, save, and keep learning.';
  } else if (recording) {
    $('headline').textContent = 'Keep learning. We’re listening.';
    $('intro-text').textContent = 'Your lecture is recording in the background. Focus on what comes next.';
  } else {
    $('headline').replaceChildren(document.createTextNode('Stay in the lecture.'), document.createElement('br'), document.createTextNode('Keep every word.'));
    $('intro-text').textContent = 'Capture your lecture audio now. Revisit it at your own pace.';
  }
}

async function perform(type) {
  if (busy) return;
  busy = true;
  actionError = '';
  if (type === 'DISCARD') {
    $('preview').pause();
    $('discard-confirm').hidden = true;
  }
  render();
  try {
    state = await request(type);
  } catch (error) {
    actionError = error.message;
    // Reconcile after a command error (e.g. a failed media permission request).
    try { state = await request('GET_STATE'); } catch { /* Preserve the useful error. */ }
  } finally {
    busy = false;
    render();
  }
}

async function refresh() {
  if (busy || refreshing) return;
  refreshing = true;
  try {
    const next = await request('GET_STATE');
    if (!busy) { state = next; render(); }
  } catch (error) {
    if (!busy) {
      actionError = error.message;
      state ||= { phase: 'idle', download: { status: 'none' } };
      render();
    }
  } finally { refreshing = false; }
}

$('start').addEventListener('click', () => perform('START'));
$('stop').addEventListener('click', () => perform('STOP'));
$('download').addEventListener('click', () => perform('DOWNLOAD'));
$('another').addEventListener('click', () => {
  if (state.download.status === 'complete') perform('DISCARD');
  else { $('discard-confirm').hidden = false; $('cancel-discard').focus(); }
});
$('cancel-discard').addEventListener('click', () => { $('discard-confirm').hidden = true; $('another').focus(); });
$('confirm-discard').addEventListener('click', () => perform('DISCARD'));

async function initialize() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url && /^https?:\/\//i.test(tab.url)) activeTab = { title: tab.title || 'Lecture', host: new URL(tab.url).hostname };
  } catch { /* Capture will provide a clear error if the selected tab is unavailable. */ }
  await refresh();
}
initialize();
// Poll only while the popup is open. The timer and recording live in the offscreen document.
const refreshTimer = setInterval(refresh, 1000);
window.addEventListener('pagehide', () => clearInterval(refreshTimer));
