'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DETECTOR_TYPES, luhnCheck, compileCustomPattern, detect, redact, maskValue, copyPlan, resetState
} from '../redaction.js';

// ---------- luhnCheck ----------

test('luhnCheck accepts a valid Visa test number', () => {
  assert.strictEqual(luhnCheck('4111111111111111'), true);
});

test('luhnCheck accepts a valid spaced card number', () => {
  assert.strictEqual(luhnCheck('4111 1111 1111 1111'), true);
});

test('luhnCheck rejects a number with a bad checksum', () => {
  assert.strictEqual(luhnCheck('4111111111111112'), false);
});

test('luhnCheck is a pure checksum — short input can still pass', () => {
  // '42' passes Luhn (4*2=8, sum 8); length rules live in the card detector.
  assert.strictEqual(luhnCheck('42'), true);
});

// ---------- email ----------

test('detects a plain email', () => {
  const r = redact('contact me at ada@example.com please');
  assert.strictEqual(r.text, 'contact me at [REDACTED:email] please');
  assert.strictEqual(r.counts.email, 1);
});

test('detects multiple emails and counts them', () => {
  const r = redact('a@b.co and x.y+z@sub.example.org');
  assert.strictEqual(r.counts.email, 2);
  assert.ok(!r.text.includes('a@b.co'));
  assert.ok(!r.text.includes('x.y+z@sub.example.org'));
});

test('does not treat a bare word as an email', () => {
  const r = redact('just a word here');
  assert.deepStrictEqual(r.counts, {});
});

// ---------- ipv4 ----------

test('detects a valid IPv4 address', () => {
  const r = redact('server at 192.168.1.10 down');
  assert.strictEqual(r.text, 'server at [REDACTED:ipv4] down');
  assert.strictEqual(r.counts.ipv4, 1);
});

test('rejects out-of-range octets', () => {
  const r = redact('version 999.999.999.999 is not an IP');
  assert.strictEqual(r.counts.ipv4, undefined);
});

test('does not match inside a longer dotted number', () => {
  const r = redact('build 1.2.3.4.5 is not an IPv4');
  assert.strictEqual(r.counts.ipv4, undefined);
});

test('detects an IPv4 at the end of a sentence', () => {
  const r = redact('server at 10.0.0.1.');
  assert.strictEqual(r.text, 'server at [REDACTED:ipv4].');
  assert.strictEqual(r.counts.ipv4, 1);
});

test('detects an IPv4 followed by a port', () => {
  const r = redact('connect to 10.0.0.1:8080 now');
  assert.strictEqual(r.text, 'connect to [REDACTED:ipv4]:8080 now');
  assert.strictEqual(r.counts.ipv4, 1);
});

// ---------- uuid ----------

test('detects a UUID', () => {
  const r = redact('id: 550e8400-e29b-41d4-a716-446655440000 end');
  assert.strictEqual(r.text, 'id: [REDACTED:uuid] end');
  assert.strictEqual(r.counts.uuid, 1);
});

test('rejects a UUID with a bad hex digit', () => {
  const r = redact('id: 550e8400-e29b-41d4-z716-446655440000 end');
  assert.strictEqual(r.counts.uuid, undefined);
});

// ---------- card ----------

test('detects a Luhn-valid card number', () => {
  const r = redact('pay with 4111111111111111 today');
  assert.strictEqual(r.text, 'pay with [REDACTED:card] today');
  assert.strictEqual(r.counts.card, 1);
});

test('detects a card with spaces and dashes', () => {
  const r = redact('card: 4111 1111 1111 1111 and 4111-1111-1111-1111');
  assert.strictEqual(r.counts.card, 2);
});

test('a 16-digit number failing Luhn is not masked', () => {
  const r = redact('order 4111111111111112 shipped');
  assert.strictEqual(r.counts.card, undefined);
});

test('card beats uuid when a Luhn-valid number looks like a uuid', () => {
  // 16 hex digits passing Luhn: 0000 0000 0000 0000 is Luhn-valid (sum 0).
  const r = redact('ref 0000000000000000 ok');
  assert.strictEqual(r.counts.card, 1);
});

// ---------- apikey ----------

test('detects an sk- prefixed key', () => {
  const r = redact('key sk-abc123def456ghi789jkl');
  assert.strictEqual(r.counts.apikey, 1);
  assert.ok(r.text.includes('[REDACTED:apikey]'));
});

test('detects a ghp_ GitHub token', () => {
  const r = redact('token ghp_0123456789abcdefghij');
  assert.strictEqual(r.counts.apikey, 1);
});

test('detects an AKIA access key id', () => {
  const r = redact('aws AKIAIOSFODNN7EXAMPLE key');
  assert.strictEqual(r.counts.apikey, 1);
});

test('detects a bare 32+ char base64/hex token', () => {
  const r = redact('secret dGhpc2lzYXZlcnlsb25nc2VjcmV0dG9rZW5mb3J5b3UxMjM= end');
  assert.strictEqual(r.counts.apikey, 1);
});

test('does not flag short words or normal text', () => {
  const r = redact('plain english sentence with words');
  assert.deepStrictEqual(r.counts, {});
});

test('does not flag a 32-char token embedded in a path', () => {
  const r = redact('see /usr/local/share/verylongdirectorynamehere1234567890ab/doc');
  assert.strictEqual(r.counts.apikey, undefined);
});

// ---------- masking modes ----------

test('partial mode keeps the last 4 characters', () => {
  assert.strictEqual(maskValue('4111111111111111', 'partial', 'card'), '************1111');
});

test('partial mode fully masks values of 4 chars or fewer', () => {
  assert.strictEqual(maskValue('abc', 'partial', 'email'), '***');
});

test('placeholder mode uses [REDACTED:type]', () => {
  assert.strictEqual(maskValue('anything', 'placeholder', 'ipv4'), '[REDACTED:ipv4]');
});

test('partial mode end-to-end keeps card last four', () => {
  const r = redact('pay with 4111111111111111 today', { mode: 'partial' });
  assert.strictEqual(r.text, 'pay with ************1111 today');
});

// ---------- custom patterns ----------

test('custom pattern masks its matches under its name', () => {
  const r = redact('order #A-12345 confirmed', {
    customPatterns: [{ name: 'orderno', source: '#A-\\d{5}' }]
  });
  assert.strictEqual(r.text, 'order [REDACTED:orderno] confirmed');
  assert.strictEqual(r.counts.orderno, 1);
});

test('custom pattern takes priority over a builtin on the same span', () => {
  const r = redact('mail ada@example.com now', {
    customPatterns: [{ name: 'corp', source: '[A-Za-z0-9._%+-]+@example\\.com' }]
  });
  assert.strictEqual(r.counts.corp, 1);
  assert.strictEqual(r.counts.email, undefined);
});

test('compileCustomPattern rejects an empty name', () => {
  assert.throws(() => compileCustomPattern({ name: '  ', source: 'x' }), /non-empty name/);
});

test('compileCustomPattern rejects an invalid regex', () => {
  assert.throws(() => compileCustomPattern({ name: 'bad', source: '[unclosed' }), /Invalid regex/);
});

test('compileCustomPattern rejects a missing source', () => {
  assert.throws(() => compileCustomPattern({ name: 'ok' }), /non-empty regex source/);
});

// ---------- overlap resolution ----------

test('overlapping findings resolve to the earlier-starting one', () => {
  const r = redact('user@example.commmmm and more', {
    customPatterns: [{ name: 'wide', source: 'user@example\\.commmmm' }]
  });
  // 'wide' starts earlier than the email detector's match, so it wins.
  assert.strictEqual(r.counts.wide, 1);
});

test('detect returns findings sorted by position', () => {
  const f = detect('ip 10.0.0.1 then mail a@b.io end');
  assert.ok(f.length >= 2);
  for (let i = 1; i < f.length; i++) assert.ok(f[i].start > f[i - 1].start);
});

test('redact preserves text between findings', () => {
  const r = redact('a@b.io ... 10.0.0.1 ... e8400-e29b-41d4-a716-446655440000');
  assert.ok(r.text.includes(' ... '));
});

// ---------- edge cases ----------

test('empty input yields no findings', () => {
  const r = redact('');
  assert.strictEqual(r.text, '');
  assert.deepStrictEqual(r.counts, {});
});

test('non-string input yields no findings', () => {
  assert.deepStrictEqual(detect(null), []);
  assert.deepStrictEqual(detect(undefined), []);
  assert.deepStrictEqual(detect(42), []);
});

test('repeated redact calls are stable (no regex lastIndex leakage)', () => {
  const input = 'mail a@b.io ip 10.0.0.1';
  const first = redact(input);
  const second = redact(input);
  assert.strictEqual(first.text, second.text);
  assert.deepStrictEqual(first.counts, second.counts);
});

test('DETECTOR_TYPES lists the five builtins', () => {
  assert.deepStrictEqual(DETECTOR_TYPES, ['card', 'uuid', 'email', 'ipv4', 'apikey']);
});

// ---------- copyPlan: which clipboard path the environment gets ----------

test('copyPlan picks the async clipboard API on secure contexts', () => {
  const nav = { clipboard: { writeText: async () => {} } };
  assert.strictEqual(copyPlan(nav, {}), 'async-clipboard');
});

test('copyPlan falls back to execCommand when the clipboard API is missing (http)', () => {
  assert.strictEqual(copyPlan({}, { execCommand: () => true }), 'exec-command');
  assert.strictEqual(copyPlan(null, { execCommand: () => true }), 'exec-command');
  // clipboard present but writeText missing (older http browsers): still fallback
  assert.strictEqual(copyPlan({ clipboard: {} }, { execCommand: () => true }), 'exec-command');
});

test('copyPlan reports an explicit dead end when nothing can copy', () => {
  assert.strictEqual(copyPlan({}, {}), 'unavailable');
  assert.strictEqual(copyPlan(null, null), 'unavailable');
});

// ---------- reset ----------

// Scope note: redact() is pure, so this only proves the ENGINE keeps no
// state across calls. The UI wipe itself is resetState(), covered below.
test('redact on repeated calls reproduces the original result from scratch (engine statelessness)', () => {
  const input = 'a@b.io and 4111 1111 1111 1111 and sk-abcdefghijklmnopqrstu';
  const first = redact(input, { mode: 'placeholder' });
  const second = redact(input, { mode: 'placeholder' });
  assert.strictEqual(second.text, first.text);
  assert.deepStrictEqual(second.counts, first.counts);
  assert.deepStrictEqual(second.findings.map(f => [f.type, f.start, f.end]),
    first.findings.map(f => [f.type, f.start, f.end]));
});

test('resetState applied to a populated UI restores the input field and wipes the output', () => {
  // What the UI holds just before Reset is pressed.
  const ui = { input: 'mail a@b.io', output: 'mail [email]', counts: { email: 1 } };
  Object.assign(ui, resetState());
  assert.strictEqual(ui.input, '', 'input field is restored to empty');
  assert.strictEqual(ui.output, '', 'output is cleared');
  assert.deepStrictEqual(ui.counts, {}, 'detector counts are zeroed');
});
