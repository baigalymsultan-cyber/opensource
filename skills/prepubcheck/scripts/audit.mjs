#!/usr/bin/env node
// prepubcheck — pre-publication repository audit CLI (Node >= 18, zero dependencies)
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, extname, basename } from 'node:path';

const SECRET_PATTERNS = [
  { name: 'AWS access key (AKIA)', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'private RSA key block', re: /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'GitHub token (ghp_)', re: /\bghp_[A-Za-z0-9]{36,}\b/ },
  { name: 'Slack token (xoxb/xoxp)', re: /\bxox[bp]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'generic api token/key assignment', re: /\b(api[_-]?token|api[_-]?key|secret[_-]?key|access[_-]?token)\b\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i },
];

const JUNK_EXTS = new Set(['.log', '.tmp', '.bak']);
const JUNK_NAMES = new Set(['.DS_Store']);
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const HOME_RE = /(?:\/home\/[A-Za-z0-9._-]+|\/Users\/[A-Za-z0-9._-]+|C:\\Users\\[A-Za-z0-9._-]+)/;
const SKIP_DIRS = new Set(['node_modules', '.git', '.cache', 'dist', 'build']);
const TEXT_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.rb', '.go', '.rs', '.java', '.sh', '.json', '.yml', '.yaml', '.md', '.txt', '.toml', '.cfg', '.ini', '.html', '.css', '.env', '']);
const MAX_FILE_BYTES = 1024 * 1024;

function walk(dir, root, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      // exclude only the .git directory itself — .github (workflows) must still be scanned
      if (!SKIP_DIRS.has(entry.name) && entry.name !== '.git') walk(p, root, out);
    } else {
      out.push(relative(root, p));
    }
  }
  return out;
}

// Minimal .gitignore matcher for the env-file hygiene check. Covers the common
// cases: comments, blank lines, `!` negation (last match wins), basename
// patterns matching at any depth, leading-`/` anchors, trailing-`/` directory
// markers, and `*` globs. Not a full gitignore implementation — the paths we
// test are plain file paths relative to the scan root.
export function isIgnoredByGitignore(filePath, gitignoreText) {
  const segments = filePath.split('/');
  const base = segments[segments.length - 1];
  let ignored = false;
  for (const rawLine of gitignoreText.split('\n')) {
    let line = rawLine.replace(/\s+$/, '');
    if (line === '' || line.startsWith('#')) continue;
    let negate = false;
    if (line.startsWith('!')) {
      negate = true;
      line = line.slice(1);
    }
    if (line === '') continue;
    const dirOnly = line.endsWith('/');
    if (dirOnly) line = line.slice(0, -1); // a directory marker never matches a file itself
    const anchored = line.startsWith('/');
    if (anchored) line = line.slice(1);
    const re = dirOnly
      ? dirGlobRegExp(line, anchored)
      : fileGlobRegExp(line, anchored);
    if (re.test(dirOnly || anchored ? filePath : base)) ignored = !negate;
  }
  return ignored;
}

function globSegmentsToSource(pattern) {
  return pattern
    .split('/')
    .map((seg) => seg
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '\u0000')
      .replace(/\*/g, '[^/]*')
      .replace(/\u0000/g, '.*'))
    .join('/');
}

// A pattern without an unescaped `/` matches the basename at any depth.
function fileGlobRegExp(pattern, anchored) {
  const src = globSegmentsToSource(pattern);
  return new RegExp(anchored ? `^${src}$` : `(?:^|/)${src}$`);
}

// A directory pattern (trailing `/`) ignores everything inside it.
function dirGlobRegExp(pattern, anchored) {
  const src = globSegmentsToSource(pattern);
  return new RegExp(anchored ? `^${src}(/|$)` : `(?:^|/)${src}(/|$)`);
}

export function audit(root) {
  const findings = [];
  const add = (severity, file, explanation, suggestedFix) =>
    findings.push({ severity, file, explanation, suggestedFix });

  const files = walk(root, root);

  // --- secrets in file contents + personal emails/home paths ---
  for (const f of files) {
    if (!TEXT_EXTS.has(extname(f).toLowerCase())) continue;
    const p = join(root, f);
    let content;
    let size;
    try {
      size = statSync(p).size;
    } catch { continue; }
    if (size > MAX_FILE_BYTES) {
      add('info', f, 'file larger than 1MB — skipped secret scan', 'Review or trim the file; large files are not scanned for secrets');
      continue;
    }
    try {
      content = readFileSync(p, 'utf8');
    } catch { continue; }
    for (const { name, re } of SECRET_PATTERNS) {
      if (re.test(content)) add('blocker', f, `${name} found in file contents`, 'Remove the secret, rotate the credential, and add the file pattern to .gitignore');
    }
    if (/(^|\n)[A-Z0-9_]+\s*=\s*[^=\s][^\n]*(\n|$)/.test(content) && basename(f).startsWith('.env') && basename(f) !== '.env.example') {
      add('blocker', f, '.env file with real values', 'Move real values out of the repo; commit a sanitized .env.example instead');
    }
    if (f.endsWith('.env') && /\S+=\S+/.test(content)) {
      // covered above when named .env*; no-op here
    }
    let emailDone = false, homeDone = false;
    for (const line of content.split('\n')) {
      if (!emailDone && EMAIL_RE.test(line) && !/@example\.(com|org)|noreply/i.test(line)) {
        add('info', f, `possible personal email: ${line.match(EMAIL_RE)[0]}`, 'Replace with a project or team address');
        emailDone = true;
      }
      if (!homeDone && HOME_RE.test(line)) {
        add('info', f, 'absolute home directory path in source', 'Use os.homedir() or a relative path');
        homeDone = true;
      }
      if (emailDone && homeDone) break;
    }
  }

  // --- env files present but no .gitignore at all ---
  if (files.some((f) => /(^|\/)\.env(\.|$)/.test(f)) && !files.includes('.gitignore')) {
    add('warn', '.gitignore', 'env files present but no .gitignore', 'Add .gitignore with .env and node_modules entries');
  }

  // --- env-like files present but not covered by an existing .gitignore ---
  const envLikeFiles = files.filter((f) => {
    const b = basename(f);
    return b.startsWith('.env') && b !== '.env.example';
  });
  if (envLikeFiles.length > 0 && files.includes('.gitignore')) {
    let giText = null;
    try {
      giText = readFileSync(join(root, '.gitignore'), 'utf8');
    } catch { giText = null; }
    if (giText !== null) {
      const uncovered = envLikeFiles.filter((f) => !isIgnoredByGitignore(f, giText));
      if (uncovered.length > 0) {
        add('warn', '.gitignore', `env-like file(s) not ignored: ${uncovered.join(', ')}`, 'Add these .env files to .gitignore (commit a sanitized .env.example instead) — they are at risk of being pushed');
      }
    }
  }

  // --- LICENSE ---
  const license = files.find((f) => /^LICENSE/i.test(basename(f)));
  if (!license) {
    add('warn', 'LICENSE', 'no LICENSE file found', 'Add an MIT LICENSE file');
  } else {
    let text = null;
    try {
      text = readFileSync(join(root, license), 'utf8');
    } catch {
      add('warn', license, 'LICENSE file exists but could not be read', 'Make LICENSE readable and add the MIT license text');
    }
    if (text !== null && !/MIT License/i.test(text)) add('warn', license, 'LICENSE exists but is not MIT', 'Replace with the MIT license text if MIT is intended');
  }

  // --- README ---
  const readme = files.find((f) => /^readme(\.md|\.txt)?$/i.test(basename(f)));
  if (!readme) {
    add('warn', 'README.md', 'no README found', 'Add a README with Install and Usage sections');
  } else {
    let text = null;
    try {
      text = readFileSync(join(root, readme), 'utf8');
    } catch {
      add('warn', readme, 'README file exists but could not be read', 'Make README readable with Install and Usage sections');
    }
    if (text !== null && (!/^#{1,3}\s*(install(ation)?|setup)\b/im.test(text) || !/^#{1,3}\s*usage\b/im.test(text))) {
      add('warn', readme, 'README missing Install or Usage section', 'Add Install and Usage sections');
    }
  }

  // --- CI ---
  if (!existsSync(join(root, '.github', 'workflows')) ||
      readdirSync(join(root, '.github', 'workflows')).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml')).length === 0) {
    add('warn', '.github/workflows', 'no CI workflow found', 'Add a GitHub Actions workflow under .github/workflows');
  }

  // --- .gitignore when node_modules/.env present ---
  if (!files.includes('.gitignore') && (files.some((f) => f.startsWith('node_modules')) || files.some((f) => basename(f).startsWith('.env')))) {
    add('warn', '.gitignore', 'node_modules or .env present but no .gitignore', 'Add .gitignore with node_modules/ and .env');
  }

  // --- TODO/FIXME/HACK counter ---
  let todoCount = 0;
  for (const f of files) {
    if (!TEXT_EXTS.has(extname(f).toLowerCase())) continue;
    try {
      const text = readFileSync(join(root, f), 'utf8');
      todoCount += (text.match(/\b(TODO|FIXME|HACK)\b/g) || []).length;
    } catch { /* skip unreadable */ }
  }
  if (todoCount > 0) {
    add('info', '(multiple files)', `${todoCount} TODO/FIXME/HACK marker(s) found`, 'Resolve or track them before publication');
  }

  // --- junk file candidates ---
  for (const f of files) {
    if (JUNK_NAMES.has(basename(f)) || JUNK_EXTS.has(extname(f).toLowerCase())) {
      add('info', f, 'junk/build-artifact file candidate for deletion', 'Delete the file and add its pattern to .gitignore');
    }
  }

  // --- large files ---
  for (const f of files) {
    try {
      if (statSync(join(root, f)).size > MAX_FILE_BYTES) {
        add('warn', f, 'file larger than 1MB', 'Remove, compress, or move to Git LFS / external storage');
      }
    } catch { /* skip */ }
  }

  return findings;
}

function humanPrint(findings) {
  if (findings.length === 0) {
    console.log('No findings. Repository looks ready for publication.');
    return;
  }
  const w = [7, 24, 40, 40];
  const cell = (s, i) => ' ' + String(s).slice(0, w[i] - 2).padEnd(w[i] - 2) + ' ';
  console.log('|' + w.map((x) => '-'.repeat(x)).join('|') + '|');
  console.log('|' + ['severity', 'file', 'explanation', 'suggested fix'].map((s, i) => cell(s, i)).join('|') + '|');
  console.log('|' + w.map((x) => '-'.repeat(x)).join('|') + '|');
  for (const f of findings) {
    console.log('|' + [f.severity, f.file, f.explanation, f.suggestedFix].map((s, i) => cell(s, i)).join('|') + '|');
  }
  const blockers = findings.filter((f) => f.severity === 'blocker').length;
  console.log(`\n${findings.length} finding(s), ${blockers} blocker(s).`);
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const pathIdx = args.indexOf('--path');
  const root = pathIdx !== -1 ? args[pathIdx + 1] : process.cwd();
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    console.error(`prepubcheck: path not found or not a directory: ${root}`);
    process.exit(2);
  }
  const findings = audit(root);
  if (json) {
    console.log(JSON.stringify({ path: root, findings }, null, 2));
  } else {
    humanPrint(findings);
  }
  process.exitCode = findings.some((f) => f.severity === 'blocker') ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith('audit.mjs')) main();
