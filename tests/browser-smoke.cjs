// Optional real-Chrome smoke test. No npm dependencies; uses the DevTools pipe.
// Runs only against a new temporary browser profile and a local calibration-tone page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const project = path.resolve(__dirname, '..');
const artifacts = path.join(project, 'test-results');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'iskills-chrome-'));
fs.mkdirSync(artifacts, { recursive: true });
const downloads = path.join(profile, 'downloads');
fs.mkdirSync(downloads);
const binary = process.env.CHROME_BINARY || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(`<!doctype html><title>Lecture audio calibration test</title>
    <h1>Local audio capture test</h1><button id="play">Play calibration tone</button>
    <script>document.querySelector('#play').onclick=async()=>{
      window.testAudio=new AudioContext(); window.tone=testAudio.createOscillator();
      const gain=testAudio.createGain(); gain.gain.value=.04;
      tone.frequency.value=440; tone.connect(gain).connect(testAudio.destination);
      await testAudio.resume(); tone.start();
    };</script>`);
});
let browser;
let sequence = 0;
let buffer = '';
const pending = new Map();
const errors = [];
function command(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    browser.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
}
async function evaluate(session, expression) {
  const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session);
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
async function waitFor(getter, label) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const result = await getter();
    if (result) return result;
    await pause(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}
async function attach(targetId) {
  const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
  await command('Runtime.enable', {}, sessionId);
  return sessionId;
}
async function click(session, selector) {
  const point = await evaluate(session, `(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, session);
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, session);
}
async function screenshot(session, name) {
  await evaluate(session, 'window.scrollTo(0,0)');
  const { data } = await command('Page.captureScreenshot', { captureBeyondViewport: false }, session);
  fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(data, 'base64'));
}

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  browser = spawn(binary, [
    '--headless=new', '--window-size=1280,1000', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-sync', '--disable-component-update', `--user-data-dir=${profile}`,
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  browser.on('error', (error) => { console.error(error); process.exitCode = 1; });
  let browserLog = '';
  browser.stderr.on('data', (data) => { browserLog += data.toString(); });
  browser.stdio[4].on('data', (data) => {
    buffer += data.toString();
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const request = pending.get(message.id);
      if (request) {
        clearTimeout(request.timer);
        pending.delete(message.id);
        if (message.error) request.reject(new Error(JSON.stringify(message.error)));
        else request.resolve(message.result);
      } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    }
  });
  try {
    const version = await command('Browser.getVersion');
    console.log('Browser:', version.product);
    await command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
    const { id } = await command('Extensions.loadUnpacked', { path: project });
    console.log('Loaded actual unpacked extension:', id);
    const { targetId } = await command('Target.createTarget', { url: `http://127.0.0.1:${server.address().port}/lecture` });
    const lecture = await attach(targetId);
    await waitFor(() => evaluate(lecture, 'Boolean(document.querySelector("#play"))'), 'test page');
    await click(lecture, '#play');
    const allTargets = await command('Target.getTargets', { filter: [{}] });
    const tabTarget = allTargets.targetInfos.find((entry) => entry.type === 'tab' && entry.url.includes('/lecture'));
    const actionTargetId = tabTarget?.targetId || targetId;
    await command('Extensions.triggerAction', { id, targetId: actionTargetId });
    async function popup() {
      const target = await waitFor(async () => {
        const { targetInfos } = await command('Target.getTargets');
        return targetInfos.find((entry) => entry.url === `chrome-extension://${id}/popup.html`);
      }, 'real extension popup');
      const session = await attach(target.targetId);
      await waitFor(() => evaluate(session, 'document.readyState === "complete" && Boolean(document.querySelector("#recorder"))'), 'popup document');
      return { target: target.targetId, session };
    }
    let currentPopup = await popup();
    let ui = currentPopup.session;
    await waitFor(() => evaluate(ui, '!document.querySelector("#start").disabled'), 'ready popup');
    assert.equal(await evaluate(ui, 'document.querySelector("#status-text").textContent'), 'Ready to capture');
    await screenshot(ui, 'popup-idle');
    const layout = await evaluate(ui, '({width:innerWidth,height:innerHeight,contentHeight:document.documentElement.scrollHeight})');
    console.log('Popup layout:', JSON.stringify(layout));
    assert.equal(layout.width, 392);
    await click(ui, '#start');
    await waitFor(async () => {
      const status = await evaluate(ui, '({phase:document.querySelector("#recorder").dataset.phase,error:document.querySelector("#error").textContent})');
      if (status.error) throw new Error(status.error);
      return status.phase === 'recording';
    }, 'actual tab audio recording');
    await pause(1500);
    await screenshot(ui, 'popup-recording');
    await command('Target.closeTarget', { targetId: currentPopup.target });
    await pause(1800);
    await command('Extensions.triggerAction', { id, targetId: actionTargetId });
    currentPopup = await popup();
    ui = currentPopup.session;
    await waitFor(() => evaluate(ui, 'document.querySelector("#recorder")?.dataset.phase === "recording"'), 'recording after popup closes');
    await click(ui, '#stop');
    await waitFor(() => evaluate(ui, 'document.querySelector("#recorder").dataset.phase === "ready"'), 'final audio');
    await screenshot(ui, 'popup-ready');
    const preview = await evaluate(ui, '({src:document.querySelector("#preview").src, error:document.querySelector("#preview").error?.message, label:document.querySelector("#file-size").textContent})');
    assert.ok(preview.src.startsWith('blob:'));
    assert.equal(preview.error, undefined);
    await evaluate(ui, 'document.querySelector("#preview").play()');
    await pause(600);
    assert.ok(await evaluate(ui, 'document.querySelector("#preview").currentTime > 0'));
    await evaluate(ui, 'document.querySelector("#preview").pause()');
    await click(ui, '#download');
    await waitFor(() => evaluate(ui, 'document.querySelector("#status-text").textContent === "Downloaded"'), 'download completion');
    const file = fs.readdirSync(downloads).find((name) => name.endsWith('.webm'));
    assert.ok(file, 'audio file exists');
    const audio = fs.readFileSync(path.join(downloads, file));
    assert.ok(audio.length > 1000);
    assert.equal(audio.subarray(0, 4).toString('hex'), '1a45dfa3', 'WebM EBML header');
    // Decode the actual downloaded bytes and verify that they contain non-silent audio.
    const decoded = await evaluate(ui, `(async()=>{
      const bytes=Uint8Array.from(atob(${JSON.stringify(audio.toString('base64'))}),c=>c.charCodeAt(0));
      const ctx=new AudioContext(); const decoded=await ctx.decodeAudioData(bytes.buffer);
      const samples=decoded.getChannelData(0); let peak=0;
      for(const value of samples) peak=Math.max(peak,Math.abs(value));
      await ctx.close(); return {duration:decoded.duration,peak};
    })()`);
    assert.ok(decoded.duration > 2);
    assert.ok(decoded.peak > .005, `recorded audio is non-silent: ${decoded.peak}`);
    console.log('PASS: start, popup close/reopen, elapsed time, stop, preview playback, download, WebM decode, non-silent audio.');
    console.log('Downloaded audio:', audio.length, 'bytes;', decoded.duration.toFixed(2), 'seconds; peak', decoded.peak.toFixed(4));
    assert.equal(errors.length, 0, JSON.stringify(errors));
    fs.writeFileSync(path.join(artifacts, 'browser-report.json'), JSON.stringify({ browser: version.product, bytes: audio.length, decoded, errors }, null, 2));
  } catch (error) {
    fs.writeFileSync(path.join(artifacts, 'chrome-stderr.log'), browserLog);
    throw error;
  }
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) {
    try { await command('Browser.close'); } catch { browser.kill(); }
  }
  for (const request of pending.values()) clearTimeout(request.timer);
  server.close();
  // Leave the isolated profile in the system temp folder for inspection; no user profile is touched.
});
