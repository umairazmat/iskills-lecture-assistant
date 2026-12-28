# iSkills Lecture Assistant

A lightweight Chrome extension for recording lecture audio from the current tab. Built with Manifest V3, HTML, CSS, and vanilla JavaScript. No build step, runtime dependencies, servers, or API keys.

## Install and test in Chrome

1. Open **Google Chrome 116 or newer** on your computer.
2. Visit **chrome://extensions**.
3. Turn on **Developer mode** in the top right.
4. Click **Load unpacked**.
5. Select the repository folder containing `manifest.json` directly.
6. Open a test video on an ordinary HTTPS website, such as an accessible iSkills lecture or a video you have permission to record. Log in normally if required. Press Play and verify you can hear it. For the first check, choose spoken content with no background music.
7. Click Chrome's extensions puzzle icon, optionally pin **iSkills Lecture Assistant**, then click the extension. Click **Start Lecture Capture**. Opening the popup alone never starts recording.
8. Check that the green **Recording** indicator appears, the elapsed time advances, and the lecture remains audible without an echo. Close the popup, let the lecture play for 10–20 seconds, and reopen it. The same recording and timer should still be active. The toolbar badge shows **REC** throughout recording.
9. Click **Stop Recording**. Check that the completed duration, file size, filename, and audio preview appear. Press Play in the preview and listen to the beginning and end of the recording. Pause the source lecture while listening to the preview to avoid overlapping sound.
10. Click **Download recording**, choose a location, and save the `.webm` file. Wait for **Downloaded**. Check the file exists and has a nonzero size, then open it in Chrome or a player supporting WebM/Opus. Verify the speech matches the captured lecture, including its final words. The elapsed time in the extension records the session length; a player may show an unknown duration because MediaRecorder does not always write seekable WebM duration metadata.
11. Click **Record another lecture** to clear the saved session and return to Start. Starting another session still requires clicking **Start Lecture Capture**. Unsaved sessions require an explicit discard confirmation.

After code changes, return to `chrome://extensions` and click the extension's reload button. Download any audio first: reloading destroys the in-memory recording.

## What version 1 does

- Captures only the active tab's audio following a Start click; never uses a microphone or records video.
- Keeps audio playing by routing the captured stream through an `AudioContext`.
- Records WebM/Opus with `MediaRecorder`, requesting 128 kbps (Chrome may choose a different actual bitrate).
- Continues when the popup closes or another browser tab is selected; the original source tab remains the source.
- Shows recording state, elapsed time, completed duration, actual file size, and a local audio preview.
- Downloads only when requested, with a Save As dialog, completion tracking, and retry after cancellation/interruption.
- Finalizes available audio if Chrome ends the capture or the source tab closes.
- Stops at approximately 128 MB or 3 hours to bound in-memory resource use. Final chunks can put the file slightly above the byte threshold. The popup explains when a safety limit is reached.

## Privacy and limits

The recording stays in memory in an offscreen extension document until downloaded or discarded. No audio is uploaded, and the extension's content security policy blocks network connections. There are no host permissions, content scripts, analytics, AI requests, or API keys.

**Download before closing Chrome, disabling/reloading/updating the extension, or restarting your computer.** Version 1 has no crash recovery or persistent recording library. Chrome or OS memory pressure can also interrupt a session. Paused/silent source audio remains silent in the recording; the timer measures recording time rather than spoken time. Sleep may suspend capture. Stop and download before putting the computer to sleep.

Only one session is supported at a time. Desktop Chrome is required; incognito is intentionally disabled. Internal Chrome pages, extension pages, and local file URLs are rejected. Protected/DRM media may fail or produce silence; there is no access-control bypass. Use only content you are authorized to record, and check playback before relying on a recording.

The extension handles capture failures with visible messages. An entirely silent tab can still produce a valid nonempty audio file; version 1 does not analyze audio for speech or silence.

## Files and architecture

| File | Purpose |
| --- | --- |
| `manifest.json` | MV3 configuration; Chrome 116 minimum; four API permissions |
| `background.js` | Validates the active tab, obtains its capture token, coordinates the offscreen document, updates the toolbar badge, and handles downloads |
| `offscreen.html`, `offscreen.js` | Owns the stream, playback routing, MediaRecorder, session state, and completed Blob URL |
| `popup.html`, `popup.css`, `popup.js` | Accessible popup, Start/Stop, duration, preview, download, and discard confirmation |
| `icons/icon-{16,32,48,128}.png` | Original local book icons |
| `docs/AI-INTEGRATION.md` | Future provider boundary and consent/credential considerations; no AI implementation |
| `tests/*.test.cjs` | Dependency-free lifecycle and permission tests with mocked browser/media APIs |
| `tests/browser-smoke.cjs` | Optional real-Chrome test using an isolated profile and local calibration audio |
| `package.json`, `.gitignore` | Development commands and exclusions; no npm install required |

The popup sends commands to the service worker. The service worker creates an offscreen document before requesting a short-lived tab capture token. The offscreen document consumes it with audio-only `getUserMedia`, plays the stream back, and records it. The offscreen document owns the session so popup closure and service-worker suspension do not reset it. Stop waits for the final `dataavailable` event before constructing the Blob. The service worker asks Chrome to download that Blob URL only after a Download click. Discard revokes the URL and closes the offscreen document.

Chrome 116 introduced the service-worker-to-offscreen capture flow used here: [Chrome recording guidance](https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture). Offscreen documents use runtime messages for extension API access: [Offscreen API](https://developer.chrome.com/docs/extensions/reference/api/offscreen).

### Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Access the selected lecture tab after invoking the extension, without all-sites access |
| `tabCapture` | Obtain the explicitly requested tab audio stream |
| `offscreen` | Keep recording and audio playback running after the popup closes |
| `downloads` | Save the recording and report actual completion/interruption |

## Development checks

With Node.js installed:

```sh
npm run check
npm test
```

These tests exercise session transitions, duplicate starts/stops, final chunks, playback routing calls, denied capture, unsupported codecs, empty output, source termination, resource limits, discard protection, worker restarts, and download completion/cancellation. They mock browser APIs; they do not establish actual Chrome audio behavior.

For the optional integration test on macOS with a current Chrome supporting the DevTools Extensions domain:

```sh
npm run test:browser
```

It launches a separate headless Chrome profile in the system temp directory, loads this unpacked extension, invokes its real action, and captures a local nonmusical calibration tone. It closes/reopens the popup, stops recording, plays the preview, downloads the WebM into the temporary profile, and decodes its bytes to verify non-silent audio. DevTools approves downloads to the temporary test folder so this automated check does not test the native Save As dialog. The test does not bypass tabCapture's user invocation requirement. Screenshots and a successful run report are written to ignored `test-results/`. Set `CHROME_BINARY` to override the browser executable. The isolated temp profile is left available for inspection.

Real lecture playback, speaker audibility, permissions UI, and platform-specific behavior still need the manual checks above. See `docs/TESTING.md` for the recorded validation results.

## Next development step

Validate spoken Urdu/English lectures manually on iSkills and another learning platform, including a longer session. Then add a single explicit, consent-based transcription provider. Preserve original transcript timestamps and language before implementing English/Urdu translation, explanations, subtitles, and structured notes. See `docs/AI-INTEGRATION.md`.
