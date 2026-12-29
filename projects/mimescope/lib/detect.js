/**
 * mimescope — real file-type detection from magic bytes.
 */

import { SIGNATURES, matchSignature } from './signatures.js';

/** How many leading bytes to read/match against. */
export const SNIFF_LIMIT = 8192;

/**
 * Detect the real type of a buffer.
 * @param {Buffer|Uint8Array} buf leading bytes of the file (see SNIFF_LIMIT)
 * @returns {{id: string, label: string, ext: string, mime: string}|null}
 */
export function detect(buf) {
  if (!buf || buf.length === 0) return null;
  for (const sig of SIGNATURES) {
    if (matchSignature(buf, sig)) {
      return { id: sig.id, label: sig.label, ext: sig.ext, mime: sig.mime };
    }
  }
  return null;
}
