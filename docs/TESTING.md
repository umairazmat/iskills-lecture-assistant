# Validation record

Validated on December 28, 2026 (Asia/Karachi).

## Passed

- `npm run check`: JavaScript syntax checks for the service worker, offscreen recorder, and popup.
- `npm test`: all 16 tests passed. Browser/media APIs are mocked in these tests. Coverage includes explicit-start coordination, worker restart recovery, duplicate starts/stops, capture denial, unsupported codecs, empty output, final-chunk retention, source-tab closure, resource limits, discard protection, message sender restrictions, and download completion/cancellation/interruption.
- `npm run test:browser`: passed in **Google Chrome 159.0.8154.113** on macOS, using an isolated headless profile and an HTTP page served only on loopback.

The real-browser check loaded the actual unpacked extension and invoked its Chrome action through the DevTools Extensions API. It clicked Start in the real popup, recorded local calibration audio, closed and reopened the popup, verified the recording continued, clicked Stop, played the preview, and downloaded a WebM file. Chrome decoded the downloaded bytes successfully: **58,821 bytes**, about **3.66 seconds**, nonzero sample peak approximately **0.0412**. No runtime exceptions were reported in the attached page/popup contexts.

Screenshots were inspected during development. This caught a popup width issue that was corrected before the final passing run. The popup uses a 392-pixel width. Chrome can constrain its visible height on smaller displays; content remains scrollable and the automation scrolls controls into view. The test writes screenshots and `browser-report.json` into the ignored `test-results/` directory.

## Still requires manual validation

- Actual iSkills lecture playback and at least one other learning platform, with the student's normal signed-in session.
- Physical speaker/headphone audibility and absence of echo while recording. Automated tests verified the playback route and non-silent recorded audio; no person listened to the speakers during headless testing.
- The native Save As dialog, cancellation, disk-full behavior, and OS download policies. The real-browser test directs downloads to its isolated temporary folder; cancellation/interruption paths were exercised with mocks.
- Longer lectures, real-world memory use, browser/OS sleep, and minimum supported Chrome 116. The 128 MB / 3-hour stop paths were exercised with mocks, not a multi-hour recording.
- Source-tab closure, worker suspension/restart, and simultaneous capture by another extension in real Chrome. Their state/error paths were covered by the mocked tests.
- Mixed Urdu/English speech quality and playback in external media players. The test signal was a nonmusical calibration tone, not an actual lecture.

## Known version 1 limits

- Unsaved audio is held in memory. Browser shutdown, extension reload/update, crashes, and process termination can lose it. Download before closing Chrome or reloading the extension.
- A nonempty WebM can contain silence; speech/silence detection is not implemented.
- MediaRecorder WebM output may not include seekable duration metadata. The extension displays the measured session duration; some players may show an unknown duration while still playing the audio.
- AI transcription, translations, subtitles, explanations, and notes are future work. No placeholder AI output or network integration is present.
