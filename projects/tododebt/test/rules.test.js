import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseSeverity,
  textAfterMarker,
  hasIssueRef,
  hasOwnerRef,
  evaluateHit,
  compareFindings,
} from '../lib/rules.js';

const HIT = (marker, text, column) => ({ marker, text, column });

test('FIXME is an error by default', () => {
  assert.equal(baseSeverity('FIXME'), 'error');
});

test('SECURITY marker is an error', () => {
  assert.equal(baseSeverity('SECURITY'), 'error');
});

test('TODO and HACK are warnings by default', () => {
  assert.equal(baseSeverity('TODO'), 'warning');
  assert.equal(baseSeverity('HACK'), 'warning');
});

test('textAfterMarker strips the colon separator', () => {
  assert.equal(textAfterMarker('// TODO: fix', 4), 'fix');
});

test('textAfterMarker returns null when nothing follows', () => {
  assert.equal(textAfterMarker('// TODO', 4), null);
});

test('issue ref: bare #123 in parens', () => {
  assert.equal(hasIssueRef('#123'), false); // text starts after marker+colon, so this shape comes as "(#123)"
  assert.equal(hasIssueRef('(#123)'), true);
});

test('issue ref: org/repo#123 in parens', () => {
  assert.equal(hasIssueRef('(org/repo#123)'), true);
});

test('issue ref: URL form', () => {
  assert.equal(hasIssueRef('https://example.com/issues/1'), true);
  assert.equal(hasIssueRef('http://x.dev'), true);
});

test('issue ref: plain text is not an issue ref', () => {
  assert.equal(hasIssueRef('fix later maybe'), false);
});

test('owner ref: (@name) with several separators', () => {
  assert.equal(hasOwnerRef('(@sultan)'), true);
  assert.equal(hasOwnerRef('(@a.b-c_1)'), true);
});

test('owner ref: plain text is not an owner', () => {
  assert.equal(hasOwnerRef('someone'), false);
});

test('TODO without issue fails --require-issue and escalates to error', () => {
  const hit = HIT('TODO', '// TODO: fix later', 4);
  const { severity, reason } = evaluateHit(hit, { requireIssue: true, requireOwner: false, maxAgeDays: null, strict: false }, { available: false, days: null });
  assert.equal(severity, 'error');
  assert.match(reason, /missing issue reference/);
});

test('TODO with a URL satisfies --require-issue', () => {
  const hit = HIT('TODO', '// TODO: https://github.com/o/r/issues/1', 4);
  const { severity } = evaluateHit(hit, { requireIssue: true, requireOwner: false, maxAgeDays: null, strict: false }, { available: false, days: null });
  assert.equal(severity, 'warning'); // base TODO severity, no policy violation
});

test('TODO without owner fails --require-owner', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity, reason } = evaluateHit(hit, { requireIssue: false, requireOwner: true, maxAgeDays: null, strict: false }, { available: false, days: null });
  assert.equal(severity, 'error');
  assert.match(reason, /missing owner/);
});

test('TODO with owner passes --require-owner', () => {
  const hit = HIT('TODO', '// TODO(@sultan): fix', 4);
  const { severity } = evaluateHit(hit, { requireIssue: false, requireOwner: true, maxAgeDays: null, strict: false }, { available: false, days: null });
  assert.equal(severity, 'warning');
});

test('max-age: old marker escalates to error with age in reason', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity, reason } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: 30, strict: false }, { available: true, days: 90 });
  assert.equal(severity, 'error');
  assert.match(reason, /90 days old/);
});

test('max-age: fresh marker stays a warning', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: 30, strict: false }, { available: true, days: 5 });
  assert.equal(severity, 'warning');
});

test('max-age reason reports whole days for fractional blame ages', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { reason } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: 2, strict: false }, { available: true, days: 3.5 });
  assert.match(reason, /3 days old/);
  assert.doesNotMatch(reason, /3\.5/);
});

test('max-age: uncommitted line is an error when age is enforced', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity, reason } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: 30, strict: false }, { available: true, days: null });
  assert.equal(severity, 'error');
  assert.match(reason, /uncommitted/);
});

test('max-age outside a git repo is skipped (age unavailable)', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: 1, strict: false }, { available: false, days: null });
  assert.equal(severity, 'warning');
});

test('--strict raises TODO warning to error', () => {
  const hit = HIT('TODO', '// TODO: fix', 4);
  const { severity } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: null, strict: true }, { available: false, days: null });
  assert.equal(severity, 'error');
});

test('--strict does not downgrade FIXME', () => {
  const hit = HIT('FIXME', '// FIXME: now', 4);
  const { severity } = evaluateHit(hit, { requireIssue: false, requireOwner: false, maxAgeDays: null, strict: true }, { available: false, days: null });
  assert.equal(severity, 'error');
});

test('clean TODO with all policies satisfied stays a warning', () => {
  const hit = HIT('TODO', '// TODO(@sultan): https://issues/1 fix', 4);
  const { severity } = evaluateHit(hit, { requireIssue: true, requireOwner: true, maxAgeDays: 365, strict: false }, { available: true, days: 10 });
  assert.equal(severity, 'warning');
});

test('compareFindings sorts by file, then line, then column', () => {
  const sorted = [
    { file: 'b.js', line: 1, column: 1 },
    { file: 'a.js', line: 10, column: 2 },
    { file: 'a.js', line: 2, column: 5 },
    { file: 'a.js', line: 2, column: 3 },
  ].sort(compareFindings);
  assert.deepEqual(
    sorted.map((f) => `${f.file}:${f.line}:${f.column}`),
    ['a.js:2:3', 'a.js:2:5', 'a.js:10:2', 'b.js:1:1'],
  );
});
