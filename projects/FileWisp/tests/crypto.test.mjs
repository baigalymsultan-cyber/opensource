import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveKey, encryptRecord, decryptRecord, sha256Hex, randomSalt, safeIterations, MIN_ITERATIONS, MAX_ITERATIONS } from '../lib/crypto.js';

test('encrypt/decrypt roundtrip', async () => {
  const salt = randomSalt();
  const key = await deriveKey('hunter2', salt);
  const plaintext = new TextEncoder().encode('attack at dawn');
  const record = await encryptRecord(key, plaintext);
  const decrypted = new Uint8Array(await decryptRecord(key, record));
  assert.deepEqual([...decrypted], [...plaintext]);
});

test('wrong password fails to decrypt', async () => {
  const salt = randomSalt();
  const key1 = await deriveKey('right', salt);
  const key2 = await deriveKey('wrong', salt);
  const record = await encryptRecord(key1, new Uint8Array([1, 2, 3]));
  await assert.rejects(() => decryptRecord(key2, record));
});

test('different salt yields different ciphertext', async () => {
  const key = await deriveKey('pw', randomSalt());
  const a = await encryptRecord(key, new Uint8Array([9]));
  const b = await encryptRecord(key, new Uint8Array([9]));
  assert.notDeepEqual([...new Uint8Array(a)], [...new Uint8Array(b)]);
});

test('ciphertext differs from plaintext (never stored raw)', async () => {
  const key = await deriveKey('pw', randomSalt());
  const pt = new TextEncoder().encode('SECRET-VALUE-1234567890');
  const ct = new Uint8Array(await encryptRecord(key, pt));
  const ptStr = new TextDecoder().decode(pt);
  const ctStr = Buffer.from(ct).toString('latin1');
  assert.ok(!ctStr.includes('SECRET-VALUE'));
  void ptStr;
});

test('deriveKey validation', async () => {
  await assert.rejects(() => deriveKey('', new Uint8Array(16)));
  await assert.rejects(() => deriveKey('pw', new Uint8Array(8)));
});

test('sha256Hex known vector', async () => {
  const hex = await sha256Hex(new TextEncoder().encode('abc'));
  assert.equal(hex, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('sha256Hex of empty input', async () => {
  const hex = await sha256Hex(new Uint8Array(0));
  assert.equal(hex, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('randomSalt length and uniqueness', () => {
  const a = randomSalt(32);
  const b = randomSalt(32);
  assert.equal(a.length, 32);
  assert.notDeepEqual([...a], [...b]);
});

test('safeIterations accepts in-range iteration counts unchanged', () => {
  assert.equal(safeIterations(MIN_ITERATIONS), MIN_ITERATIONS);
  assert.equal(safeIterations(250_000), 250_000);
  assert.equal(safeIterations(MAX_ITERATIONS), MAX_ITERATIONS);
});

test('safeIterations falls back on forged or malformed iteration counts', () => {
  const fallback = 250_000;
  // DoS attempt: astronomically expensive derivation
  assert.equal(safeIterations(1_000_000_000), fallback);
  assert.equal(safeIterations(MAX_ITERATIONS + 1), fallback);
  // Trivially cheap derivation (weakens the KDF)
  assert.equal(safeIterations(MIN_ITERATIONS - 1), fallback);
  assert.equal(safeIterations(1000), fallback);
  // Malformed / missing
  assert.equal(safeIterations(0), fallback);
  assert.equal(safeIterations(-5), fallback);
  assert.equal(safeIterations('999999'), fallback);
  assert.equal(safeIterations(undefined), fallback);
  assert.equal(safeIterations(NaN), fallback);
  assert.equal(safeIterations(12.5), fallback);
  // Custom fallback is honored
  assert.equal(safeIterations(1000, 300_000), 300_000);
});
