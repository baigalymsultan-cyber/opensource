import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { blameAges, gitAvailable } from '../lib/blame.js';

const run = promisify(execFile);

// A real temp git repo: init, local identity, one commit.
async function initRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'tododebt-blame-'));
  const git = (...args) => run('git', ['-C', dir, ...args]);
  await git('init');
  await git('config', 'user.email', 'tododebt-test@example.com');
  await git('config', 'user.name', 'tododebt test');
  return { dir, git };
}

test('gitAvailable is true inside a repo and false outside', async (t) => {
  const { dir } = await initRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.equal(await gitAvailable(dir), true);
  const plain = mkdtempSync(join(tmpdir(), 'tododebt-nogit-'));
  t.after(() => rmSync(plain, { recursive: true, force: true }));
  assert.equal(await gitAvailable(plain), false);
});

test('blameAges reports a just-committed line as 0 days old', async (t) => {
  const { dir, git } = await initRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'a.js'), '// TODO committed\n');
  await git('add', 'a.js');
  await git('commit', '-m', 'initial');

  const ages = await blameAges(dir, 'a.js');
  assert.equal(ages.length, 1);
  assert.equal(ages[0] !== null, true);
  assert.ok(ages[0] >= 0 && ages[0] < 1, `fresh commit age should be < 1 day, got ${ages[0]}`);
});

test('blameAges reports uncommitted lines as null', async (t) => {
  const { dir, git } = await initRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'a.js'), '// TODO committed\n');
  await git('add', 'a.js');
  await git('commit', '-m', 'initial');
  appendFileSync(join(dir, 'a.js'), '// TODO not committed yet\n');

  const ages = await blameAges(dir, 'a.js');
  assert.equal(ages.length, 2);
  assert.ok(ages[0] >= 0 && ages[0] < 1);
  assert.equal(ages[1], null);
});

test('blameAges returns null for an untracked file', async (t) => {
  const { dir } = await initRepo();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'b.js'), '// TODO untracked\n');
  assert.equal(await blameAges(dir, 'b.js'), null);
});

test('blameAges returns null outside a git repo', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tododebt-nogit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'a.js'), '// TODO x\n');
  assert.equal(await blameAges(dir, 'a.js'), null);
});
