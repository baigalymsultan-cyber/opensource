import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const SCRIPT = new URL('../scripts/validate_template.mjs', import.meta.url).pathname;
const TEMPLATE = new URL('../TEMPLATE-GUARDRAILS.md', import.meta.url).pathname;

function run(file, ...extra) {
  try {
    return { code: 0, out: execFileSync('node', [SCRIPT, file, ...extra], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status, out: e.stdout + e.stderr };
  }
}

async function withFile(content) {
  const dir = mkdtempSync(join(tmpdir(), 'cg-'));
  const f = join(dir, 'GUARDRAILS.md');
  writeFileSync(f, content);
  return { dir, f };
}

test('shipped TEMPLATE-GUARDRAILS.md passes structurally', () => {
  assert.equal(run(TEMPLATE).code, 0);
});

test('filled-in guardrails file passes in --strict mode', async () => {
  const filled = [
    '# GUARDRAILS — my-repo',
    '',
    '## Hard blockers (no code changes without owner decision)',
    '',
    '| ID | Scope | Rule | Notes |',
    '|---|---|---|---|',
    '| AUTH-FLOW | src/auth/**, ADR-007 | No changes without owner decision. Research + docs only. | — |',
    '',
    '## Immutable semantics (never change or invent)',
    '',
    '- money rounding: always round half-up to whole units; never invent tax semantics — see ADR-004.',
    '',
    '## Closed work (do not reopen without a proven regression)',
    '',
    '- invoice-export (PR #12): investigate → fix → regression test → verify.',
    '',
    '## Verification gates (after every meaningful change)',
    '',
    '| Gate | Command | Expected |',
    '|---|---|---|',
    '| tests | npm test | green |',
    '| lint | npm run lint | green |',
    '',
    '## Change log',
    '',
    '- 2026-12-29: initial set, by owner decision.',
  ].join('\n');
  const { dir, f } = await withFile(filled);
  try {
    assert.equal(run(f, '--strict').code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing required section fails', async () => {
  const { dir, f } = await withFile('# GUARDRAILS\n\n## Hard blockers\n\n| ID | Scope | Rule | Notes |\n|---|---|---|---|\n| A | b | c | d |\n');
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /missing section: Immutable semantics/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hard-blocker table without Rule column fails', async () => {
  const body = [
    '# GUARDRAILS',
    '',
    '## Hard blockers',
    '',
    '| ID | Scope | Notes |',
    '|---|---|---|',
    '| A | b | c |',
    '',
    '## Immutable semantics',
    '',
    '- rounding: half-up.',
    '',
    '## Closed work',
    '',
    '- export: protocol.',
    '',
    '## Verification gates',
    '',
    '| Gate | Command | Expected |',
    '|---|---|---|',
    '| tests | npm test | green |',
    '',
    '## Change log',
    '',
    '- 2026-12-29: init.',
  ].join('\n');
  const { dir, f } = await withFile(body);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /ID, Scope, and Rule/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('gate without a command column entry fails', async () => {
  const body = [
    '# GUARDRAILS',
    '',
    '## Hard blockers',
    '',
    '| ID | Scope | Rule | Notes |',
    '|---|---|---|---|',
    '| A | b | c | d |',
    '',
    '## Immutable semantics',
    '',
    '- rounding: half-up.',
    '',
    '## Closed work',
    '',
    '- export: protocol.',
    '',
    '## Verification gates',
    '',
    '| Gate | Command | Expected |',
    '|---|---|---|',
    '| tests | | green |',
    '',
    '## Change log',
    '',
    '- 2026-12-29: init.',
  ].join('\n');
  const { dir, f } = await withFile(body);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /gate without a runnable command/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('undated change log entry fails', async () => {
  const body = [
    '# GUARDRAILS',
    '',
    '## Hard blockers',
    '',
    '| ID | Scope | Rule | Notes |',
    '|---|---|---|---|',
    '| A | b | c | d |',
    '',
    '## Immutable semantics',
    '',
    '- rounding: half-up.',
    '',
    '## Closed work',
    '',
    '- export: protocol.',
    '',
    '## Verification gates',
    '',
    '| Gate | Command | Expected |',
    '|---|---|---|',
    '| tests | npm test | green |',
    '',
    '## Change log',
    '',
    '- relaxed auth scope because it was inconvenient.',
  ].join('\n');
  const { dir, f } = await withFile(body);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /without a date/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('placeholder commands pass by default but fail in --strict mode', async () => {
  const r = run(TEMPLATE, '--strict');
  assert.equal(r.code, 1);
  assert.match(r.out, /placeholder/);
});

test('usage error exits 2', () => {
  assert.equal(run().code, 2);
});
