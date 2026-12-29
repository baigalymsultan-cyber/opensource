import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MARKERS,
  markerRegex,
  scanLine,
  scanContent,
  styleForFile,
} from '../lib/markers.js';

const JS = styleForFile('a.js');
const PY = styleForFile('a.py');
const MD = styleForFile('a.md');

test('default markers are TODO, FIXME, HACK, XXX', () => {
  assert.deepEqual(DEFAULT_MARKERS, ['TODO', 'FIXME', 'HACK', 'XXX']);
});

test('marker found in a // comment with line and column', () => {
  const hits = scanLine('// TODO fix this', ['TODO'], JS);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line ?? null, null); // scanLine does not attach line numbers
  assert.deepEqual(hits, [{ marker: 'TODO', column: 4 }]);
});

test('marker found in a # comment (python)', () => {
  assert.deepEqual(scanLine('# FIXME later', ['FIXME'], PY), [{ marker: 'FIXME', column: 3 }]);
});

test('marker in a block comment is found', () => {
  assert.deepEqual(scanLine('/* TODO mid */', ['TODO'], JS), [{ marker: 'TODO', column: 4 }]);
});

test('marker inside a double-quoted string is ignored', () => {
  assert.deepEqual(scanLine('const s = "TODO: not debt";', ['TODO'], JS), []);
});

test('marker inside a single-quoted string is ignored', () => {
  assert.deepEqual(scanLine("const s = 'TODO later';", ['TODO'], JS), []);
});

test('marker inside a template literal is ignored', () => {
  assert.deepEqual(scanLine('const s = `TODO ${x}`;', ['TODO'], JS), []);
});

test('marker inside a python string is ignored', () => {
  assert.deepEqual(scanLine('x = "TODO later"', ['TODO'], PY), []);
});

test('escaped quote inside a string does not end the string', () => {
  assert.deepEqual(scanLine(`const s = "a \\"TODO\\" b"; // TODO real`, ['TODO'], JS), [
    { marker: 'TODO', column: 30 },
  ]);
});

test('string ending before the marker still allows a comment hit', () => {
  assert.deepEqual(scanLine('const s = "x"; // TODO after', ['TODO'], JS), [
    { marker: 'TODO', column: 19 },
  ]);
});

test('code-context marker (not a comment, not a bullet) is ignored', () => {
  assert.deepEqual(scanLine('const TODO = 1;', ['TODO'], JS), []);
});

test('markdown bullet TODO is a finding', () => {
  const MD = styleForFile('a.md');
  assert.deepEqual(scanLine('- TODO buy milk', ['TODO'], MD), [{ marker: 'TODO', column: 3 }]);
});

test('markdown heading TODO is a finding', () => {
  assert.deepEqual(scanLine('## TODO docs', ['TODO'], styleForFile('a.md')), [
    { marker: 'TODO', column: 4 },
  ]);
});

test('checkbox TODO in markdown is a finding', () => {
  assert.deepEqual(scanLine('- [ ] TODO ship it', ['TODO'], styleForFile('a.md')), [
    { marker: 'TODO', column: 7 },
  ]);
});

test('numbered-list TODO is a finding', () => {
  assert.deepEqual(scanLine('1. TODO first', ['TODO'], styleForFile('a.md')), [
    { marker: 'TODO', column: 4 },
  ]);
});

test('lowercase todo is not matched (case-sensitive by design)', () => {
  assert.deepEqual(scanLine('// todo quiet', ['TODO'], JS), []);
});

test('TODOS (plural suffix) is not matched', () => {
  assert.deepEqual(scanLine('// TODOS list', ['TODO'], JS), []);
});

test('a marker inside a longer identifier is not matched', () => {
  assert.deepEqual(scanLine('// myTODOmarker', ['TODO'], JS), []);
});

test('multiple markers on one line each produce a hit', () => {
  const hits = scanLine('// TODO a and FIXME b', ['TODO', 'FIXME'], JS);
  assert.deepEqual(
    hits.map((h) => h.marker),
    ['TODO', 'FIXME'],
  );
});

test('custom markers are honored', () => {
  assert.deepEqual(scanLine('// NOTE custom', ['NOTE'], JS), [{ marker: 'NOTE', column: 4 }]);
});

test('regex metacharacters in custom markers are safe', () => {
  assert.deepEqual(scanLine('// C++(note)', ['C++'], JS), [{ marker: 'C++', column: 4 }]);
});

test('html comments are recognized', () => {
  assert.deepEqual(scanLine('<!-- TODO html debt -->', ['TODO'], styleForFile('a.html')), [
    { marker: 'TODO', column: 6 },
  ]);
});

test('hash marker in yml', () => {
  assert.deepEqual(scanLine('# TODO yml debt', ['TODO'], styleForFile('a.yml')), [
    { marker: 'TODO', column: 3 },
  ]);
});

test('scanContent numbers lines 1-based across the file', () => {
  const findings = scanContent('const a = 1;\n// TODO line two\n', { markers: ['TODO'], style: JS });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 2);
  assert.equal(findings[0].column, 4);
});

test('scanContent handles CRLF line endings', () => {
  const findings = scanContent('// TODO win\r\nconst x = 2;\r\n', { markers: ['TODO'], style: JS });
  assert.equal(findings[0].line, 1);
});

test('markerRegex is stable for repeated construction', () => {
  const a = markerRegex(['TODO']);
  const b = markerRegex(['TODO']);
  assert.equal(a.test('TODO'), true);
  assert.equal(b.test('TODO'), true);
});

// ---------- apostrophes and prose formats (review blockers) ----------

test("apostrophe in a comment does not hide the marker ('// don't: TODO fix')", () => {
  assert.deepEqual(scanLine("// don't: TODO fix", ['TODO'], JS), [{ marker: 'TODO', column: 11 }]);
});

test('apostrophe in a markdown line does not hide the marker', () => {
  assert.deepEqual(scanLine("Don't forget the TODO list", ['TODO'], MD), [{ marker: 'TODO', column: 18 }]);
});

test('apostrophe in a yaml value does not hide a later # comment marker', () => {
  assert.deepEqual(scanLine("desc: don't # TODO fix", ['TODO'], styleForFile('a.yml')), [
    { marker: 'TODO', column: 15 },
  ]);
});

test("an apostrophe between word characters doesn't open a string", () => {
  assert.deepEqual(scanLine("x = 1 # it's a TODO here", ['TODO'], PY), [{ marker: 'TODO', column: 16 }]);
});

test('a closed single-quoted string still hides its marker', () => {
  assert.deepEqual(scanLine("const s = 'TODO later';", ['TODO'], JS), []);
});

test('unterminated single quote does not swallow a later comment marker', () => {
  assert.deepEqual(scanLine("const s = 'x; // TODO real", ['TODO'], JS), [{ marker: 'TODO', column: 18 }]);
});

test('unterminated double quote does not swallow a later comment marker', () => {
  assert.deepEqual(scanLine('const s = "x; // TODO real', ['TODO'], JS), [{ marker: 'TODO', column: 18 }]);
});

test('markdown marker without a bullet is a finding (prose is debt)', () => {
  assert.deepEqual(scanLine('plain TODO line', ['TODO'], MD), [{ marker: 'TODO', column: 7 }]);
});

test('txt file treats every marker occurrence as a finding', () => {
  assert.deepEqual(scanLine("Don't TODO now", ['TODO'], styleForFile('a.txt')), [
    { marker: 'TODO', column: 7 },
  ]);
});

test('bare marker at column 1 of a code line is not a finding', () => {
  assert.deepEqual(scanLine('TODO: fix this', ['TODO'], JS), []);
  assert.deepEqual(scanLine('TODO=true;', ['TODO'], JS), []);
});

test('comment-continuation bullet marker in code is still a finding', () => {
  assert.deepEqual(scanLine('* TODO mid', ['TODO'], JS), [{ marker: 'TODO', column: 3 }]);
});

test('an empty or whitespace marker is rejected loudly', () => {
  assert.throws(() => markerRegex(['']), /non-empty/);
  assert.throws(() => scanLine('// TODO x', ['  '], JS), /non-empty/);
});
