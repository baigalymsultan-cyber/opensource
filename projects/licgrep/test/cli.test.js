// Integration tests: full scan via run() on temporary project trees,
// plus end-to-end runs of bin/licgrep.js through spawnSync.

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, parseArgs, USAGE } from '../lib/cli.js';
import { MIT_PLAIN, ISC, APACHE_2, GPL_2, GPL_3, BSD_2, COMMONS_CLAUSE, spdxHeader } from './fixtures.js';

const binPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'licgrep.js');

/** Build a fresh project tree from { relativePath: content }. */
function makeTree(files) {
  const root = mkdtempSync(join(tmpdir(), 'licgrep-test-'));
  for (const [relPath, content] of Object.entries(files)) {
    const abs = join(root, relPath);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

function capture(argv, cwd) {
  let out = '';
  let errs = '';
  const { code } = run(argv, {
    cwd,
    stdout: (s) => { out += s; },
    stderr: (s) => { errs += s; },
  });
  return { code, out, errs };
}

/** @type {string[]} */
let tmpRoots = [];
afterEach(() => {
  for (const root of tmpRoots) rmSync(root, { recursive: true, force: true });
  tmpRoots = [];
});

function tree(files) {
  const root = makeTree(files);
  tmpRoots.push(root);
  return root;
}

function findingsIn(out, type) {
  const parsed = JSON.parse(out);
  return parsed.findings.filter((f) => f.type === type);
}

test('parseArgs: flags and directory', () => {
  assert.deepEqual(parseArgs(['app', '--json', '--quiet']), {
    dir: 'app', json: true, quiet: true, errorsOnly: false, help: false,
  });
});

test('parseArgs: unknown option is reported', () => {
  assert.equal(parseArgs(['--nope']).unknown, '--nope');
});

test('clean project: MIT file matches package.json license, exit 0', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const parsed = JSON.parse(out);
  assert.equal(parsed.summary.errors, 0);
  const license = parsed.projects[0].files.find((f) => f.file === 'LICENSE');
  assert.deepEqual([license.status, license.id], ['detected', 'MIT']);
});

test('human output: table shows file, SPDX id, confidence and source', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture([], root);
  assert.equal(code, 0);
  assert.match(out, /LICENSE/);
  assert.match(out, /MIT/);
  assert.match(out, /100%/);
  assert.match(out, /license-file/);
  assert.match(out, /package\.json/);
});

test('missing LICENSE: error finding, exit 1', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'index.js': 'export {};\n',
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  assert.equal(findingsIn(out, 'missing-license').length, 1);
});

test('missing LICENSE but SPDX headers present: hint mentions the header', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'index.js': `// ${spdxHeader('MIT')}\nexport {};\n`,
  });
  const { out } = capture(['--json'], root);
  const finding = findingsIn(out, 'missing-license')[0];
  assert.match(finding.message, /SPDX headers found in sources \(MIT\)/);
});

test('package.json license disagrees with detected license: error, exit 1', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'GPL-3.0' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  const finding = findingsIn(out, 'license-mismatch')[0];
  assert.match(finding.message, /GPL-3\.0/);
  assert.match(finding.message, /MIT/);
});

test('package.json license agrees case-insensitively ("mit" vs MIT): exit 0', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'mit' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'license-mismatch').length, 0);
});

test('package.json without license field: warning, exit 1', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  assert.equal(findingsIn(out, 'missing-license-field').length, 1);
});

test('unparseable package.json: warning finding', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': '{not json',
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  assert.equal(findingsIn(out, 'package-json-unreadable').length, 1);
});

test('ambiguous LICENSE text: error "manual review required", exit 1', () => {
  const truncated = MIT_PLAIN.slice(0, MIT_PLAIN.indexOf('The above copyright notice'));
  const root = tree({
    'LICENSE': truncated,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  const finding = findingsIn(out, 'ambiguous-license')[0];
  assert.match(finding.message, /manual review required/);
});

test('two concatenated licenses in one file: ambiguous, never guessed', () => {
  const root = tree({
    'LICENSE': `${MIT_PLAIN}\n\n${ISC}`,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  const finding = findingsIn(out, 'ambiguous-license')[0];
  assert.match(finding.message, /ISC, MIT|MIT, ISC/);
});

test('SPDX header consistent with LICENSE: reported as spdx-header source, exit 0', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/cli.js': `// ${spdxHeader('MIT')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const parsed = JSON.parse(out);
  assert.equal(parsed.projects[0].spdxHeaders.length, 1);
  assert.deepEqual(parsed.projects[0].spdxHeaders[0].ids, ['MIT']);
});

test('SPDX header disagrees with LICENSE: warning header-mismatch, exit 1', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/cli.js': `// ${spdxHeader('GPL-3.0')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  assert.equal(findingsIn(out, 'header-mismatch').length, 1);
});

test('Apache project without NOTICE: info finding, exit 0', () => {
  const root = tree({
    'LICENSE': APACHE_2,
    'package.json': JSON.stringify({ name: 'app', license: 'Apache-2.0' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'apache-missing-notice').length, 1);
});

test('Apache project with NOTICE: no notice finding', () => {
  const root = tree({
    'LICENSE': APACHE_2,
    'NOTICE': 'Copyright 2026 Author\n',
    'package.json': JSON.stringify({ name: 'app', license: 'Apache-2.0' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'apache-missing-notice').length, 0);
});

test('license files disagree with each other (LICENSE MIT + COPYING GPL-3.0): warning', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'COPYING': GPL_3,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  const finding = findingsIn(out, 'conflicting-license-files')[0];
  assert.match(finding.message, /LICENSE=MIT/);
  assert.match(finding.message, /COPYING=GPL-3\.0/);
});

test('monorepo with different licenses: info finding, exit 0', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'root', license: 'MIT' }),
    'LICENSE': MIT_PLAIN,
    'packages/alpha/package.json': JSON.stringify({ name: 'alpha', license: 'Apache-2.0' }),
    'packages/alpha/LICENSE': APACHE_2,
    'packages/alpha/NOTICE': 'Copyright 2026 Author\n',
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const finding = findingsIn(out, 'multi-license-monorepo')[0];
  assert.match(finding.message, /MIT: \./);
  assert.match(finding.message, /Apache-2\.0: \.\/packages\/alpha/);
});

test('monorepo with identical licenses: no monorepo finding', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'root', license: 'MIT' }),
    'LICENSE': MIT_PLAIN,
    'packages/alpha/package.json': JSON.stringify({ name: 'alpha', license: 'MIT' }),
    'packages/alpha/LICENSE': MIT_PLAIN,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'multi-license-monorepo').length, 0);
});

test('node_modules is skipped', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'node_modules/dep/LICENSE': GPL_3,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const parsed = JSON.parse(out);
  assert.equal(parsed.projects.length, 1);
});

test('--errors-only: warnings do not fail and are not printed', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app' }), // warning only
  });
  const { code, out } = capture(['--json', '--errors-only'], root);
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(out).findings, []);
});

test('--errors-only: errors still fail', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json', '--errors-only'], root);
  assert.equal(code, 1);
  assert.deepEqual(JSON.parse(out).findings.map((f) => f.type), ['missing-license']);
});

test('--quiet: no output at all, exit code still correct', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'GPL-3.0' }),
  });
  const { code, out, errs } = capture(['--quiet'], root);
  assert.equal(out, '');
  assert.equal(errs, '');
  assert.equal(code, 1);
});

test('--json output is valid JSON with the documented shape', () => {
  const root = tree({
    'LICENSE': BSD_2,
    'package.json': JSON.stringify({ name: 'app', license: 'BSD-2-Clause' }),
  });
  const { out } = capture(['--json'], root);
  const parsed = JSON.parse(out);
  assert.ok(parsed.root);
  assert.equal(parsed.projects.length, 1);
  assert.equal(parsed.projects[0].detected[0], 'BSD-2-Clause');
  assert.ok(Array.isArray(parsed.findings));
  assert.deepEqual(Object.keys(parsed.summary), ['errors', 'warnings', 'infos']);
});

test('--help: prints usage, exit 0', () => {
  const { code, out } = capture(['--help'], '.');
  assert.equal(code, 0);
  assert.equal(out, `${USAGE}\n`);
});

test('unknown option: usage on stderr, exit 2', () => {
  const { code, out, errs } = capture(['--bogus'], '.');
  assert.equal(code, 2);
  assert.equal(out, '');
  assert.match(errs, /unknown option/i);
});

test('nonexistent directory: exit 2', () => {
  const { code, errs } = capture(['/nonexistent/licgrep/path'], '.');
  assert.equal(code, 2);
  assert.match(errs, /not a directory/);
});

test('empty directory: no projects, exit 0', () => {
  const root = tree({});
  const { code, out } = capture([], root);
  assert.equal(code, 0);
  assert.match(out, /0 projects/);
});

test('bin/licgrep.js end-to-end: exit code and output on a mismatch project', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'GPL-3.0' }),
  });
  const result = spawnSync(process.execPath, [binPath, root, '--quiet']);
  assert.equal(result.status, 1);
  assert.equal(result.stdout.toString(), '');
});

test('bin/licgrep.js end-to-end: --help exits 0 with usage', () => {
  const result = spawnSync(process.execPath, [binPath, '--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout.toString(), /Usage: licgrep/);
});

test('bin/licgrep.js end-to-end: bad directory exits 2', () => {
  const result = spawnSync(process.execPath, [binPath, '/nonexistent/licgrep/path']);
  assert.equal(result.status, 2);
});


// --- regression coverage for the review findings ---

test('MIT + Commons Clause: modified-license error finding, exit 1', () => {
  const root = tree({
    'LICENSE': `${MIT_PLAIN}\n\n${COMMONS_CLAUSE}`,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  const finding = findingsIn(out, 'modified-license')[0];
  assert.match(finding.message, /manual review required/);
  assert.match(finding.message, /MIT/);
  const license = JSON.parse(out).projects[0].files.find((f) => f.file === 'LICENSE');
  assert.deepEqual([license.status, license.id], ['modified', 'MIT']);
  assert.ok(license.confidence < 1);
});

test('clean MIT still exits 0 with confidence 1.0 (no false modified)', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const license = JSON.parse(out).projects[0].files.find((f) => f.file === 'LICENSE');
  assert.deepEqual([license.status, license.id, license.confidence], ['detected', 'MIT', 1]);
});

test('SPDX header with "X OR Y" expression matching detection: no header-mismatch', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/cli.js': `// ${spdxHeader('MIT OR Apache-2.0')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'header-mismatch').length, 0);
  // the whole expression is shown in the table, not truncated to the first id
  assert.match(out, /MIT OR Apache-2\.0/);
});

test('SPDX header with parenthesized expression: parsed, not invisible', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/cli.js': `// ${spdxHeader('(MIT OR Apache-2.0)')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'header-mismatch').length, 0);
});

test('header expression with no member matching detection: still a mismatch', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/cli.js': `// ${spdxHeader('(GPL-3.0 OR Apache-2.0)')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1);
  assert.equal(findingsIn(out, 'header-mismatch').length, 1);
});

test('package.json license "(MIT OR Apache-2.0)" matches detected MIT: exit 0', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: '(MIT OR Apache-2.0)' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'license-mismatch').length, 0);
});

test('package.json license "GPL-2.0-or-later" matches detected GPL-2.0: exit 0', () => {
  const root = tree({
    'LICENSE': GPL_2,
    'package.json': JSON.stringify({ name: 'app', license: 'GPL-2.0-or-later' }),
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'license-mismatch').length, 0);
});

test('SPDX header "GPL-2.0-only" matches detected GPL-2.0: no header-mismatch', () => {
  const root = tree({
    'LICENSE': GPL_2,
    'package.json': JSON.stringify({ name: 'app', license: 'GPL-2.0' }),
    'src/cli.js': `// ${spdxHeader('GPL-2.0-only')}\nexport {};\n`,
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  assert.equal(findingsIn(out, 'header-mismatch').length, 0);
});

test('broken symlink among source files: skipped-file warning, scan continues', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
    'src/good.js': `// ${spdxHeader('MIT')}\nexport {};\n`,
  });
  symlinkSync(join(root, 'src', 'missing-target.js'), join(root, 'src', 'broken.js'));
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 1); // warning fails by default, but the scan completed
  const finding = findingsIn(out, 'skipped-file')[0];
  assert.match(finding.message, /broken\.js/);
  assert.match(finding.message, /not readable/);
  // the good file was still checked
  const parsed = JSON.parse(out);
  assert.equal(parsed.projects[0].spdxHeaders.length, 1);
});

test('broken symlink with --errors-only: warning hidden, exit 0', () => {
  const root = tree({
    'LICENSE': MIT_PLAIN,
    'package.json': JSON.stringify({ name: 'app', license: 'MIT' }),
  });
  symlinkSync(join(root, 'missing-target'), join(root, 'broken.js'));
  const { code, out } = capture(['--json', '--errors-only'], root);
  assert.equal(code, 0);
  assert.deepEqual(JSON.parse(out).findings, []);
});

test('NOTICE-only subdirectory is not a phantom project', () => {
  const root = tree({
    'LICENSE': APACHE_2,
    'NOTICE': 'Copyright 2026 Author\n',
    'package.json': JSON.stringify({ name: 'app', license: 'Apache-2.0' }),
    'vendor/NOTICE': 'bundled component notices\n',
  });
  const { code, out } = capture(['--json'], root);
  assert.equal(code, 0);
  const parsed = JSON.parse(out);
  assert.equal(parsed.projects.length, 1);
  assert.equal(findingsIn(out, 'missing-license').length, 0);
});

test('multi-license summary lists every detected id per project', () => {
  const root = tree({
    'package.json': JSON.stringify({ name: 'root', license: 'MIT' }),
    'LICENSE': MIT_PLAIN,
    'packages/alpha/package.json': JSON.stringify({ name: 'alpha', license: 'MIT' }),
    'packages/alpha/LICENSE': MIT_PLAIN,
    'packages/alpha/COPYING': GPL_3,
  });
  const { out } = capture(['--json'], root);
  const finding = findingsIn(out, 'multi-license-monorepo')[0];
  // alpha contributes both detected ids, not just the first
  assert.match(finding.message, /GPL-3\.0/);
  assert.match(finding.message, /MIT/);
});