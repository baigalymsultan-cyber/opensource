import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { audit, isIgnoredByGitignore } from '../scripts/audit.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('detects AWS AKIA key as blocker', () => {
  const f = audit(FIX).filter((x) => x.file === 'aws-key.txt');
  assert.ok(f.some((x) => x.severity === 'blocker' && /AWS/i.test(x.explanation)));
});

test('detects private RSA key block as blocker', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-'));
  writeFileSync(join(dir, 'id_rsa.pub.txt'), '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----\n');
  assert.ok(audit(dir).some((x) => x.severity === 'blocker' && /RSA/i.test(x.explanation)));
});

test('flags .env with real values as blocker', () => {
  const f = audit(FIX).filter((x) => x.file === '.env');
  assert.ok(f.some((x) => x.severity === 'blocker' && /\.env/i.test(x.explanation)));
});

test('does not flag .env.example', () => {
  assert.ok(!audit(FIX).some((x) => x.file === '.env.example'));
});

test('clean file produces no secret blocker', () => {
  assert.ok(!audit(FIX).some((x) => x.file === 'clean.js' && x.severity === 'blocker'));
});

test('MIT license present produces no license warning', () => {
  assert.ok(!audit(FIX).some((x) => /LICENSE/i.test(x.file) && /no LICENSE/i.test(x.explanation)));
});

test('README with Install and Usage sections produces no readme warning', () => {
  assert.ok(!audit(FIX).some((x) => x.file === 'README.md'));
});

test('CI workflow present produces no CI warning', () => {
  assert.ok(!audit(FIX).some((x) => x.file === '.github/workflows'));
});

test('counts TODO/FIXME/HACK markers', () => {
  const f = audit(FIX).find((x) => x.explanation && /TODO\/FIXME\/HACK/.test(x.explanation));
  assert.ok(f, 'expected marker finding');
  assert.match(f.explanation, /3 TODO\/FIXME\/HACK/);
});

test('flags junk file candidates', () => {
  const files = audit(FIX).filter((x) => /junk/i.test(x.explanation)).map((x) => x.file);
  for (const j of ['debug.log', 'temp.tmp', 'old.bak', '.DS_Store']) assert.ok(files.includes(j), `missing ${j}`);
});

test('flags files larger than 1MB as warn', () => {
  assert.ok(audit(FIX).some((x) => x.file === 'big.bin' && x.severity === 'warn' && /1MB/.test(x.explanation)));
});

test('flags personal email and home path as info', () => {
  const f = audit(FIX).filter((x) => x.file === 'contact.md');
  assert.ok(f.some((x) => /email/i.test(x.explanation) && x.severity === 'info'));
  assert.ok(f.some((x) => /home directory/i.test(x.explanation) && x.severity === 'info'));
});

test('skips node_modules contents', () => {
  assert.ok(!audit(FIX).some((x) => x.file.startsWith('node_modules')));
});

test('findings all carry severity, file, explanation, suggestedFix', () => {
  for (const x of audit(FIX)) {
    assert.ok(['blocker', 'warn', 'info'].includes(x.severity));
    assert.ok(typeof x.file === 'string' && x.file.length > 0);
    assert.ok(typeof x.explanation === 'string' && x.explanation.length > 0);
    assert.ok(typeof x.suggestedFix === 'string' && x.suggestedFix.length > 0);
  }
});

// --- regression tests for blocker fixes ---

test('regression: .env without trailing newline is still detected', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-env-'));
  // no trailing newline after the value
  writeFileSync(join(dir, '.env'), 'DB_PASS=supersecret\nAPI_KEY=tok_123');
  const f = audit(dir).filter((x) => x.file === '.env');
  assert.ok(f.some((x) => x.severity === 'blocker' && /[.]env/i.test(x.explanation)), 'expected .env blocker for content without trailing newline');
});

test('regression: unreadable LICENSE produces a graceful warning, not a crash', async () => {
  const { mkdtempSync, writeFileSync, chmodSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-lic-'));
  writeFileSync(join(dir, 'LICENSE'), 'MIT License\n');
  chmodSync(join(dir, 'LICENSE'), 0o000);
  try {
    const findings = audit(dir);
    const lic = findings.filter((x) => /LICENSE/i.test(x.file));
    assert.ok(lic.length > 0, 'expected a LICENSE finding');
    assert.ok(lic.every((x) => x.severity === 'warn' || x.severity === 'info'));
  } finally {
    chmodSync(join(dir, 'LICENSE'), 0o644);
  }
});

test('regression: secrets inside .github/workflows are scanned', async () => {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-gh-'));
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(dir, '.github/workflows/deploy.yml'), 'name: deploy\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ghp_Abcdefghijklmnopqrstuvwxyz0123456789ABCDEF\n');

  assert.ok(
    audit(dir).some((x) => x.file.includes('.github') && x.severity === 'blocker' && /GitHub token/i.test(x.explanation)),
    'expected GitHub token blocker in .github workflow'
  );
});

test('regression: files larger than 1MB get a skipped-secret-scan finding', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-big-'));
  writeFileSync(join(dir, 'huge.txt'), 'x'.repeat(1024 * 1024 + 1));
  const f = audit(dir).filter((x) => x.file === 'huge.txt');
  assert.ok(f.some((x) => x.severity === 'info' && /skipped secret scan/i.test(x.explanation)), 'expected skip notice for >1MB file');
  assert.ok(f.some((x) => x.severity === 'warn' && /1MB/.test(x.explanation)), 'expected large-file warn');
});

// --- regression tests for the .gitignore env-coverage warn ---

async function withRepo(files) {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'ppc-gi-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

test('warn: .env present and .gitignore does not ignore it', async () => {
  const dir = await withRepo({ '.env': 'KEY=value\n', '.gitignore': 'node_modules/\n' });
  const f = audit(dir).filter((x) => x.file === '.gitignore' && /not ignored/i.test(x.explanation));
  assert.ok(f.some((x) => x.severity === 'warn'), 'expected env-coverage warn');
  assert.match(f[0].explanation, /\.env\b/);
  assert.match(f[0].suggestedFix, /\.env/i);
});

test('no warn: .gitignore covers the .env file', async () => {
  const dir = await withRepo({ '.env': 'KEY=value\n', '.gitignore': '.env\nnode_modules/\n' });
  assert.ok(!audit(dir).some((x) => x.file === '.gitignore' && /not ignored/i.test(x.explanation)));
});

test('no warn: glob .env.* covers .env.local', async () => {
  const dir = await withRepo({ '.env.local': 'KEY=value\n', '.gitignore': '.env.*\n!.env.example\n' });
  assert.ok(!audit(dir).some((x) => x.file === '.gitignore' && /not ignored/i.test(x.explanation)));
});

test('no warn: basename pattern covers nested config/.env', async () => {
  const dir = await withRepo({ 'config/.env': 'KEY=value\n', '.gitignore': '.env\n' });
  assert.ok(!audit(dir).some((x) => x.file === '.gitignore' && /not ignored/i.test(x.explanation)));
});

test('warn lists every uncovered env file', async () => {
  const dir = await withRepo({
    '.env': 'A=1\n',
    '.env.local': 'B=2\n',
    '.env.example': 'A=\n',
    '.gitignore': '.env\n',
  });
  const f = audit(dir).find((x) => x.file === '.gitignore' && /not ignored/i.test(x.explanation));
  assert.ok(f, 'expected env-coverage warn');
  assert.match(f.explanation, /\.env\.local/);
  assert.ok(!/\.env\.example/.test(f.explanation), '.env.example must never be listed');
});

test('isIgnoredByGitignore: negation, anchors, and dir markers', async () => {
  const gi = '*.log\n!keep.log\n/build/\n/root.txt\n';
  assert.equal(isIgnoredByGitignore('a/b.log', gi), true);
  assert.equal(isIgnoredByGitignore('keep.log', gi), false);
  assert.equal(isIgnoredByGitignore('build/x.js', gi), true);
  assert.equal(isIgnoredByGitignore('deep/build/x.js', gi), false, 'anchored /build/ must not match nested dirs');
  assert.equal(isIgnoredByGitignore('root.txt', gi), true);
  assert.equal(isIgnoredByGitignore('deep/root.txt', gi), false);
  assert.equal(isIgnoredByGitignore('other.txt', gi), false);
});
