# Roadmap

This is a plan, not a list of shipped capabilities or promised delivery dates. The current version is a local audio recorder.

## Implemented in 1.0.0

- Explicit Start/Stop capture of the selected tab's audio.
- Audible playback, status, elapsed time, and toolbar badge.
- Recording independent of popup lifetime.
- Local WebM preview and user-requested download.
- Duration, file size, errors, warnings, and discard protection.
- Resource limits, mocked lifecycle tests, and a real-Chrome smoke test.

## Near-term validation and reliability

- Validate longer authorized lectures on iSkills and another learning platform.
- Check speaker/headphone audibility, Save As behavior, source-tab termination, and service-worker suspension manually.
- Test minimum-supported Chrome and different desktop environments.
- Improve recovery and diagnostics only where real testing demonstrates a need.
- Evaluate incremental local saving or a persistent recording library before committing to a storage design. These are not present in version 1.

## Future transcription and learning tools

- Evaluate mixed Urdu/English recognition accuracy against authorized test recordings.
- Investigate an explicitly installed local Whisper companion or a separately evaluated on-device option.
- Evaluate an optional cloud provider only with a deliberate per-recording consent flow and a secure credential model.
- Preserve original-language transcript segments and timestamps before adding translations.
- Add English translation, Urdu translation/explanation, subtitle export, lecture notes, key concepts, and practical tasks only after transcription is reliable.
- Separate generated explanations from quoted lecture content and provide review/export controls.

No API keys, model downloads, inference runtime, AI placeholders, or backend are bundled with the extension. Local command-line processing performed separately is not an integrated extension feature. See [AI-INTEGRATION.md](AI-INTEGRATION.md) for design considerations.

## Release policy

Keep `main` stable, use focused working branches, and record changes in [CHANGELOG.md](../CHANGELOG.md). Use semantic versions, keep manifest/package versions aligned, and distinguish an implemented feature from a validated release claim.
