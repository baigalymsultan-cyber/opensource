// FileWisp — crypto layer.
// Optional password protection on top of WebRTC DTLS:
// PBKDF2-SHA256 key derivation + AES-256-GCM per-record encryption.
// Wire format for an encrypted record: [12-byte IV][ciphertext+16-byte GCM tag].

const IV_LENGTH = 12;
const DEFAULT_ITERATIONS = 250_000;
// Accepted range for peer-supplied PBKDF2 iteration counts. A forged SALT
// control message could otherwise force the receiver into an arbitrarily
// expensive (or trivially cheap) key derivation.
export const MIN_ITERATIONS = 100_000;
export const MAX_ITERATIONS = 2_000_000;

/** Validate an iteration count received over the wire. Out-of-range or
 *  malformed values fall back to the default instead of being trusted.
 *  The sender's own default (250_000) is inside the range, so legitimate
 *  transfers never hit the fallback. */
export function safeIterations(iterations, fallback = DEFAULT_ITERATIONS) {
  if (typeof iterations !== 'number' || !Number.isInteger(iterations)
    || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return fallback;
  }
  return iterations;
}

// WebCrypto: globalThis.crypto in browsers and Node 19+; on Node 18 it must be
// pulled from node:crypto.
const webcrypto = globalThis.crypto ?? (await import('node:crypto')).webcrypto;

/** Derive an AES-256-GCM CryptoKey from a password and salt. */
export async function deriveKey(password, salt, iterations = DEFAULT_ITERATIONS) {
  if (!password || typeof password !== 'string' || password.length === 0) {
    throw new Error('password must be a non-empty string');
  }
  if (!(salt instanceof Uint8Array) || salt.length < 16) {
    throw new Error('salt must be a Uint8Array of at least 16 bytes');
  }
  const base = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Encrypt bytes. Returns a single ArrayBuffer: [12-byte IV][ciphertext||tag]. */
export async function encryptRecord(key, plaintext) {
  const iv = webcrypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const ciphertext = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext,
  );
  const out = new Uint8Array(IV_LENGTH + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ciphertext), IV_LENGTH);
  return out.buffer;
}

/** Decrypt a record produced by encryptRecord. */
export async function decryptRecord(key, record) {
  const bytes = new Uint8Array(record);
  if (bytes.byteLength <= IV_LENGTH) {
    throw new Error('record too short');
  }
  const iv = bytes.slice(0, IV_LENGTH);
  const ciphertext = bytes.slice(IV_LENGTH);
  return webcrypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
}

/** SHA-256 hex digest of a chunk — used for manifest integrity. */
export async function sha256Hex(data) {
  const digest = await webcrypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Random salt for key derivation. */
export function randomSalt(length = 16) {
  return webcrypto.getRandomValues(new Uint8Array(length));
}
