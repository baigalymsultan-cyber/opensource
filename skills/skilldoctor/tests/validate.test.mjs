import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseYamlSubset, parseFrontMatter, validateSkill, formatFindings, buildJson } from '../scripts/validate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'scripts', 'validate.mjs');
const OWN_DIR = ROOT;

let seq = 0;
// Creates a fake skill directory. `files` maps relative paths to content;
// `dirs` adds empty subdirectories. Returns the directory path.
function makeSkill({ name = 'fake-skill', files, dirs = [] } = {}) {
  const dir = join(mkdtempSync(join(tmpdir(), `skilldoctor-${++seq}-`)), name);
  mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files ?? { 'SKILL.md': GOOD_MD })) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }
  for (const d of dirs) mkdirSync(join(dir, d), { recursive: true });
  return dir;
}

const GOOD_MD = [
  '---',
  'name: fake-skill',
  'description: Does a fake thing. Use when a fake thing needs doing.',
  '---',
  '',
  '# Fake skill',
  '',
  'Instructions.',
  '',
].join('\n');

const sev = (findings, s) => findings.filter((f) => f.severity === s);
const errors = (findings) => sev(findings, 'error');
const warns = (findings) => sev(findings, 'warn');

function runCli(args, cliPath = CLI) {
  try {
    const stdout = execFileSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
    return { code: 0, stdout };
  } catch (err) {
    return { code: err.status, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

// ---------------------------------------------------------------------------
// Self-validation
// ---------------------------------------------------------------------------

test('self-validation: skilldoctor own SKILL.md has zero errors and warnings', () => {
  const f = validateSkill(OWN_DIR);
  assert.deepEqual(errors(f), []);
  assert.deepEqual(warns(f), []);
});

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

test('valid minimal skill: no findings', () => {
  assert.deepEqual(validateSkill(makeSkill()), []);
});

test('valid skill with resource dirs and existing links: no findings', () => {
  const dir = makeSkill({
    dirs: ['scripts', 'references', 'assets'],
    files: {
      'SKILL.md': GOOD_MD + 'See [helper](scripts/helper.py) and [notes](references/notes.md).\n',
      'scripts/helper.py': 'print(1)\n',
      'references/notes.md': 'notes\n',
    },
  });
  assert.deepEqual(validateSkill(dir), []);
});

// ---------------------------------------------------------------------------
// SKILL.md presence and case
// ---------------------------------------------------------------------------

test('missing SKILL.md: error', () => {
  const f = validateSkill(makeSkill({ files: { 'README.md': 'x' } }));
  assert.equal(errors(f).length, 1);
  assert.match(errors(f)[0].message, /SKILL\.md not found/);
});

test('lowercase skill.md: error', () => {
  const f = validateSkill(makeSkill({ files: { 'skill.md': GOOD_MD } }));
  assert.ok(errors(f).some((x) => /case-sensitive/.test(x.message)));
  assert.equal(errors(f)[0].file, 'skill.md');
});

test('uppercase SKILL.MD: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.MD': GOOD_MD } }));
  assert.ok(errors(f).some((x) => /case-sensitive/.test(x.message)));
});

test('both SKILL.md and skill.md: two errors (case + multiple)', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD, 'skill.md': GOOD_MD } }));
  assert.ok(errors(f).some((x) => /case-sensitive/.test(x.message)));
  assert.ok(errors(f).some((x) => /exactly one is allowed/.test(x.message)));
});

// ---------------------------------------------------------------------------
// Front matter
// ---------------------------------------------------------------------------

test('no front matter: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': '# just markdown\n' } }));
  assert.equal(errors(f).length, 1);
  assert.match(errors(f)[0].message, /missing YAML front matter/);
  assert.equal(errors(f)[0].line, 1);
});

test('unterminated front matter: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': '---\nname: fake-skill\n' } }));
  assert.match(errors(f)[0].message, /no closing "---"/);
});

test('broken YAML line: error with line number', () => {
  const md = '---\nname: fake-skill\nthis is not yaml\n---\nbody\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  const yamlErr = errors(f).find((x) => /invalid YAML/.test(x.message));
  assert.ok(yamlErr);
  assert.equal(yamlErr.line, 3);
});

test('front matter markers with trailing spaces still parse', () => {
  const md = '---\nname: fake-skill\ndescription: x. Use when needed.\n---  \nbody\n';
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': md } })), []);
});

// ---------------------------------------------------------------------------
// name
// ---------------------------------------------------------------------------

test('missing name: error', () => {
  const md = '---\ndescription: x. Use when needed.\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.ok(errors(f).some((x) => x.field === 'name' && /missing/.test(x.message)));
});

test('name exactly 64 chars, matching dir: no findings', () => {
  const n = 'a'.repeat(64);
  const dir = makeSkill({ name: n, files: { 'SKILL.md': `---\nname: ${n}\ndescription: x. Use when needed.\n---\n` } });
  assert.deepEqual(validateSkill(dir), []);
});

test('name 65 chars: error', () => {
  const n = 'a'.repeat(65);
  const f = validateSkill(makeSkill({ name: n, files: { 'SKILL.md': `---\nname: ${n}\ndescription: x. Use when needed.\n---\n` } }));
  assert.ok(errors(f).some((x) => /1-64 characters \(got 65\)/.test(x.message)));
});

test('uppercase name: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: Fake-Skill') } }));
  assert.ok(errors(f).some((x) => /only lowercase letters/.test(x.message)));
});

test('underscore in name: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: fake_skill') } }));
  assert.ok(errors(f).some((x) => /only lowercase letters/.test(x.message)));
});

test('leading hyphen in name: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: -fake') } }));
  assert.ok(errors(f).some((x) => /must not start or end with a hyphen/.test(x.message)));
});

test('consecutive hyphens in name: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: fake--skill') } }));
  assert.ok(errors(f).some((x) => /consecutive hyphens/.test(x.message)));
});

test('XML tag in name: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: fake<skill>') } }));
  assert.ok(errors(f).some((x) => x.field === 'name' && /XML tags/.test(x.message)));
});

test('reserved word claude-xyz: warn, not error, cites the spec', () => {
  const dir = makeSkill({ name: 'claude-xyz', files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: claude-xyz') } });
  const f = validateSkill(dir);
  assert.equal(errors(f).length, 0);
  const w = warns(f).find((x) => x.field === 'name' && /reserved word "claude"/.test(x.message));
  assert.ok(w);
  assert.match(w.message, /specification disallows reserved words/);
  assert.match(w.message, /backward compatibility/);
});

test('name/directory mismatch: error', () => {
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: other-name') } }));
  assert.ok(errors(f).some((x) => /does not match the directory name/.test(x.message)));
});

// ---------------------------------------------------------------------------
// description
// ---------------------------------------------------------------------------

test('missing description: error', () => {
  const md = '---\nname: fake-skill\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.ok(errors(f).some((x) => x.field === 'description' && /missing/.test(x.message)));
});

test('empty description: error', () => {
  const md = '---\nname: fake-skill\ndescription: ""\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.ok(errors(f).some((x) => x.field === 'description' && /missing or empty/.test(x.message)));
});

test('description exactly 1024 chars: no error', () => {
  const d = 'Use when needed. ' + 'x'.repeat(1024 - 17);
  assert.equal(d.length, 1024);
  const md = `---\nname: fake-skill\ndescription: ${d}\n---\n`;
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': md } })), []);
});

test('description 1025 chars: error', () => {
  const d = 'Use when needed. ' + 'x'.repeat(1025 - 17);
  const md = `---\nname: fake-skill\ndescription: ${d}\n---\n`;
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.ok(errors(f).some((x) => /at most 1024 characters \(got 1025\)/.test(x.message)));
});

test('XML tag in description: error', () => {
  const md = '---\nname: fake-skill\ndescription: Uses <foo> tags. Use when needed.\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.ok(errors(f).some((x) => x.field === 'description' && /XML tags/.test(x.message)));
});

test('description without when-to-use: warn', () => {
  const md = '---\nname: fake-skill\ndescription: Converts widgets into gadgets with maximum efficiency.\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.equal(errors(f).length, 0);
  assert.ok(warns(f).some((x) => x.field === 'description' && /when to use/.test(x.message)));
});

// ---------------------------------------------------------------------------
// Portable fields
// ---------------------------------------------------------------------------

test('unknown front matter field: warn mentioning non-portability', () => {
  const md = '---\nname: fake-skill\ndescription: x. Use when needed.\nmodel: opus\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.equal(errors(f).length, 0);
  assert.ok(warns(f).some((x) => x.field === 'model' && /not portable/.test(x.message)));
});

test('all six portable fields: no findings', () => {
  const md = [
    '---',
    'name: fake-skill',
    'description: x. Use when needed.',
    'license: MIT',
    'compatibility: Requires Node 18.',
    'metadata:',
    '  author: someone',
    'allowed-tools: Bash',
    '---',
    '',
  ].join('\n');
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': md } })), []);
});

test('compatibility 500 chars: ok; 501 chars: error', () => {
  const ok = `---\nname: fake-skill\ndescription: x. Use when needed.\ncompatibility: ${'c'.repeat(500)}\n---\n`;
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': ok } })), []);
  const bad = `---\nname: fake-skill\ndescription: x. Use when needed.\ncompatibility: ${'c'.repeat(501)}\n---\n`;
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': bad } }));
  assert.ok(errors(f).some((x) => /at most 500 characters \(got 501\)/.test(x.message)));
});

test('compatibility as a list: error (must be a string)', () => {
  const md = '---\nname: fake-skill\ndescription: x. Use when needed.\ncompatibility: [node, python]\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  const e = errors(f).find((x) => x.field === 'compatibility');
  assert.ok(e);
  assert.match(e.message, /must be a string \(got list\)/);
});

test('compatibility as a nested map: error (must be a string)', () => {
  const md = '---\nname: fake-skill\ndescription: x. Use when needed.\ncompatibility:\n  node: 18\n---\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  const e = errors(f).find((x) => x.field === 'compatibility');
  assert.ok(e);
  assert.match(e.message, /must be a string \(got object\)/);
});

// ---------------------------------------------------------------------------
// Structure
// ---------------------------------------------------------------------------

test('foreign top-level directory: info', () => {
  const f = validateSkill(makeSkill({ dirs: ['misc'] }));
  assert.equal(errors(f).length, 0);
  assert.ok(sev(f, 'info').some((x) => x.file === 'misc/' && /resource directories/.test(x.message)));
});

test('link to nonexistent file: error with line number', () => {
  const md = GOOD_MD + 'See [missing](references/nope.md).\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  const e = errors(f).find((x) => /does not exist/.test(x.message));
  assert.ok(e);
  assert.match(e.message, /references\/nope\.md/);
  assert.equal(e.line, 9);
});

test('link with backslash path: warn', () => {
  const dir = makeSkill({
    dirs: ['references'],
    files: { 'SKILL.md': GOOD_MD + 'See [notes](references\\notes.md).\n', 'references/notes.md': 'n\n' },
  });
  const f = validateSkill(dir);
  assert.equal(errors(f).length, 0);
  assert.ok(warns(f).some((x) => /backslash/.test(x.message)));
});

test('http and anchor links are not checked against the filesystem', () => {
  const md = GOOD_MD + '[site](https://example.com) [anchor](#section)\n';
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': md } })), []);
});

test('file:// link: info "external link", no error', () => {
  const md = GOOD_MD + 'See [local copy](file:///absolute/path/notes.md).\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.equal(errors(f).length, 0);
  const info = sev(f, 'info').find((x) => /external link/.test(x.message));
  assert.ok(info);
  assert.match(info.message, /file:\/\/\/absolute\/path\/notes\.md/);
});

test('CLI --json: file:// link surfaces as info "external link" and exits 0', () => {
  const md = GOOD_MD + '[local copy](file:///absolute/path/notes.md)\n';
  const dir = makeSkill({ files: { 'SKILL.md': md } });
  const r = runCli([dir, '--json']);
  assert.equal(r.code, 0);
  const j = JSON.parse(r.stdout);
  assert.equal(j.summary.errors, 0);
  assert.ok(j.findings.some((x) => x.severity === 'info' && /external link/.test(x.message)));
});

test('parent-directory link: info "escapes the skill directory", no error', () => {
  const base = mkdtempSync(join(tmpdir(), `skilldoctor-escape-${++seq}-`));
  const dir = join(base, 'fake-skill');
  mkdirSync(dir);
  writeFileSync(join(dir, 'SKILL.md'), GOOD_MD + 'See [up](../outside.md).\n');
  writeFileSync(join(base, 'outside.md'), 'exists outside the skill\n');
  const f = validateSkill(dir);
  assert.equal(errors(f).length, 0);
  const info = sev(f, 'info').find((x) => /escapes the skill directory/.test(x.message));
  assert.ok(info);
  assert.match(info.message, /\.\.\/outside\.md/);
});

test('SKILL.md over 500 lines: warn', () => {
  const md = GOOD_MD + Array.from({ length: 510 }, (_, i) => `line ${i}`).join('\n') + '\n';
  const f = validateSkill(makeSkill({ files: { 'SKILL.md': md } }));
  assert.equal(errors(f).length, 0);
  assert.ok(warns(f).some((x) => /soft limit ~500/.test(x.message)));
});

// ---------------------------------------------------------------------------
// YAML subset parser
// ---------------------------------------------------------------------------

test('parser: quoted scalars, inline lists, block lists, nested maps', () => {
  const { data, errors: errs } = parseYamlSubset([
    'name: "quoted name"',
    "single: 'single quoted'",
    'inline: [a, b, "c d"]',
    'block:',
    '  - one',
    '  - two',
    'map:',
    '  key: value',
    '  nested:',
    '    deep: 1',
    '# comment line',
    '',
  ].join('\n'));
  assert.deepEqual(errs, []);
  assert.deepEqual(data, {
    name: 'quoted name',
    single: 'single quoted',
    inline: ['a', 'b', 'c d'],
    block: ['one', 'two'],
    map: { key: 'value', nested: { deep: '1' } },
  });
});

test('parser: empty value becomes null', () => {
  const { data } = parseYamlSubset('key:\nother: v\n');
  assert.equal(data.key, null);
  assert.equal(data.other, 'v');
});

test('parser: unterminated inline list is an error', () => {
  const { errors: errs } = parseYamlSubset('list: [a, b\n');
  assert.ok(errs.some((e) => /unterminated inline list/.test(e.message)));
});

test('parser: list item at top level is an error', () => {
  const { errors: errs } = parseYamlSubset('- stray\n');
  assert.ok(errs.length > 0);
});

test('parser: quote-aware values — commas and # inside quotes survive, comments outside are stripped', () => {
  const { data, errors: errs } = parseYamlSubset([
    'description: a, b',
    'note: "value # not a comment"',
    "single: 'x # y'",
    'plain: value # trailing comment',
    'after: "closed" # comment',
    'inline: ["a, b", c]',
  ].join('\n'));
  assert.deepEqual(errs, []);
  assert.equal(data.description, 'a, b');
  assert.equal(data.note, 'value # not a comment');
  assert.equal(data.single, 'x # y');
  assert.equal(data.plain, 'value');
  assert.equal(data.after, 'closed');
  assert.deepEqual(data.inline, ['a, b', 'c']);
});

test('parser: unquoted trailing comment is stripped like YAML does', () => {
  const { data } = parseYamlSubset('note: value # not a comment\n');
  assert.equal(data.note, 'value');
});

test('parser: unterminated quote is still an error', () => {
  const { errors: errs } = parseYamlSubset('note: "open value\n');
  assert.ok(errs.some((e) => /unterminated quote/.test(e.message)));
});

test('description containing commas parses as one value', () => {
  const md = '---\nname: fake-skill\ndescription: "Reviews a, b and c. Use when needed."\n---\n';
  assert.deepEqual(validateSkill(makeSkill({ files: { 'SKILL.md': md } })), []);
});

test('parseFrontMatter: splits data and body with correct body line offset', () => {
  const r = parseFrontMatter('---\nname: x\n---\n\nline one\nline two\n');
  assert.equal(r.error, undefined);
  assert.deepEqual(r.data, { name: 'x' });
  assert.equal(r.bodyStartLine, 4);
});

// ---------------------------------------------------------------------------
// Output formatting and JSON
// ---------------------------------------------------------------------------

test('formatFindings: human list with severity, file:line, field', () => {
  const out = formatFindings([
    { severity: 'error', file: 'SKILL.md', line: 3, field: 'name', message: 'bad name' },
    { severity: 'warn', file: 'SKILL.md', message: 'a warning' },
  ]);
  assert.match(out, /\[error\] SKILL\.md:3 \(name\) bad name/);
  assert.match(out, /\[warn\] SKILL\.md a warning/);
});

test('formatFindings: empty findings say so', () => {
  assert.equal(formatFindings([]), 'No issues found.');
});

test('buildJson: summary counts and ok flag', () => {
  const j = buildJson('/tmp/x', [
    { severity: 'error', file: 'SKILL.md', message: 'e' },
    { severity: 'warn', file: 'SKILL.md', message: 'w' },
    { severity: 'info', file: 'misc/', message: 'i' },
  ]);
  assert.deepEqual(j.summary, { errors: 1, warnings: 1, infos: 1, ok: false });
  assert.equal(j.directory, resolve('/tmp/x'));
  assert.deepEqual(j.findings.length, 3);
});

// ---------------------------------------------------------------------------
// CLI: exit codes, --json, --help
// ---------------------------------------------------------------------------

test('CLI: valid skill exits 0', () => {
  const dir = makeSkill();
  const r = runCli([dir]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\), 0 info/);
});

test('CLI: invalid skill exits 1 and lists errors', () => {
  const dir = makeSkill({ files: { 'SKILL.md': 'no front matter\n' } });
  const r = runCli([dir]);
  assert.equal(r.code, 1);
  assert.match(r.stdout, /\[error\]/);
});

test('CLI: warn-only skill exits 0', () => {
  const dir = makeSkill({ name: 'claude-xyz', files: { 'SKILL.md': GOOD_MD.replace('name: fake-skill', 'name: claude-xyz') } });
  const r = runCli([dir]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /\[warn\]/);
});

test('CLI: --json emits parseable summary', () => {
  const dir = makeSkill();
  const r = runCli([dir, '--json']);
  assert.equal(r.code, 0);
  const j = JSON.parse(r.stdout);
  assert.equal(j.summary.ok, true);
  assert.deepEqual(j.findings, []);
  assert.equal(j.directory, resolve(dir));
});

test('CLI: --json on invalid skill has ok=false and exit 1', () => {
  const dir = makeSkill({ files: { 'SKILL.md': 'no front matter\n' } });
  const r = runCli([dir, '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).summary.ok, false);
});

test('CLI: --help exits 0 and shows usage', () => {
  const r = runCli(['--help']);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /Usage:/);
  assert.match(r.stdout, /Exit codes:/);
});

test('CLI: nonexistent directory exits 2', () => {
  assert.equal(runCli([join(tmpdir(), `skilldoctor-nope-${++seq}`)]).code, 2);
});

test('CLI: file instead of directory exits 2', () => {
  assert.equal(runCli([CLI]).code, 2);
});

test('CLI: unknown option exits 2', () => {
  const r = runCli(['--bogus']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /unknown option/);
});

test('CLI: extra positional argument exits 2', () => {
  assert.equal(runCli([makeSkill(), makeSkill()]).code, 2);
});

test('CLI: validating skilldoctor own directory via CLI exits 0', () => {
  const r = runCli([OWN_DIR]);
  assert.equal(r.code, 0);
});

// ---------------------------------------------------------------------------
// CLI: symlinked installs and paths with spaces (silent no-op blocker)
// ---------------------------------------------------------------------------

test('CLI: works through a symlink to the script (npm link simulation)', () => {
  const link = join(mkdtempSync(join(tmpdir(), `skilldoctor-link-${++seq}-`)), 'skilldoctor');
  symlinkSync(CLI, link);
  const r = runCli([makeSkill()], link);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\), 0 info/);
});

test('CLI: skill directory path with a space validates cleanly', () => {
  const base = mkdtempSync(join(tmpdir(), `skilldoctor-space-${++seq}-`));
  const dir = join(base, 'with space', 'fake-skill');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), GOOD_MD);
  const r = runCli([dir]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\), 0 info/);
});

test('CLI: symlinked skill directory validates under the real directory name', () => {
  const dir = makeSkill();
  const link = join(mkdtempSync(join(tmpdir(), `skilldoctor-dirlink-${++seq}-`)), 'linked-skill');
  symlinkSync(dir, link);
  const r = runCli([link]);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\), 0 info/);
});
