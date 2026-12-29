import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = new URL('../scripts/check_report.mjs', import.meta.url).pathname;

function run(report) {
  const dir = mkdtempSync(join(tmpdir(), 'dr-'));
  const f = join(dir, 'r.md');
  writeFileSync(f, report);
  try {
    const out = execFileSync('node', [SCRIPT, f], { encoding: 'utf8' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status, out: e.stdout + e.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const good = `# Q

**Verdict:** Take option A, it costs 5 USD per month less [docs](https://example.com/pricing).

## Sources

1. [Pricing](https://example.com/pricing) — checked 2026-01-01.
`;

const noVerdict = good.replace('**Verdict:** Take option A, it costs 5 USD per month less [docs](https://example.com/pricing).', '');

const noSources = good.replace(/## Sources[\s\S]*/, '');

const ghostCitation = good.replace('https://example.com/pricing).', 'https://other-host.net/a).').replace('1. [Pricing](https://example.com/pricing) — checked 2026-01-01.', '1. [Pricing](https://example.com/pricing) — checked 2026-01-01.');

const uncitedNumber = `# Q

**Verdict:** It is fast.

The service serves 100 GB per month on the free tier.

## Sources

1. [Pricing](https://example.com/pricing) — checked 2026-01-01.
`;

test('valid report passes', () => {
  assert.equal(run(good).code, 0);
});

test('missing verdict fails', () => {
  assert.equal(run(noVerdict).code, 1);
  assert.match(run(noVerdict).out, /no Verdict line/);
});

test('missing sources fails', () => {
  assert.equal(run(noSources).code, 1);
});

test('citation to a host absent from Sources fails', () => {
  assert.equal(run(ghostCitation).code, 1);
  assert.match(run(ghostCitation).out, /not listed in Sources/);
});

test('quantitative claim without citation fails', () => {
  const r = run(uncitedNumber);
  assert.equal(r.code, 1);
  assert.match(r.out, /without citation/);
});

test('usage error exits 2', () => {
  let code;
  try {
    execFileSync('node', [SCRIPT], { encoding: 'utf8' });
  } catch (e) { code = e.status; }
  assert.equal(code, 2);
});

// --- example artifact must satisfy the citation contract it demonstrates ---

test('shipped example report passes the validator', () => {
  const EXAMPLE = new URL('../examples/static-host-comparison.md', import.meta.url).pathname;
  const { code, out } = run(readFileSync(EXAMPLE, 'utf8'));
  assert.equal(code, 0, out);
});

test('TEMPLATE.md itself fails the validator (placeholders, no real sources)', () => {
  const TEMPLATE = new URL('../TEMPLATE.md', import.meta.url).pathname;
  assert.equal(run(readFileSync(TEMPLATE, 'utf8')).code, 1);
});
