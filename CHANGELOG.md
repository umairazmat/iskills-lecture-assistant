# Changelog

Changes follow [Semantic Versioning](https://semver.org/). Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).

## Unreleased

### Documentation and maintenance

- Added project identity, independent-project disclosure, MIT licensing, and an asset inventory.
- Expanded installation, privacy, architecture, contribution, security, and roadmap documentation.
- Added reviewed screenshots using synthetic test content.
- Added repository privacy checks, GitHub Actions, and issue/PR templates.
- Preserved the existing recording implementation and its file layout.

## 1.0.0 — 2026-12-28

Initial project version. This entry describes the existing implementation; it does not claim a published Chrome Web Store listing or a GitHub release.

### Implemented

- Manifest V3 service worker and offscreen document for explicit tab audio capture.
- Audible playback while recording, recording status, elapsed time, and toolbar badge.
- WebM/Opus recording with local preview, completed duration, and file size.
- User-requested downloads, completion tracking, retry, and discard protection.
- Capture error handling, source termination handling, and memory/duration safety limits.
- Sixteen mocked lifecycle tests and an optional real-Chrome integration test.

### Known limits

- One in-memory session; no crash recovery or persistent library.
- No integrated transcription, translation, subtitles, or AI notes.
- Manual validation remains necessary for real learning platforms and long recordings.
