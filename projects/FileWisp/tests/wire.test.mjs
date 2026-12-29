import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameChunk, parseFrame, parseControl, chunkCount, MSG, FRAME_KIND } from '../lib/wire.js';

test('frame roundtrip preserves kind, index and payload', () => {
  const payload = new Uint8Array([1, 2, 3, 250]);
  const frame = frameChunk(FRAME_KIND.RAW, 42, payload);
  const parsed = parseFrame(frame.buffer);
  assert.equal(parsed.kind, FRAME_KIND.RAW);
  assert.equal(parsed.index, 42);
  assert.deepEqual([...parsed.payload], [1, 2, 3, 250]);
});

test('frame index boundaries', () => {
  const p = new Uint8Array([0]);
  assert.equal(parseFrame(frameChunk(FRAME_KIND.RAW, 0, p).buffer).index, 0);
  assert.equal(parseFrame(frameChunk(FRAME_KIND.RAW, 0xffffffff, p).buffer).index, 0xffffffff);
  assert.throws(() => frameChunk(FRAME_KIND.RAW, -1, p));
  assert.throws(() => frameChunk(FRAME_KIND.RAW, 1.5, p));
});

test('frame rejects short and unknown buffers', () => {
  assert.throws(() => parseFrame(new Uint8Array(4).buffer));
  const bad = new Uint8Array([9, 0, 0, 0, 0, 1]);
  assert.throws(() => parseFrame(bad.buffer));
});

test('empty payload frame parses to empty payload', () => {
  const parsed = parseFrame(frameChunk(FRAME_KIND.ENCRYPTED, 7, new Uint8Array(0)).buffer);
  assert.equal(parsed.payload.byteLength, 0);
  assert.equal(parsed.kind, FRAME_KIND.ENCRYPTED);
});

test('parseControl accepts known types', () => {
  const msg = parseControl(JSON.stringify({ t: MSG.ACK, i: 3 }));
  assert.equal(msg.t, 'ack');
  assert.equal(msg.i, 3);
});

test('parseControl rejects malformed and unknown', () => {
  assert.throws(() => parseControl('not json'));
  assert.throws(() => parseControl('{"noType":1}'));
  assert.throws(() => parseControl('{"t":"bogus"}'));
  assert.throws(() => parseControl('null'));
});

test('chunkCount math', () => {
  assert.equal(chunkCount(0, 65536), 1);
  assert.equal(chunkCount(1, 65536), 1);
  assert.equal(chunkCount(65536, 65536), 1);
  assert.equal(chunkCount(65537, 65536), 2);
  assert.equal(chunkCount(200000, 65536), 4);
  assert.throws(() => chunkCount(10, 0));
  assert.throws(() => chunkCount(-1, 10));
});
