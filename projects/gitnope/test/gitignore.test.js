import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGitignore, matchRule, ruleMatches } from '../lib/gitignore.js';

function rule(raw) {
  return parseGitignore(raw)[0];
}

test('literal basename matches at any depth (unanchored)', () => {
  const rules = parseGitignore('debug.log');
  assert.equal(matchRule(rules, 'debug.log', false)?.pattern, 'debug.log');
  assert.equal(matchRule(rules, 'a/b/debug.log', false)?.pattern, 'debug.log');
  assert.equal(matchRule(rules, 'debuglog', false), null);
});

test('wildcard * matches basename at any depth but not across directories', () => {
  const rules = parseGitignore('*.log');
  assert.equal(matchRule(rules, 'app.log', false)?.pattern, '*.log');
  assert.equal(matchRule(rules, 'src/x/app.log', false)?.pattern, '*.log');
  assert.equal(matchRule(rules, 'app.log.bak', false), null);
  assert.equal(matchRule(rules, 'applog', false), null);
  // git semantics: *.log also matches a DIRECTORY named app.log, so its
  // contents are ignored through the ancestor match:
  assert.equal(matchRule(rules, 'logs/app.log/x', false)?.pattern, '*.log');
});

test('leading slash anchors to the .gitignore location', () => {
  const rules = parseGitignore('/build2');
  assert.equal(matchRule(rules, 'build2', true)?.pattern, 'build2');
  assert.equal(matchRule(rules, 'build2/out.js', false)?.pattern, 'build2');
  assert.equal(matchRule(rules, 'a/build2', true), null);
  assert.equal(matchRule(rules, 'a/build2/x', false), null);
});

test('embedded slash implies anchoring', () => {
  const rules = parseGitignore('docs/internal.md');
  assert.equal(matchRule(rules, 'docs/internal.md', false)?.pattern, 'docs/internal.md');
  assert.equal(matchRule(rules, 'a/docs/internal.md', false), null);
});

test('dir-only pattern matches a directory but not a file with the same name', () => {
  const rules = parseGitignore('build/');
  assert.equal(ruleMatches(rule('build/'), 'build', true), true);
  assert.equal(matchRule(rules, 'build', false), null);
});

test('dir-only pattern covers contents through ancestor match', () => {
  const rules = parseGitignore('build/');
  assert.equal(matchRule(rules, 'build/sub/deep.js', false)?.pattern, 'build');
  assert.equal(matchRule(rules, 'other/build/x.txt', false)?.pattern, 'build');
});

test('plain directory pattern also ignores contents (git semantics)', () => {
  const rules = parseGitignore('build');
  assert.equal(matchRule(rules, 'build/out.js', false)?.pattern, 'build');
  assert.equal(matchRule(rules, 'build', true)?.pattern, 'build');
});

test('negation re-includes a file excluded by a wildcard rule', () => {
  const rules = parseGitignore('build/*\n!build/keep.txt');
  assert.equal(matchRule(rules, 'build/other.js', false)?.pattern, 'build/*');
  assert.equal(matchRule(rules, 'build/keep.txt', false), null);
});

test('last matching rule wins between repeated patterns', () => {
  const rules = parseGitignore('*.log\n!keep.log\n*.log');
  assert.equal(matchRule(rules, 'keep.log', false)?.pattern, '*.log');
  assert.equal(matchRule(rules, 'other.log', false)?.pattern, '*.log');
});

test('winner-only negation means not ignored', () => {
  const rules = parseGitignore('!special.txt');
  assert.equal(matchRule(rules, 'special.txt', false), null);
});

test('**/ matches the pattern at any depth, including the root', () => {
  const rules = parseGitignore('**/deep.txt');
  assert.equal(matchRule(rules, 'deep.txt', false)?.pattern, '**/deep.txt');
  assert.equal(matchRule(rules, 'a/b/deep.txt', false)?.pattern, '**/deep.txt');
});

test('trailing /** matches contents but not the directory itself', () => {
  const rules = parseGitignore('docs/**');
  assert.equal(matchRule(rules, 'docs/a/b/c.md', false)?.pattern, 'docs/**');
  assert.equal(matchRule(rules, 'docs', true), null);
});

test('a/**/b matches with and without intermediate segments', () => {
  const rules = parseGitignore('a/**/b');
  assert.equal(matchRule(rules, 'a/b', false)?.pattern, 'a/**/b');
  assert.equal(matchRule(rules, 'a/x/y/b', false)?.pattern, 'a/**/b');
  // a/**/b matches the directory a/b, so a/b/c is ignored through it (git semantics):
  assert.equal(matchRule(rules, 'a/b/c', false)?.pattern, 'a/**/b');
  assert.equal(matchRule(rules, 'a/x/c', false), null);
  assert.equal(matchRule(rules, 'x/a/b', false), null); // anchored to the root
});

test('? matches exactly one non-separator character', () => {
  const rules = parseGitignore('file?.txt');
  assert.equal(matchRule(rules, 'file1.txt', false)?.pattern, 'file?.txt');
  assert.equal(matchRule(rules, 'file12.txt', false), null);
  assert.equal(matchRule(rules, 'file/.txt', false), null);
});

test('character classes match single chars, negated classes invert', () => {
  const rules = parseGitignore('[abc].log');
  assert.equal(matchRule(rules, 'a.log', false)?.pattern, '[abc].log');
  assert.equal(matchRule(rules, 'z.log', false), null);
  const neg = parseGitignore('[!0-9].tmp');
  assert.equal(matchRule(neg, 'q.tmp', false)?.pattern, '[!0-9].tmp');
  assert.equal(matchRule(neg, '5.tmp', false), null);
});

test('comments, blank lines and unescaped trailing spaces are skipped', () => {
  const rules = parseGitignore('# a comment\n\n   \n*.tmp   \n');
  assert.equal(rules.length, 1);
  assert.equal(rules[0].pattern, '*.tmp');
});

test('escaped # and ! are literal pattern characters', () => {
  const rules = parseGitignore('\\#weird.txt');
  assert.equal(rules[0].pattern, '\\#weird.txt');
  assert.equal(matchRule(rules, '#weird.txt', false)?.pattern, '\\#weird.txt');
  const bang = parseGitignore('\\!important.env');
  assert.equal(bang[0].negated, false);
  assert.equal(matchRule(bang, '!important.env', false)?.pattern, '\\!important.env');
});

test('CRLF line endings parse cleanly', () => {
  const rules = parseGitignore('*.log\r\n!keep.log\r\n');
  assert.equal(rules.length, 2);
  assert.equal(rules[1].negated, true);
});

test('trailing-slash-escaped-space rule: escaped space is kept', () => {
  const rules = parseGitignore('foo\\ ');
  assert.equal(rules[0].pattern, 'foo\\ ');
  assert.equal(matchRule(rules, 'foo ', false)?.pattern, 'foo\\ ');
});
