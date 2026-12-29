import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { audit } from '../lib/audit.js';
import { renderHuman, renderJson, renderGithub } from '../lib/report.js';
import { collectTargets, walkTree, isBinaryFile } from '../lib/walk.js';
import { globToRegExp } from '../lib/glob.js';

const run = promisify(execFile);

function makeTree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'tododebt-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(abs.slice(0, abs.lastIndexOf('/')), { recursive: true });
    writeFileSync(abs, content ?? 'x');
  }
  return dir;
}

const dirs = [];
function tree(files) {
  const dir = makeTree(files);
  dirs.push(dir);
  return dir;
}

test.after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// ---------- walker ----------

test('walker skips .git, node_modules and dist', () => {
  const dir = tree({
    'src/a.js': '// TODO x',
    'node_modules/pkg/index.js': '// TODO y',
    'dist/out.js': '// TODO z',
    '.git/HEAD': 'ref',
  });
  const paths = walkTree(dir).map((e) => e.path);
  assert.deepEqual(paths, ['src/a.js']);
});

test('non-scannable extensions are not collected', () => {
  const dir = tree({ 'a.exe': 'x', 'b.js': '// TODO', 'c.md': 'TODO' });
  const paths = collectTargets(dir, []).map((e) => e.path);
  assert.deepEqual(paths, ['b.js', 'c.md']);
});

test('ignore globs remove targets', () => {
  const dir = tree({ 'a.js': '// TODO', 'gen/b.js': '// TODO' });
  const paths = collectTargets(dir, []).map((e) => e.path);
  assert.equal(paths.length, 2);
  const filtered = collectTargets(dir, [/^gen\//]).map((e) => e.path);
  assert.deepEqual(filtered, ['a.js']);
});

test('NUL byte in first 8 KiB makes a file binary', () => {
  const dir = tree({ 'blob.js': 'ok text\u0000binary' });
  assert.equal(isBinaryFile(join(dir, 'blob.js'), 100), true);
});

test('plain text file is not binary', () => {
  const dir = tree({ 'a.js': 'const x = 1;' });
  assert.equal(isBinaryFile(join(dir, 'a.js'), 12), false);
});

// ---------- audit + policy ----------

test('audit finds TODO in a comment and reports warning severity', async () => {
  const dir = tree({ 'a.js': '// TODO fix this\n' });
  const { findings, ageAvailable } = await audit(dir, { age: false });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].severity, 'warning');
  assert.equal(findings[0].line, 1);
  assert.equal(ageAvailable, false);
});

test('audit outside git reports ageAvailable: false and skips max-age', async () => {
  const dir = tree({ 'a.js': '// TODO fix\n' });
  const { findings, ageAvailable } = await audit(dir, { age: false, maxAgeDays: 1 });
  assert.equal(ageAvailable, false);
  assert.equal(findings[0].severity, 'warning'); // not escalated
});

test('FIXME is an error without any policy flags', async () => {
  const dir = tree({ 'a.js': '// FIXME broken\n' });
  const { findings } = await audit(dir, { age: false });
  assert.equal(findings[0].severity, 'error');
});

test('--strict turns a TODO into an error', async () => {
  const dir = tree({ 'a.js': '// TODO fix\n' });
  const { findings } = await audit(dir, { age: false, strict: true });
  assert.equal(findings[0].severity, 'error');
});

test('--require-issue escalates TODO without an issue ref', async () => {
  const dir = tree({ 'a.js': '// TODO fix\n// TODO(#42) tracked\n' });
  const { findings } = await audit(dir, { age: false, requireIssue: true });
  assert.equal(findings[0].severity, 'error');
  assert.equal(findings[1].severity, 'warning');
});

test('--require-owner escalates TODO without an owner', async () => {
  const dir = tree({ 'a.js': '// TODO fix\n// TODO(@sultan) mine\n' });
  const { findings } = await audit(dir, { age: false, requireOwner: true });
  assert.equal(findings[0].severity, 'error');
  assert.equal(findings[1].severity, 'warning');
});

test('custom --marker replaces defaults', async () => {
  const dir = tree({ 'a.js': '// NOTE here\n// TODO hidden\n' });
  const { findings } = await audit(dir, { age: false, markers: ['NOTE'] });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].marker, 'NOTE');
});

test('audit skips ignored globs', async () => {
  const dir = tree({ 'a.js': '// TODO one', 'gen/b.js': '// TODO two' });
  const { findings } = await audit(dir, { age: false, ignore: ['gen/'] });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].file, 'a.js');
});

test('findings are sorted by file, line, column', async () => {
  const dir = tree({ 'b.js': '// TODO b', 'a.js': '// TODO a1\n// TODO a2\n' });
  const { findings } = await audit(dir, { age: false });
  assert.deepEqual(
    findings.map((f) => `${f.file}:${f.line}`),
    ['a.js:1', 'a.js:2', 'b.js:1'],
  );
});

test('binary-looking file (NUL byte) is not scanned', async () => {
  const dir = tree({ 'weird.js': 'x\u0000 // TODO hidden' });
  const { findings } = await audit(dir, { age: false });
  assert.equal(findings.length, 0);
});

// ---------- renderers ----------

test('renderHuman prints file:line:col, severity, marker, reason', async () => {
  const dir = tree({ 'a.js': '// FIXME now\n' });
  const result = await audit(dir, { age: false });
  const out = renderHuman(result);
  assert.match(out, /a\.js:1:4\s+error\s+FIXME/);
  assert.match(out, /1 finding: 1 error, 0 warnings/);
});

test('renderHuman mentions no-git mode', async () => {
  const dir = tree({ 'a.js': '// TODO x\n' });
  const result = await audit(dir, { age: false });
  assert.match(renderHuman(result), /no git repository/);
});

test('renderJson is stable and sorted', async () => {
  const dir = tree({ 'b.js': '// TODO b\n', 'a.js': '// TODO a\n' });
  const result = await audit(dir, { age: false });
  const parsed = JSON.parse(renderJson(result));
  assert.deepEqual(
    parsed.findings.map((f) => f.file),
    ['a.js', 'b.js'],
  );
  assert.equal(parsed.ageAvailable, false);
  assert.deepEqual(Object.keys(parsed.findings[0]), [
    'file',
    'line',
    'column',
    'marker',
    'severity',
    'reason',
  ]);
});

test('renderGithub emits ::error:: and ::warning:: annotations', async () => {
  const dir = tree({ 'a.js': '// FIXME now\n// TODO later\n' });
  const result = await audit(dir, { age: false });
  const out = renderGithub(result);
  const lines = out.split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^::error file=a\.js,line=1,col=4::/);
  assert.match(lines[1], /^::warning file=a\.js,line=2,col=4::/);
});

// ---------- CLI end-to-end (spawn, exit codes) ----------

async function runCli(args, cwd) {
  const bin = new URL('../bin/tododebt.js', import.meta.url).pathname;
  try {
    const { stdout, stderr } = await run('node', [bin, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return { code: err.code, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

test('CLI exits 1 when error findings exist (FIXME)', async () => {
  const dir = tree({ 'a.js': '// FIXME now\n' });
  const { code, stdout } = await runCli([dir]);
  assert.equal(code, 1);
  assert.match(stdout, /FIXME/);
});

test('CLI exits 0 with warnings only', async () => {
  const dir = tree({ 'a.js': '// TODO later\n' });
  const { code } = await runCli([dir]);
  assert.equal(code, 0);
});

test('CLI exits 0 on a clean tree', async () => {
  const dir = tree({ 'a.js': 'const x = 1;\n' });
  const { code, stdout } = await runCli([dir]);
  assert.equal(code, 0);
  assert.match(stdout, /no findings/);
});

test('CLI exits 0 for warnings-only TODO with --require-issue honored via JSON', async () => {
  const dir = tree({ 'a.js': '// TODO(#1) tracked\n' });
  const { code, stdout } = await runCli([dir, '--require-issue', '--json']);
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.findings.length, 1);
  assert.equal(parsed.findings[0].severity, 'warning');
  assert.equal(code, 0);
});

test('CLI exits 1 with --strict on warnings-only TODO', async () => {
  const dir = tree({ 'a.js': '// TODO later\n' });
  const { code } = await runCli([dir, '--strict']);
  assert.equal(code, 1);
});

test('CLI exits 2 on unknown option and prints usage', async () => {
  const { code, stderr } = await runCli(['--nope']);
  assert.equal(code, 2);
  assert.match(stderr, /unknown option/);
  assert.match(stderr, /Usage/);
});

test('CLI exits 2 on a missing directory', async () => {
  const { code, stderr } = await runCli(['/nonexistent-tododebt-dir']);
  assert.equal(code, 2);
  assert.match(stderr, /not a directory|ENOENT/i);
});

test('CLI exits 2 on invalid --max-age value', async () => {
  const dir = tree({ 'a.js': '' });
  const { code, stderr } = await runCli([dir, '--max-age', 'abc']);
  assert.equal(code, 2);
  assert.match(stderr, /--max-age/);
});

test('CLI --help prints usage and exits 0', async () => {
  const { code, stdout } = await runCli(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /--require-issue/);
  assert.match(stdout, /--github/);
});

test('CLI --json is valid JSON with expected shape', async () => {
  const dir = tree({ 'a.js': '// HACK hacky\n' });
  const { code, stdout } = await runCli([dir, '--json']);
  const parsed = JSON.parse(stdout);
  assert.equal(code, 0);
  assert.equal(parsed.findings[0].marker, 'HACK');
  assert.equal(parsed.findings[0].severity, 'warning');
});

test('CLI --github emits annotation lines', async () => {
  const dir = tree({ 'a.js': '// FIXME now\n' });
  const { code, stdout } = await runCli([dir, '--github']);
  assert.equal(code, 1);
  assert.match(stdout, /^::error file=/);
});

// ---------- review regressions: CLI validation, escaping, dotfiles ----------

test('CLI exits 2 on an empty or whitespace --marker value', async () => {
  for (const bad of ['', '   ']) {
    const { code, stderr } = await runCli(['--marker', bad]);
    assert.equal(code, 2, `--marker ${JSON.stringify(bad)} should be a usage error`);
    assert.match(stderr, /--marker expects a non-empty marker name/);
  }
});

test('CLI exits 2 on invalid --max-age values (-1, 1.5) and accepts 0', async () => {
  const dir = tree({ 'a.js': '' });
  for (const bad of ['-1', '1.5']) {
    const { code, stderr } = await runCli([dir, '--max-age', bad]);
    assert.equal(code, 2, `--max-age ${bad} should be a usage error`);
    assert.match(stderr, /--max-age/);
  }
  const ok = await runCli([dir, '--max-age', '0']);
  assert.notEqual(ok.code, 2); // 0 is a valid policy, not a usage error
});

test('CLI exits 2 on a negative --ignore pattern', async () => {
  const { code, stderr } = await runCli(['--ignore', '!gen/']);
  assert.equal(code, 2);
  assert.match(stderr, /not supported/);
});

test("globToRegExp rejects negative '!' patterns instead of matching nothing", () => {
  assert.throws(() => globToRegExp('!gen/'), /not supported/);
});

test('dotfiles are scanned deliberately (.env, .github, hidden md)', () => {
  const dir = tree({
    '.env': 'TOKEN=TODO\n',
    '.github/workflows/ci.yml': '# TODO ci\n',
    '.hidden.md': 'TODO hidden\n',
  });
  const paths = collectTargets(dir, []).map((e) => e.path);
  assert.deepEqual(paths, ['.env', '.github/workflows/ci.yml', '.hidden.md']);
});

test("e2e: prose 'don't TODO' in markdown is detected as a warning", async () => {
  const dir = tree({ 'notes.md': "Don't forget the TODO list\n" });
  const { code, stdout } = await runCli([dir]);
  assert.equal(code, 0); // TODO is warning severity
  assert.match(stdout, /notes\.md:1:18\s+warning\s+TODO/);
});

test('renderGithub escapes ::, colons and commas in properties', () => {
  const out = renderGithub({
    findings: [
      { file: 'a::b, c.js', line: 1, column: 2, marker: 'TODO', severity: 'warning', reason: 'todo marker', ageDays: null },
    ],
  });
  const [line] = out.split('\n');
  assert.match(line, /^::warning file=a%3A%3Ab%2C c\.js,line=1,col=2::/);
});

test('renderGithub escapes newlines and percent in messages (annotation stays one line)', () => {
  const out = renderGithub({
    findings: [
      { file: 'a::b.js', line: 1, column: 2, marker: 'TODO', severity: 'warning', reason: 'fix\n100% later', ageDays: null },
    ],
  });
  const [line] = out.split('\n');
  assert.equal(out.split('\n').length, 1);
  assert.match(line, /^::warning file=a%3A%3Ab\.js,line=1,col=2::.*fix%0A100%25 later$/);
});
