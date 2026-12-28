// Check the Git index: this is the content a commit would publish, not private local files.
const { execFileSync } = require('node:child_process');

const git = (...args) => execFileSync('git', args, { maxBuffer: 10 * 1024 * 1024 });
let files;
try {
  files = git('ls-files', '--cached', '-z').toString().split('\0').filter(Boolean);
} catch {
  console.error('Run this check from an initialized Git repository after staging the intended public files.');
  process.exit(1);
}
if (!files.length) {
  console.error('No indexed files to review. Stage explicit public paths first.');
  process.exit(1);
}

const problems = [];
const privateDirectory = /(^|\/)(lecture-output|test-results|recordings|transcripts|personal-notes|private|models|whisper-models|node_modules|tmp|temp|\.cache|\.aws|\.ssh|\.config|\.codex|\.agents|\.vscode)(\/|$)/i;
const privateExtension = /\.(webm|wav|mp3|mp4|m4a|aac|ogg|opus|flac|aiff|mov|mkv|srt|vtt|bin|gguf|safetensors|onnx|pt|pth|mlmodel|pem|key|p12|pfx|log|tmp|temp|swp|swo)$/i;
const privateName = /(^|\/)(\.env[^/]*|credentials[^/]*\.json|[^/]*service-account[^/]*\.json|ggml-[^/]*|gguf-[^/]*)$/i;
const personalPath = /(?:\/Users\/[^/\s<>]+\/|\/home\/[^/\s<>]+\/|[A-Za-z]:\\Users\\[^\\\s<>]+\\)/;
const secretPatterns = [
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{30,}/,
  /AKIA[0-9A-Z]{16}/,
  /sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}/,
  /AIza[0-9A-Za-z_-]{35}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];
for (const filename of files) {
  if (privateDirectory.test(filename) || privateExtension.test(filename) || privateName.test(filename)) {
    problems.push(`${filename}: prohibited private/generated file category`);
    continue;
  }
  const content = git('show', `:${filename}`);
  if (content.includes(0)) continue; // Reviewed PNG assets are binary.
  const text = content.toString('utf8');
  if (personalPath.test(text)) problems.push(`${filename}: personal computer path`);
  if (secretPatterns.some((pattern) => pattern.test(text))) problems.push(`${filename}: recognizable credential or private-key pattern`);
}

const probes = [
  'lecture-output/private.md', 'test-results/private.png', 'recordings/private.webm',
  'transcripts/private.txt', 'models/ggml-small.bin', '.env', '.env.production',
  '.aws/credentials', 'tmp/private.txt', 'private-audio.wav', 'private-subtitles.srt',
];
const ignored = new Set(execFileSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], {
  input: probes.join('\0') + '\0', encoding: 'utf8',
}).split('\0').filter(Boolean));
for (const probe of probes) if (!ignored.has(probe)) problems.push(`${probe}: representative private path is not ignored`);

const pkg = JSON.parse(git('show', ':package.json'));
const manifest = JSON.parse(git('show', ':manifest.json'));
if (pkg.version !== manifest.version) problems.push('Manifest and package versions differ');
if (pkg.license !== 'MIT' || pkg.author?.name !== 'Umair Azmat') problems.push('Package author/license metadata is inconsistent');
for (const required of ['README.md', 'LICENSE', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/ARCHITECTURE.md', 'docs/ROADMAP.md', 'docs/AI-INTEGRATION.md', 'docs/TESTING.md']) {
  if (!files.includes(required)) problems.push(`${required}: required public documentation is not indexed`);
}

if (problems.length) {
  // Report categories and filenames only; never print a detected credential value.
  console.error('Repository check failed:\n' + problems.map((problem) => `- ${problem}`).join('\n'));
  process.exit(1);
}
console.log(`Repository check passed: ${files.length} indexed files reviewed; ${probes.length} private-path exclusions verified.`);
console.log(`Project metadata: ${pkg.author.name}; MIT; version ${pkg.version}.`);
