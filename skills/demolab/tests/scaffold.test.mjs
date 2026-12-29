import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = new URL('../scripts/new_lab.sh', import.meta.url).pathname;
const TEMPLATE = new URL('../TEMPLATE.md', import.meta.url).pathname;

test('scaffold creates lab with runnable script and report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lab-'));
  const lab = join(dir, 'csv-read');
  try {
    execFileSync('bash', [SCRIPT, 'csv-read', lab], { encoding: 'utf8' });
    assert.ok(existsSync(join(lab, 'REPORT.md')));
    assert.ok(existsSync(join(lab, 'hypothesis.txt')));
    const run = join(lab, 'run.sh');
    assert.ok(existsSync(run));
    // run.sh must actually execute.
    const out = execFileSync('bash', [run], { encoding: 'utf8' });
    assert.match(out, /lab csv-read/);
    // Report is a copy of the template.
    assert.equal(readFileSync(run, 'utf8').length > 0, true);
    assert.equal(
      readFileSync(join(lab, 'REPORT.md'), 'utf8'),
      readFileSync(TEMPLATE, 'utf8'),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scaffold refuses to overwrite an existing directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lab-'));
  try {
    execFileSync('bash', [SCRIPT, 'a', join(dir, 'x')], { encoding: 'utf8' });
    assert.throws(() => execFileSync('bash', [SCRIPT, 'a', join(dir, 'x')], { encoding: 'utf8' }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scaffold without a name exits 1', () => {
  assert.throws(() => execFileSync('bash', [SCRIPT], { encoding: 'utf8' }));
});

// --- example lab must stay runnable and structurally complete ---

const EXAMPLE = new URL('../examples/csv-read', import.meta.url).pathname;

test('example lab run.sh executes and reports both runners', () => {
  const out = execFileSync('bash', [join(EXAMPLE, 'run.sh')], { encoding: 'utf8' });
  assert.match(out, /split: \d+ lines in [\d.]+ ms/);
  assert.match(out, /readline: \d+ lines in [\d.]+ ms/);
});

test('example REPORT.md keeps the template structure with a filled verdict', () => {
  const report = readFileSync(join(EXAMPLE, 'REPORT.md'), 'utf8');
  for (const heading of ['**Hypothesis:**', '**Falsification threshold:**', '## Method', '## Environment', '## Results', '## Verdict', '## Decision', '## Reproduce']) {
    assert.ok(report.includes(heading), `missing ${heading}`);
  }
  assert.match(report, /\*\*Refuted|Confirmed|Inconclusive\*\*/);
  assert.ok(readFileSync(join(EXAMPLE, 'hypothesis.txt'), 'utf8').includes('falsification threshold:'));
});
