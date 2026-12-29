// Unit tests for normalization and the detection engine.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, sameSpdxId } from '../lib/normalize.js';
import { detectFromText, detectFromHeaders, COVERAGE_THRESHOLD } from '../lib/detect.js';
import {
  MIT, MIT_PLAIN, ISC, ZERO_BSD, BSD_2, BSD_3, APACHE_2, GPL_2, GPL_3,
  LGPL_21, LGPL_3, MPL_2, UNLICENSE, CC0, BSL_1, spdxHeader,
} from './fixtures.js';

test('normalize: lowercase and whitespace collapse', () => {
  assert.equal(normalizeText('The SOFTWARE\n\t is   PROVIDED'), 'the software is provided');
});

test('normalize: curly quotes, straight quotes and backticks are stripped', () => {
  assert.equal(normalizeText('the \u201cSoftware\u201d \u2018AS IS\u2019 "as-is" `deal`'), 'the software as is as-is deal');
});

test('normalize: copyright lines are dropped, wrapped sentence lines survive', () => {
  const text = 'Copyright (c) 2026 Someone\nPERMISSION IS GRANTED\n\u00a9 2026 Other\nAll rights reserved.';
  assert.equal(normalizeText(text), 'permission is granted all rights reserved.');
  const iscLine = 'provided that the above\ncopyright notice and this permission notice appear in all copies.';
  assert.equal(normalizeText(iscLine), 'provided that the above copyright notice and this permission notice appear in all copies.');
  assert.equal(normalizeText('COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM'), 'copyright holders be liable for any claim');
});

test('normalize: empty and non-string input yields empty string', () => {
  assert.equal(normalizeText(''), '');
  assert.equal(normalizeText(undefined), '');
});

test('sameSpdxId compares case-insensitively', () => {
  assert.ok(sameSpdxId('mit', 'MIT'));
  assert.ok(!sameSpdxId('MIT', 'GPL-3.0'));
});

test('MIT: detected from real text with curly quotes, caps and copyright lines', () => {
  const result = detectFromText(MIT);
  assert.equal(result.status, 'detected');
  assert.equal(result.id, 'MIT');
  assert.equal(result.confidence, 1);
});

test('ISC: detected from real text', () => {
  const result = detectFromText(ISC);
  assert.deepEqual([result.status, result.id], ['detected', 'ISC']);
});

test('0BSD: detected from real text, not confused with ISC', () => {
  const result = detectFromText(ZERO_BSD);
  assert.deepEqual([result.status, result.id], ['detected', '0BSD']);
});

test('ISC text is never reported as 0BSD', () => {
  assert.equal(detectFromText(ISC).id, 'ISC');
});

test('BSD-2-Clause: detected from real text', () => {
  const result = detectFromText(BSD_2);
  assert.deepEqual([result.status, result.id], ['detected', 'BSD-2-Clause']);
});

test('BSD-3-Clause: detected from real text', () => {
  const result = detectFromText(BSD_3);
  assert.deepEqual([result.status, result.id], ['detected', 'BSD-3-Clause']);
});

test('BSD-2 text is never reported as BSD-3-Clause', () => {
  assert.notEqual(detectFromText(BSD_2).id, 'BSD-3-Clause');
});

test('Apache-2.0: detected from real text', () => {
  const result = detectFromText(APACHE_2);
  assert.deepEqual([result.status, result.id], ['detected', 'Apache-2.0']);
});

test('GPL-2.0: detected from real text', () => {
  const result = detectFromText(GPL_2);
  assert.deepEqual([result.status, result.id], ['detected', 'GPL-2.0']);
});

test('GPL-3.0: detected from real text', () => {
  const result = detectFromText(GPL_3);
  assert.deepEqual([result.status, result.id], ['detected', 'GPL-3.0']);
});

test('LGPL-2.1: detected from real text', () => {
  const result = detectFromText(LGPL_21);
  assert.deepEqual([result.status, result.id], ['detected', 'LGPL-2.1']);
});

test('LGPL-3.0: detected from real text', () => {
  const result = detectFromText(LGPL_3);
  assert.deepEqual([result.status, result.id], ['detected', 'LGPL-3.0']);
});

test('MPL-2.0: detected from real text', () => {
  const result = detectFromText(MPL_2);
  assert.deepEqual([result.status, result.id], ['detected', 'MPL-2.0']);
});

test('Unlicense: detected from real text', () => {
  const result = detectFromText(UNLICENSE);
  assert.deepEqual([result.status, result.id], ['detected', 'Unlicense']);
});

test('CC0-1.0: detected from real text', () => {
  const result = detectFromText(CC0);
  assert.deepEqual([result.status, result.id], ['detected', 'CC0-1.0']);
});

test('BSL-1.0: detected from real text, not confused with MIT', () => {
  const result = detectFromText(BSL_1);
  assert.deepEqual([result.status, result.id], ['detected', 'BSL-1.0']);
});

test('plain MIT text (straight quotes, other wrapping) also detected', () => {
  const result = detectFromText(MIT_PLAIN);
  assert.deepEqual([result.status, result.id, result.confidence], ['detected', 'MIT', 1]);
});

test('MIT text on a single line (newlines replaced by spaces) still detected', () => {
  const result = detectFromText(MIT_PLAIN.replace(/\n/g, ' '));
  assert.deepEqual([result.status, result.id], ['detected', 'MIT']);
});

test('truncated MIT (first paragraph only) is ambiguous, not guessed', () => {
  const firstParagraph = MIT_PLAIN.slice(0, MIT_PLAIN.indexOf('The above copyright notice'));
  const result = detectFromText(firstParagraph);
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.id, null);
  assert.ok(result.confidence > 0 && result.confidence < COVERAGE_THRESHOLD);
});

test('concatenated MIT + ISC is ambiguous with two candidates', () => {
  const result = detectFromText(`${MIT_PLAIN}\n\n${ISC}`);
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.id, null);
  const candidateIds = result.topCandidates.map((c) => c.id).sort();
  assert.deepEqual(candidateIds, ['ISC', 'MIT']);
});

test('empty text is ambiguous with zero confidence', () => {
  const result = detectFromText('');
  assert.deepEqual([result.status, result.id, result.confidence], ['ambiguous', null, 0]);
});

test('unknown custom text is ambiguous without candidates', () => {
  const result = detectFromText('Do whatever you want with this code, the author owes you nothing.');
  assert.equal(result.status, 'ambiguous');
  assert.deepEqual(result.topCandidates, []);
});

test('below-threshold detection reports the best coverage it saw', () => {
  const result = detectFromText(MIT_PLAIN.slice(0, 200));
  assert.equal(result.status, 'ambiguous');
  assert.ok(result.confidence < COVERAGE_THRESHOLD);
});

test('detectFromHeaders extracts SPDX-License-Identifier values', () => {
  const source = `// ${spdxHeader('MIT')}\nfunction main() {}\n# ${spdxHeader('Apache-2.0')}`;
  assert.deepEqual(detectFromHeaders(source), ['MIT', 'Apache-2.0']);
});

test('detectFromHeaders dedupes case-insensitively and keeps order', () => {
  const source = `/* ${spdxHeader('MIT')} */\n/* ${spdxHeader('mit')} */`;
  assert.deepEqual(detectFromHeaders(source), ['MIT']);
});

test('detectFromHeaders returns empty list when no header present', () => {
  assert.deepEqual(detectFromHeaders('plain code, no header'), []);
});
