import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  findTrackedIgnored,
  findDeadPatterns,
  findRedundantRules,
  auditRules,
} from '../lib/audit.js';
import { parseGitignore } from '../lib/gitignore.js';
import { walkTree } from '../lib/walk.js';

const run = promisify(execFile);

function makeTree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'gitnope-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(abs.slice(0, abs.lastIndexOf('/')), { recursive: true });
    writeFileSync(abs, content ?? 'x');
  }
  return dir;
}

/** Tree entries minus .gitignore files — the CLI's audit target set. */
function targets(dir) {
  return walkTree(dir).filter((e) => e.path !== '.gitignore');
}

test('tracked files matching ignore rules are blockers, with rule and line', () => {
  const rules = parseGitignore('build/\n*.log');
  const findings = findTrackedIgnored(rules, ['build/out.js', 'src/app.log', 'src/main.js']);
  assert.deepEqual(
    findings.map((f) => f.file),
    ['build/out.js', 'src/app.log'],
  );
  assert.equal(findings[0].severity, 'blocker');
  assert.equal(findings[0].type, 'tracked-ignored');
  assert.equal(findings[0].line, 1);
  assert.equal(findings[1].line, 2);
});

test('tracked file re-included by a later negation is not a blocker', () => {
  const rules = parseGitignore('logs/*\n!logs/keep.log');
  const findings = findTrackedIgnored(rules, ['logs/keep.log', 'logs/drop.log']);
  assert.deepEqual(
    findings.map((f) => f.file),
    ['logs/drop.log'],
  );
});

// Regression: git cannot re-include a file under a directory excluded by a
// directory pattern — `build/` makes git skip the whole dir, so
// `!build/important.md` is a no-op and the file stays tracked-ignored.
test('negation under a dir-only excluded directory does not re-include (git semantics)', () => {
  const rules = parseGitignore('build/\n!build/important.md');
  const findings = findTrackedIgnored(rules, ['build/important.md', 'build/out.js']);
  assert.deepEqual(
    findings.map((f) => f.file),
    ['build/important.md', 'build/out.js'],
  );
  assert.equal(findings[0].rule, 'build/');
});

test('negation under a non-dir-only exclusion still re-includes', () => {
  const rules = parseGitignore('build/*\n!build/important.md');
  const findings = findTrackedIgnored(rules, ['build/important.md', 'build/out.js']);
  assert.deepEqual(
    findings.map((f) => f.file),
    ['build/out.js'],
  );
});

test('dead pattern: rule matches nothing in the fixture tree', () => {
  const dir = makeTree({ 'src/main.js': '', 'README.md': '' });
  try {
    const rules = parseGitignore('*.log\ndist/\n*.js');
    const dead = findDeadPatterns(rules, targets(dir));
    assert.deepEqual(
      dead.map((f) => f.rule),
      ['*.log', 'dist/'],
    );
    assert.equal(dead[0].severity, 'warning');
    assert.equal(dead[0].type, 'dead-pattern');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a pattern matching only the .gitignore file itself counts as dead', () => {
  const dir = makeTree({ '.gitignore': 'README.md\n', 'README.md': '' });
  try {
    const rules = parseGitignore('.gitignore\nREADME.md');
    const dead = findDeadPatterns(rules, targets(dir));
    assert.deepEqual(
      dead.map((f) => f.rule),
      ['.gitignore'],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('negated rules are never reported dead', () => {
  const rules = parseGitignore('!no-such-file.txt');
  assert.deepEqual(findDeadPatterns(rules, [{ path: 'x.txt', isDir: false }]), []);
});

test('directory rule matching an existing directory is alive', () => {
  const dir = makeTree({ 'dist/bundle.js': '' });
  try {
    const rules = parseGitignore('dist/');
    assert.deepEqual(findDeadPatterns(rules, targets(dir)), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('narrower rule shadowed by an earlier broader one', () => {
  const rules = parseGitignore('build\nbuild/temp');
  const redundant = findRedundantRules(rules);
  assert.equal(redundant.length, 1);
  assert.equal(redundant[0].rule, 'build/temp');
  assert.equal(redundant[0].shadowedBy, 'build');
  assert.equal(redundant[0].severity, 'info');
});

test('wildcard shadowing: literal rule subsumed by a wildcard rule', () => {
  const rules = parseGitignore('*.log\ndebug.log');
  const redundant = findRedundantRules(rules);
  assert.deepEqual(
    redundant.map((f) => f.rule),
    ['debug.log'],
  );
});

test('negation between rules prevents the redundant flag (conservative)', () => {
  const rules = parseGitignore('build\n!build/keep\nbuild/temp');
  assert.deepEqual(findRedundantRules(rules), []);
});

test('unrelated rules are not flagged as redundant', () => {
  const rules = parseGitignore('*.log\nnode_modules/\n*.tmp');
  assert.deepEqual(findRedundantRules(rules), []);
});

test('full audit on a fixture tree produces sorted summary counts', () => {
  const dir = makeTree({
    '.gitignore': '*.log\nbuild/\nbuild/temp\n*.log\n',
    'src/main.js': '',
    'build/out.js': '',
  });
  try {
    const result = auditRules('*.log\nbuild/\nbuild/temp\n*.log\n', ['build/out.js'], targets(dir));
    assert.equal(result.summary.blocker, 1); // build/out.js is tracked
    assert.equal(result.summary.warning, 3); // *.log (line 1), build/temp, *.log (line 4) all match nothing
    assert.equal(result.summary.info, 2); // build/temp shadowed by build/, 2nd *.log duplicate
    const blocker = result.findings.find((f) => f.severity === 'blocker');
    assert.equal(blocker.file, 'build/out.js');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('auditRules without a tracked list only reports tree-based findings', () => {
  const result = auditRules('*.log', null, [{ path: 'a.txt', isDir: false }]);
  assert.equal(result.summary.blocker, 0);
  assert.deepEqual(
    result.findings.map((f) => f.type),
    ['dead-pattern'], // *.log matches nothing in the given tree
  );
});

test('CLI --json on a plain directory exits 0 and reports dead patterns', async () => {
  const dir = makeTree({ '.gitignore': 'ghost-folder/\n*.js\n', 'index.js': '' });
  try {
    const { stdout } = await run(process.execPath, [new URL('../bin/gitnope.js', import.meta.url).pathname, dir, '--json']);
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.summary.blocker, 0);
    assert.equal(parsed.summary.warning, 1); // ghost-folder/ matches nothing
    assert.ok(parsed.findings.some((f) => f.type === 'dead-pattern' && f.rule === 'ghost-folder/'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI exits 2 when the target has no .gitignore', async () => {
  const dir = makeTree({ 'a.txt': '' });
  try {
    await assert.rejects(
      run(process.execPath, [new URL('../bin/gitnope.js', import.meta.url).pathname, dir]),
      (err) => err.code === 2 && /no .gitignore/.test(err.stderr),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Regression: an unhandled internal error (here: a gitignore rule with a
// reversed character class that fails regex compilation) must not share
// exit code 1 with blocker findings — it exits 2 with a stderr message.
test('CLI exits 2 on an internal error, distinct from blockers', async () => {
  const dir = makeTree({ '.gitignore': '[z-a]\n', 'a.txt': '' });
  try {
    await assert.rejects(
      run(process.execPath, [new URL('../bin/gitnope.js', import.meta.url).pathname, dir]),
      (err) => err.code === 2 && /gitnope:/.test(err.stderr),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Regression: a pattern matching only a symlink is not dead — the walker
// does not follow symlinks but keeps their paths for liveness checks.
test('pattern matching only a symlink is not reported dead', () => {
  const dir = makeTree({ 'keep.txt': '' });
  try {
    symlinkSync('keep.txt', join(dir, 'ghost.log'));
    const rules = parseGitignore('*.log');
    assert.deepEqual(findDeadPatterns(rules, targets(dir)), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pattern matching nothing (not even a symlink) is still dead', () => {
  const dir = makeTree({ 'keep.txt': '' });
  try {
    symlinkSync('keep.txt', join(dir, 'ghost.log'));
    const rules = parseGitignore('*.tmp');
    assert.deepEqual(
      findDeadPatterns(rules, targets(dir)).map((f) => f.rule),
      ['*.tmp'],
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
