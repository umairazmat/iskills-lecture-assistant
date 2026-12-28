# Future AI integration

Version 1 implements local audio capture only. No transcription, translation, subtitles, notes, API requests, or API keys are included.

The integration boundary is the completed `Blob` created in `offscreen.js` → `finish()`. Its metadata includes MIME type, byte size, recording duration, and filename. Recording and AI processing should remain independent: capture must keep working even when a future provider is unavailable.

For a subsequent release:

1. Add an explicit action after recording, with a clear explanation of which audio will be sent, to which provider, and for what purpose. Never process or upload automatically.
2. Define a small provider contract only when implementing the first provider: completed audio plus selected language → timestamped transcript segments. Keep original Urdu/English text distinct from translated text.
3. Use that transcript for English translation, Urdu translation and explanation, structured notes, key concepts, practical tasks, and SRT/VTT exports. Preserve original timestamps and mark generated explanations clearly.
4. Evaluate Google Gemini and OpenAI transcription against actual mixed Urdu/English lecture samples. API limits may require user-approved chunking. Test quality, latency, size limits, and provider retention terms before choosing a default.
5. Keep long-lived provider secrets out of distributed extension files. Decide on a secure credential/authentication model before enabling cloud requests. The current CSP deliberately blocks all network connections; change it only for explicitly selected provider endpoints in a future release.
6. A local Whisper path would require an explicitly installed local runtime/native companion or a separately evaluated on-device model. Do not represent local Whisper as available until it is implemented and tested.

No provider abstraction, backend, or dependency is necessary for the current release.
