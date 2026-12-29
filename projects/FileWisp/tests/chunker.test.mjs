import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChunkAssembler, buildManifest } from '../lib/chunker.js';

const CHUNK = 16;
const data = new Uint8Array(50).map((_, i) => (i * 7) % 251);

function fakeFile(bytes, name = 'test.bin') {
  return {
    name,
    size: bytes.byteLength,
    type: 'application/x-test',
    slice(start, end) {
      const out = bytes.slice(start, end);
      return { arrayBuffer: async () => out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) };
    },
  };
}

const manifest = await buildManifest(fakeFile(data), CHUNK);

test('buildManifest hashes every chunk and reports count', () => {
  assert.equal(manifest.totalChunks, Math.ceil(50 / CHUNK));
  assert.equal(manifest.chunkHashes.length, manifest.totalChunks);
  assert.equal(manifest.name, 'test.bin');
  assert.equal(manifest.size, 50);
  assert.ok(manifest.chunkHashes.every((h) => /^[0-9a-f]{64}$/.test(h)));
});

test('assembler accepts, dedupes and assembles', async () => {
  const a = new ChunkAssembler(manifest);
  assert.equal(await a.addChunk(0, data.slice(0, CHUNK)), true);
  assert.equal(await a.addChunk(0, data.slice(0, CHUNK)), false); // duplicate
  assert.equal(a.isComplete(), false);
  assert.throws(() => a.assemble(), /chunks missing/);
});

test('assembler assembles full file byte-for-byte', async () => {
  const a = new ChunkAssembler(manifest);
  for (let i = 0; i < manifest.totalChunks; i++) {
    await a.addChunk(i, data.slice(i * CHUNK, Math.min((i + 1) * CHUNK, data.length)));
  }
  assert.ok(a.isComplete());
  const blob = a.assemble();
  const got = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual([...got], [...data]);
  assert.equal(blob.type, 'application/x-test');
});

test('assembler rejects corrupted chunk (hash mismatch)', async () => {
  const a = new ChunkAssembler(manifest);
  const bad = data.slice(0, CHUNK);
  bad[3] ^= 0xff;
  await assert.rejects(() => a.addChunk(0, bad), /hash mismatch/);
  assert.equal(a.received.size, 0);
});

test('assembler rejects out-of-range index', async () => {
  const a = new ChunkAssembler(manifest);
  await assert.rejects(() => a.addChunk(99, data.slice(0, CHUNK)));
  await assert.rejects(() => a.addChunk(-1, data.slice(0, CHUNK)));
});

test('missing() reports gaps correctly', async () => {
  const a = new ChunkAssembler(manifest);
  await a.addChunk(1, data.slice(CHUNK, 2 * CHUNK));
  await a.addChunk(3, data.slice(3 * CHUNK, 4 * CHUNK));
  assert.deepEqual(a.missing(), [0, 2, 4].filter((i) => i < a.total));
});

test('progress reflects received share', async () => {
  const a = new ChunkAssembler(manifest);
  assert.equal(a.progress, 0);
  await a.addChunk(0, data.slice(0, CHUNK));
  assert.equal(a.progress, 1 / a.total);
});
