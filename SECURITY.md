# Security policy

iSkills Lecture Assistant is an independent project maintained by [Umair Azmat](https://github.com/umairazmat).

## Supported code

Security fixes target the latest code on `main`. The current extension version is 1.0.0; no long-term support commitment is made for older snapshots.

## Report privately

Do not post credentials, recordings, transcripts, private page titles, browser profiles, or exploitable details in a public issue.

Use the repository's **Security → Report a vulnerability** option if it is available. Otherwise, use the private contact information provided on the [maintainer's GitHub profile](https://github.com/umairazmat). Do not open a public issue containing the vulnerability while arranging private contact.

Include the affected version, Chrome/OS versions, a minimal reproduction using synthetic content, expected impact, and any proposed mitigation. Redact usernames, local paths, tokens, and unrelated tabs. There is no guaranteed response-time SLA or paid bug bounty.

## Security boundaries

- Capture begins only after an explicit user action and is limited to the selected tab's audio.
- The microphone and camera are not used; no content script or all-sites permission is declared.
- Offscreen commands and popup messages are restricted to the intended extension contexts.
- Audio and recording metadata are held locally. The extension declares `connect-src 'none'` and has no upload or AI API integration.
- Downloads require a separate user action. Unsaved recordings are not persistent and can be lost if Chrome or the extension stops.
- The extension does not bypass DRM, authentication, site permissions, or platform access controls.

These are design and implementation boundaries, not a claim of a formal security audit. See [the architecture](docs/ARCHITECTURE.md) and [the validation record](docs/TESTING.md) for scope and limits.
