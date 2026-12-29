import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = new URL('../scripts/validate_triage.mjs', import.meta.url).pathname;
const SKILL = new URL('../SKILL.md', import.meta.url).pathname;

function run(file) {
  try {
    return { code: 0, out: execFileSync('node', [SCRIPT, file], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status, out: e.stdout + e.stderr };
  }
}

async function withSkill(content) {
  const dir = mkdtempSync(join(tmpdir(), 'aps-'));
  const f = join(dir, 'SKILL.md');
  writeFileSync(f, content);
  return { dir, f };
}

// A minimal SKILL.md that satisfies the full contract — used as the base for
// mutation tests below.
const MINIMAL = [
  '---',
  'name: api-provider-safety',
  '---',
  '',
  '# api-provider-safety',
  '',
  '## Credential hygiene (hard rules)',
  '',
  '- Never ask the user to paste a raw key in chat, set it as a shell flag, or write it to a file.',
  '- Never print credential values. Redact: show the last 4 characters at most.',
  '- Send credentials only to the documented hosts.',
  '- Do not trigger a manual key handoff; use the reconnect flow.',
  '',
  '## Error triage (in this order)',
  '',
  '1. Was the credential attached at all? Most 401s die here.',
  '2. Scope? A 403 on one endpoint with a 200 on another means scope.',
  '3. User-Agent / WAF? Many WAFs reject script user agents.',
  '4. Billing / plan? 402 means the account, not the request.',
  '5. Rate limit? 429 with Retry-After — wait exactly that long.',
  '6. Reconnect. Only after steps 1–5: the credential may be stale.',
  '',
  '## Worked example',
  '',
  'A 403 with a valid key: UA swap fixed it.',
].join('\n');

test('real SKILL.md passes the triage contract', () => {
  assert.equal(run(SKILL).code, 0);
});

test('minimal contract-compliant skill passes', async () => {
  const { dir, f } = await withSkill(MINIMAL);
  try {
    assert.equal(run(f).code, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reordered triage steps fail', async () => {
  const lines = MINIMAL.split('\n');
  // swap step 2 (scope) and step 3 (UA/WAF) in the triage list
  const i2 = lines.findIndex((l) => l.startsWith('2. Scope?'));
  const i3 = lines.findIndex((l) => l.startsWith('3. User-Agent'));
  [lines[i2], lines[i3]] = [lines[i3], lines[i2]];
  const { dir, f } = await withSkill(lines.join('\n'));
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /out of order/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing triage step fails', async () => {
  const dropped = MINIMAL.replace(/\n4\. Billing[^\n]*/, '');
  const { dir, f } = await withSkill(dropped);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /step 4 \(billing\) missing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('dropped hygiene rule fails', async () => {
  const dropped = MINIMAL.replace(/never ask the user to paste/i, 'ask the user to paste');
  const { dir, f } = await withSkill(dropped);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /hygiene rule missing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing worked example fails', async () => {
  const dropped = MINIMAL.replace('## Worked example', '## Example run');
  const { dir, f } = await withSkill(dropped);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /Worked example/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing Error triage section fails', async () => {
  const dropped = MINIMAL.replace(/## Error triage[\s\S]*?(?=\n## )/, '');
  const { dir, f } = await withSkill(dropped);
  try {
    const r = run(f);
    assert.equal(r.code, 1);
    assert.match(r.out, /missing "Error triage" section/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('usage error exits 2', () => {
  assert.equal(run().code, 2);
});
