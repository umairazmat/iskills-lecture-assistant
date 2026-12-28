# Contributing

Thank you for helping improve iSkills Lecture Assistant, an independent project by [Umair Azmat](https://github.com/umairazmat).

## Start with a focused issue

Use the bug or feature template. Describe the student-facing problem, expected behavior, and a minimal reproduction. Use a synthetic test page or content you may share. Never attach real lecture recordings, transcripts, personal notes, account details, API keys, browser profiles, or screenshots containing private tabs.

For security issues, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Local setup

1. Fork the repository and clone your fork.
2. Install Node.js 22 or newer for development checks. Chrome 116 or newer is required for the extension. The optional browser test needs a current Chrome with the DevTools Extensions API.
3. Load the repository folder using **Load unpacked** at `chrome://extensions`.
4. Run `npm run check`, `npm test`, and `npm run check:repo`. No `npm install` or build step is needed.

## Branches and commits

Keep `main` stable. Create a branch only when doing actual work:

```sh
git switch main
git pull --ff-only
git switch -c docs/clarify-installation
```

Use `feature/` for features, `fix/` for fixes, and `docs/` for documentation. Use [Conventional Commits](https://www.conventionalcommits.org/), for example:

```text
feat: add recording export option
fix: handle interrupted downloads
docs: clarify unpacked installation
test: cover source-tab termination
ci: update test workflow
```

Verify your author identity with `git var GIT_AUTHOR_IDENT` before committing. Use the identity associated with your GitHub account. Never force push shared branches or rewrite existing project history.

## Implementation expectations

- Preserve the current popup → service worker → offscreen document architecture unless an issue explains why it must change.
- Keep runtime code in vanilla JavaScript, HTML, and CSS. Avoid dependencies and abstractions that the task does not need.
- Capture must require an explicit Start action. Recordings must remain local unless the student separately consents to a specific future processing operation.
- Keep permissions narrow and preserve the audible playback route and final audio chunk.
- Maintain accessible labels, keyboard focus, visible errors, and reduced-motion support.
- Update documentation when behavior changes. Clearly distinguish implemented features from plans.

## Verify your change

```sh
npm run check
npm test
npm run check:repo
```

For recording or popup behavior changes, run the manual Chrome checks in the README. On a supported local Chrome installation, also run `npm run test:browser`. It uses a separate temporary profile and synthetic calibration audio. The default executable is Chrome's standard macOS application path; set `CHROME_BINARY` for another installation. Do not commit its generated `test-results/` output.

The browser test and mocked tests cover different behavior; passing either is not proof of compatibility with every learning platform. Report exactly which checks ran and any limitations.

Before pushing, stage explicit paths, review `git diff --cached`, run `npm run check:repo`, and check `git status --short --ignored`. Ignore rules do not remove already tracked files. If private material was accidentally staged, unstage it while keeping the local copy. If it was already published, stop publishing and contact the maintainer; do not independently rewrite history.

## Versioning and pull requests

Use semantic versioning. Runtime patch fixes increment the patch version, backward-compatible features increment the minor version, and breaking changes increment the major version. Keep `manifest.json` and `package.json` synchronized and update `CHANGELOG.md` when preparing a release. Documentation-only work can remain under **Unreleased** without changing the extension version.

Open a focused PR against `main`, explain the resulting behavior, and list actual validation. Include UI screenshots only after reviewing them for private content. Contribution of original work is under this project's MIT License; preserve any required third-party notices.
