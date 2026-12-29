import test from 'node:test';
import assert from 'node:assert/strict';
import { globToRegExp, compileIgnores, isIgnored } from '../lib/glob.js';

test('star matches within a segment only', () => {
  const re = globToRegExp('*.log');
  assert.equal(re.test('a.log'), true);
  assert.equal(re.test('deep/nested/a.log'), true); // no-slash patterns match basename too
  assert.equal(re.test('a.log.bak'), false);
});

test('double-star matches across segments', () => {
  const re = globToRegExp('src/**/*.ts');
  assert.equal(re.test('src/a.ts'), true);
  assert.equal(re.test('src/deep/a.ts'), true);
  assert.equal(re.test('lib/a.ts'), false);
});

test('trailing slash ignores a directory subtree', () => {
  const re = globToRegExp('dist/');
  assert.equal(re.test('dist'), false);
  assert.equal(re.test('dist/a.js'), true);
  assert.equal(re.test('dist/deep/a.js'), true);
});

test('question mark matches one non-separator char', () => {
  const re = globToRegExp('file?.js');
  assert.equal(re.test('fileA.js'), true);
  assert.equal(re.test('fileAB.js'), false);
  assert.equal(re.test('file/.js'), false);
});

test('regex metacharacters are literal', () => {
  const re = globToRegExp('a+b.js');
  assert.equal(re.test('a+b.js'), true);
  assert.equal(re.test('aab.js'), false);
});

test('empty pattern is rejected', () => {
  assert.throws(() => globToRegExp(''), /invalid --ignore pattern/);
});

test('compileIgnores preserves order and isIgnored needs one match', () => {
  const rs = compileIgnores(['*.md', 'gen/']);
  assert.equal(isIgnored('notes.md', rs), true);
  assert.equal(isIgnored('gen/out.js', rs), true);
  assert.equal(isIgnored('src/app.js', rs), false);
});
