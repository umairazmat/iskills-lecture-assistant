# Architecture

The project keeps its original flat Manifest V3 layout. There is no framework, server, database, content script, build step, or runtime dependency.

## Components and data flow

```mermaid
flowchart LR
    Student[Student clicks Start] --> Popup[popup.html / popup.js]
    Popup <-->|Commands and status| Worker[background.js\nMV3 service worker]
    Worker -->|Tab capture token| Offscreen[offscreen.html / offscreen.js]
    Tab[Selected browser tab] -->|Audio-only MediaStream| Offscreen
    Offscreen --> Playback[AudioContext\nSpeakers / headphones]
    Offscreen --> Recorder[MediaRecorder\nWebM / Opus chunks]
    Recorder --> Blob[Local completed Blob]
    Blob --> Preview[Popup audio preview]
    Popup -->|Student clicks Download| Worker
    Worker --> Downloads[Chrome downloads API\nLocal file]
```

`manifest.json` sets Chrome 116 as the minimum because the service-worker-to-offscreen tab capture flow requires it. The optional browser automation uses newer DevTools capabilities and has its own current-Chrome requirement.

| Component | Responsibility |
| --- | --- |
| `popup.html`, `popup.css`, `popup.js` | Controls, current source, status, timer, errors, preview, download, and discard confirmation |
| `background.js` | Validates the active tab, creates the offscreen document, obtains capture tokens, coordinates commands, updates the badge, and handles downloads |
| `offscreen.html`, `offscreen.js` | Owns the stream, playback route, MediaRecorder, chunks, completed Blob URL, and authoritative session state |
| `icons/` | Local extension icons; no external image requests |
| `tests/` | Mocked browser/media lifecycle tests and an optional real-Chrome smoke test |

## Capture lifecycle

1. Opening the popup only queries status. The Start button sends a `START` command to the service worker.
2. The worker rejects an existing active/completed session and rejects non-HTTP(S) tabs. It creates the offscreen document with the `USER_MEDIA` and `BLOBS` reasons before obtaining a short-lived `tabCapture.getMediaStreamId` token.
3. The offscreen document consumes the token with audio-only `getUserMedia`. No microphone or video source is requested.
4. Because tab capture suppresses the tab's normal output, an `AudioContext` routes the captured stream to the audio destination once. The recorder requests WebM/Opus and 128 kbps; Chrome determines the actual encoding bitrate.
5. MediaRecorder requests chunks every second. The session lives in the offscreen document, so closing the popup does not end recording. A restarted worker queries that document to recover status.
6. Stop waits for the final `dataavailable`/`stop` sequence before building the completed Blob. Tracks and audio resources are released. Empty output becomes a visible error.
7. The popup can preview the local Blob URL. Only a Download click invokes Chrome's downloads API with Save As. Chrome's actual completion state is tracked; a canceled/interrupted download leaves the audio available for retry.
8. Discard revokes the Blob URL and closes the offscreen document. The UI requires confirmation before discarding an undownloaded session. A new session still requires another explicit Start click.

## Session state

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> starting: Start
    starting --> recording: Stream and recorder ready
    starting --> error: Capture fails
    recording --> stopping: Stop, source ends, or safety limit
    stopping --> ready: Nonempty completed Blob
    stopping --> error: Empty output or finalization failure
    ready --> ready: Preview or download
    ready --> idle: Discard
    error --> starting: Retry Start
```

The offscreen document is the source of truth. Worker-local variables only serialize commands and offscreen creation. The popup polls status once per second while open; it does not own the recording or keep the service worker alive with a background polling loop. Download status is separate from capture state.

The current safety limits are approximately 128 MB of encoded chunks or three hours. The final chunk may put output slightly above the byte threshold. Source termination or recorder errors attempt to preserve available audio and show a warning. These paths do not provide crash recovery.

## Permissions and trust boundaries

| Permission | Purpose |
| --- | --- |
| `activeTab` | Access the selected tab following extension invocation |
| `tabCapture` | Obtain its requested audio stream |
| `offscreen` | Keep media handling alive independently of the popup |
| `downloads` | Save audio and track completion/interruption |

Messages check the extension sender and intended popup/worker/offscreen context. User-visible page titles and errors are rendered as text. The manifest contains no host permissions or content scripts and disables incognito support. Its CSP blocks network connections and remote scripts.

## Storage, privacy, and limitations

There is no persistent audio library or database. Audio chunks and the completed Blob stay in the offscreen document's memory until discarded or the document is destroyed. Downloaded files are under the student's control. Chrome shutdown, extension reload/update, crashes, and memory pressure can lose unsaved audio.

`lecture-output/`, `test-results/`, local models, recordings, credentials, and machine-specific files are excluded from version control. Only separately reviewed synthetic UI screenshots belong in `docs/screenshots/`.

## Extension points

The completed Blob in `offscreen.js` is a future integration boundary. No AI provider or local Whisper bridge is currently wired into the extension. Any future processing needs its own consent, credential, error, and retention design. See [AI integration](AI-INTEGRATION.md) and [the roadmap](ROADMAP.md).
