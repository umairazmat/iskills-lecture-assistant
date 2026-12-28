# iSkills Lecture Assistant

[![CI](https://github.com/umairazmat/iskills-lecture-assistant/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/umairazmat/iskills-lecture-assistant/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-216b4c.svg)](LICENSE)

Capture lecture audio from the current browser tab, keep listening, and save a local recording. A lightweight Chrome extension built with Manifest V3, HTML, CSS, and vanilla JavaScript.

**Independently developed by [Umair Azmat](https://github.com/umairazmat). This is not an official iSkills product and is not affiliated with, endorsed by, or sponsored by iSkills.**

## Why this project exists

Students often need to revisit an explanation without recording their microphone or keeping a browser popup open for an entire lecture. This extension provides a focused Start → Stop → Preview → Download flow. An offscreen document owns the audio session, so the student can close the popup and continue learning.

Version 1 focuses on local audio capture. Transcription, translation, subtitles, and AI notes are planned; they are **not integrated features**.

## Current features

- Start capturing the selected tab's audio only after clicking **Start Lecture Capture**.
- Continue hearing the lecture through an `AudioContext` playback route.
- Keep recording when the popup closes or another tab is selected; the original tab remains the source.
- See a green recording indicator, elapsed time, lecture source, and **REC** toolbar badge.
- Stop recording and review the duration, actual file size, filename, and local audio preview.
- Download WebM/Opus audio on request, with completion tracking and retry after cancellation/interruption.
- Confirm before discarding an undownloaded recording.
- Receive visible errors and warnings, including capture termination and memory/duration limits.

No microphone access, content scripts, all-sites permission, accounts, analytics, or automatic uploads are included.

## Screenshots

These reviewed screenshots show the actual extension with a **local synthetic calibration page**, not a real lecture or personal browser session.

| Ready to capture | Recording | Completed recording |
| --- | --- | --- |
| <img src="docs/screenshots/capture-ready.png" alt="Popup ready to capture audio from a synthetic test tab" width="240"> | <img src="docs/screenshots/capture-recording.png" alt="Popup showing recording status and elapsed time" width="240"> | <img src="docs/screenshots/capture-complete.png" alt="Completed recording with duration, audio preview, and download control" width="240"> |

## Architecture

```mermaid
flowchart LR
    Popup[Popup controls] <-->|Commands and status| Worker[MV3 service worker]
    Worker -->|Capture token| Offscreen[Offscreen audio document]
    Tab[Selected tab audio] --> Offscreen
    Offscreen --> Playback[Audible playback]
    Offscreen --> Recording[MediaRecorder / local Blob]
    Recording --> Preview[Local preview]
    Worker -->|User requests download| File[Local WebM file]
```

The service worker coordinates capture and downloads. The offscreen document owns the media stream, recorder, session state, and completed Blob URL. Closing the popup does not destroy the session; a restarted worker reads state from the offscreen document. Stop waits for the final audio chunk before preparing a download.

The original project layout is preserved:

```text
.
├── manifest.json
├── background.js
├── offscreen.html / offscreen.js
├── popup.html / popup.css / popup.js
├── icons/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── AI-INTEGRATION.md
│   ├── ROADMAP.md
│   ├── TESTING.md
│   └── screenshots/
├── tests/
├── scripts/check-repository.cjs
└── .github/
```

See [ARCHITECTURE.md](docs/ARCHITECTURE.md) for the lifecycle, state model, permissions, and trust boundaries.

## Technologies

| Area | Technology |
| --- | --- |
| Extension | Chrome Manifest V3; desktop Chrome 116+ |
| Interface | HTML, CSS, vanilla JavaScript; system fonts and local icons |
| Capture | `chrome.tabCapture`, offscreen document, audio-only `getUserMedia` |
| Audio | Web Audio `AudioContext`, `MediaRecorder`, WebM/Opus |
| Export | Blob URLs and `chrome.downloads` |
| Tests | Node.js built-in test runner and VM mocks; optional Chrome DevTools integration |
| CI | GitHub Actions |

There are no runtime or npm package dependencies. Node.js is needed for development checks, not for using the extension. There is no build step, server, or database.

## Installation

1. Open desktop **Google Chrome 116 or newer**.
2. Clone this repository, or download and extract its source ZIP:

   ```sh
   git clone https://github.com/umairazmat/iskills-lecture-assistant.git
   cd iskills-lecture-assistant
   ```

3. Visit **chrome://extensions**.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the repository folder that contains `manifest.json` directly.
7. Optionally pin **iSkills Lecture Assistant** from Chrome's extensions menu.

No `npm install` or build command is required. This repository does not claim a Chrome Web Store listing.

## Usage and first recording check

1. Open a lecture or spoken test video that you are authorized to record. Log in normally if the platform requires it.
2. Press Play and confirm the source audio is audible.
3. Open the extension on that tab and click **Start Lecture Capture**. Opening the popup alone never starts capture.
4. Confirm the green recording status, advancing timer, and continued audio playback. Close the popup, wait 10–20 seconds, and reopen it to check that the same session continues.
5. Click **Stop Recording**. Confirm the duration, file size, and preview appear.
6. Pause the source lecture while playing the preview to avoid overlapping sound. Listen to the beginning and end.
7. Click **Download recording**, choose a location, and save the `.webm` file. Wait for **Downloaded**.
8. Open the downloaded file in Chrome or a player supporting WebM/Opus. Verify that it contains the expected audio, including the final words.
9. Use **Record another lecture** to clear the previous session. A new capture still requires clicking Start; undownloaded audio requires explicit discard confirmation.

**Download before closing Chrome or reloading, disabling, or updating the extension. Unsaved audio lives in memory.** After code changes, reload the extension from `chrome://extensions` only after saving your recording.

## Testing

Use Node.js 22 or newer. The CI workflow checks Node.js 22 and 24.

```sh
npm run check        # JavaScript syntax
npm test             # Mocked browser/media lifecycle tests
npm run check:repo   # Tracked-file privacy and repository checks
```

The existing 16 lifecycle tests cover command coordination, denied capture, unsupported codecs, duplicate actions, final chunks, source termination, resource limits, worker restart recovery, discard protection, and download state handling. These tests mock browser APIs.

The optional real-Chrome integration test is:

```sh
npm run test:browser
```

It uses a new temporary browser profile, loads the actual unpacked extension, invokes its action, records a local nonmusical calibration tone, closes/reopens the popup, stops capture, plays the preview, downloads the WebM, and decodes it to check for non-silent audio. It requires a current Chrome supporting the DevTools Extensions domain. The executable defaults to Chrome's standard macOS installation; set `CHROME_BINARY` for a different installation. Chrome 116 support cannot be inferred from this newer DevTools test.

The browser test writes local `test-results/` files and leaves its temporary profile for inspection. Review or preserve previous generated results before rerunning it. Its download override does not exercise the native Save As dialog. Physical speaker audibility, long sessions, and platform-specific behavior still require manual checks.

GitHub Actions runs syntax, mocked tests, and repository checks. It does not run the optional browser test or upload generated recordings/test artifacts. See the [original validation record](docs/TESTING.md) and [portfolio validation](docs/PORTFOLIO-VALIDATION.md) for what actually ran.

## Privacy and permissions

The extension has no network processing path. Recordings and source metadata remain in the offscreen document's memory until discarded or downloaded. Its CSP blocks network connections with `connect-src 'none'`. There are no embedded API keys, remote scripts, analytics, or automatic AI requests.

| Permission | Reason |
| --- | --- |
| `activeTab` | Access the tab after the student invokes the extension |
| `tabCapture` | Obtain explicitly requested tab audio |
| `offscreen` | Keep recording and playback independent of popup lifetime |
| `downloads` | Save recordings and track completion/interruption |

Private recordings, notes, transcripts, models, `.env` files, credentials, temporary files, and unreviewed test outputs must stay local. `.gitignore` excludes these categories, including `lecture-output/` and `test-results/`. `npm run check:repo` checks the Git index for prohibited paths and recognizable secret/path patterns; manual review is still necessary. Ignore rules do not untrack files that were already committed.

See [SECURITY.md](SECURITY.md) for reporting vulnerabilities privately.

## Limitations

- One recording session at a time; no persistent library, crash recovery, pause/resume, or background autosave.
- Approximately **128 MB or three hours** per recording. The final chunk can slightly exceed the byte threshold.
- Closing Chrome, extension reload/update, process termination, memory pressure, or OS sleep can interrupt capture or lose unsaved audio.
- Paused or silent source audio remains silent; the extension does not detect speech or silence.
- WebM duration metadata may be missing, so a player can show an unknown duration even when audio plays. The popup shows measured session duration.
- Internal Chrome pages, extension pages, and local file URLs are rejected. Incognito is disabled.
- Protected media can fail or record silence. No DRM, login, or platform restrictions are bypassed.
- Real iSkills/platform compatibility and minimum-version support need further manual validation. A successful calibration test is not a compatibility guarantee.
- No integrated transcription, translations, subtitle generation, or AI lecture notes.

## Roadmap

Next priorities are longer-session/platform testing and recording reliability. Future options include local recovery/persistence, explicitly consented transcription, mixed Urdu/English transcripts, English/Urdu translation, subtitles, and structured notes. They are proposals, not shipped functionality.

See [ROADMAP.md](docs/ROADMAP.md) and the preserved [AI-INTEGRATION.md](docs/AI-INTEGRATION.md). No model, Whisper runtime, AI provider, or backend is bundled with this extension.

## Contributing

Keep `main` stable and use `feature/*`, `fix/*`, or `docs/*` branches for actual work. Use Conventional Commits and semantic versioning. See [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md), and the issue/PR templates.

## License and author

Original code and documentation are licensed under the [MIT License](LICENSE). Copyright (c) 2026 **Umair Azmat**. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the asset review and trademark boundaries. The code license does not grant rights to third-party lecture recordings or course material.

Created and maintained by **[Umair Azmat](https://github.com/umairazmat)** · [Repository](https://github.com/umairazmat/iskills-lecture-assistant).
