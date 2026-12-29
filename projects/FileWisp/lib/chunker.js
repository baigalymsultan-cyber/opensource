// FileWisp — receiver-side chunk assembly with integrity verification.
// Tracks received chunks, verifies each against the manifest hash,
// and supports assembling only after every chunk is present.

import { sha256Hex } from './crypto.js';

export class ChunkAssembler {
  /**
   * @param manifest {name, size, mime, chunkSize, chunkHashes: string[]}
   * @param maxMemoryBytes {number} — if the file fits within this, chunks are
   *        kept in memory; larger files require streamAssemble() in the caller.
   */
  constructor(manifest, { maxMemoryBytes = 512 * 1024 * 1024 } = {}) {
    this.manifest = manifest;
    this.received = new Set();
    this.chunks = new Map();
    this.maxMemoryBytes = maxMemoryBytes;
  }

  get total() {
    return this.manifest.chunkHashes.length;
  }

  get progress() {
    return this.total === 0 ? 0 : this.received.size / this.total;
  }

  isComplete() {
    return this.received.size === this.total;
  }

  /**
   * Store and verify a chunk. Returns true if the chunk was new and valid,
   * false if it was a duplicate (already stored).
   * @throws on hash mismatch — the sender's data is corrupt.
   */
  async addChunk(index, bytes) {
    if (index < 0 || index >= this.total) {
      throw new Error(`chunk index out of range: ${index}`);
    }
    if (this.received.has(index)) return false;
    const hex = await sha256Hex(bytes);
    if (hex !== this.manifest.chunkHashes[index]) {
      throw new Error(`hash mismatch on chunk ${index}`);
    }
    this.chunks.set(index, bytes);
    this.received.add(index);
    return true;
  }

  /** True if the assembled file fits in the memory budget. */
  fitsInMemory() {
    return this.manifest.size <= this.maxMemoryBytes;
  }

  /** Assemble received chunks into a Blob. Requires isComplete() and in-memory mode. */
  assemble() {
    if (!this.isComplete()) {
      throw new Error('cannot assemble: chunks missing');
    }
    const parts = [];
    for (let i = 0; i < this.total; i++) {
      parts.push(this.chunks.get(i));
    }
    return new Blob(parts, { type: this.manifest.mime || 'application/octet-stream' });
  }

  /** Sorted list of missing chunk indices (used to request retransmission). */
  missing() {
    const out = [];
    for (let i = 0; i < this.total; i++) {
      if (!this.received.has(i)) out.push(i);
    }
    return out;
  }
}

/** Sender helper: builds the manifest for a File, hashing every chunk.
 *  A zero-byte file yields exactly one (empty) chunk. */
export async function buildManifest(file, chunkSize = 65536) {
  const { chunkCount } = await import('./wire.js');
  const n = chunkCount(file.size, chunkSize);
  const hashes = [];
  for (let i = 0; i < n; i++) {
    const offset = i * chunkSize;
    const slice = file.slice(offset, Math.min(offset + chunkSize, file.size));
    hashes.push(await sha256Hex(await slice.arrayBuffer()));
  }
  return {
    name: file.name,
    size: file.size,
    mime: file.type || 'application/octet-stream',
    chunkSize,
    chunkHashes: hashes,
    totalChunks: n,
  };
}
