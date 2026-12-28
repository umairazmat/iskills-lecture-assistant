# Portfolio validation

Recorded on December 28, 2026. This supplements the preserved [original validation record](TESTING.md).

## Local results

- `npm run check` passed during the audit.
- `npm test` passed all 16 existing mocked lifecycle tests during the audit.
- A fresh integration run used the existing browser smoke-test flow with an isolated temporary profile and a local synthetic calibration page. The test harness copy wrote to a separate temporary output folder so existing `test-results/` files were preserved.
- Actual tab capture, popup close/reopen, elapsed status, stop/finalization, preview playback, download, WebM decoding, and non-silent audio passed in **Chrome/159.0.8154.113**.
- The decoded synthetic recording was **61,719 bytes**, approximately **3.84 seconds**, with a nonzero peak of approximately **0.0432**. No runtime exceptions were reported in attached page/popup contexts.

## Reviewed screenshots

The three images in `screenshots/` were inspected before copying into the public documentation. They contain only the project's UI, a loopback test source, and a generated calibration recording. They contain no student lecture, transcript, notes, account information, or personal machine path.

Chrome's native popup can be height-constrained on small displays. For complete documentation images, the same extension page was captured in a background extension tab against the real session state. Production files and recording behavior were unchanged.

## Integrity and publication checks

Integrity comparison passed for all seven runtime files, the two preserved documentation files, and all 30 existing private lecture/test output files. The original app and private files were unchanged. Relative documentation and image links resolved.

The final local syntax check and all 16 lifecycle tests passed. `npm run check:repo` passed against 37 indexed public files and verified 11 representative private-path exclusions. Separate temporary-index tests confirmed that it rejects a private output path, a synthetic personal path, and a dummy credential without printing the matched value. These tests did not stage real private data or modify the actual Git index.

GitHub Actions runs syntax checks, the lifecycle tests, and the repository guard on Node.js 22 and 24. See the [live workflow](https://github.com/umairazmat/iskills-lecture-assistant/actions/workflows/ci.yml) for remote execution status; local results do not imply a remote CI pass.

## Limits

This was a synthetic audio test, not a real-platform compatibility certification. Physical audibility, the native Save As dialog, long sessions, minimum Chrome 116, and actual learning-platform playback still need the manual validation described in [TESTING.md](TESTING.md). No AI transcription or translation feature was implemented or tested as part of the extension.
