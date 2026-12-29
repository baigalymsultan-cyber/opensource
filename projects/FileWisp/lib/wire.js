// FileWisp — wire protocol and chunk framing for the WebRTC DataChannel.
//
// Control messages are JSON:
//   { t: 'salt',   saltB64, iterations }   optional, before manifest (password mode)
//   { t: 'manifest', manifest }             file metadata + chunk hashes
//   { t: 'ack',    i }                      receiver confirmed chunk i
//   { t: 'done',   hashesVerified }         receiver confirmed full file
//   { t: 'cancelled' }                      sender aborted deliberately
//   { t: 'error',  code, message }
//
// Binary frames: [1-byte kind][4-byte chunk index, big-endian][payload]
//   kind 1 = raw payload, kind 2 = encrypted payload (AES-GCM record).

export const MSG = Object.freeze({
  SALT: 'salt',
  MANIFEST: 'manifest',
  ACK: 'ack',
  DONE: 'done',
  ERROR: 'error',
  CANCELLED: 'cancelled',
});

export const FRAME_KIND = Object.freeze({ RAW: 1, ENCRYPTED: 2 });

const HEADER_LENGTH = 5; // kind byte + uint32 index

/** Build a binary frame: [kind][index BE][payload]. Returns Uint8Array. */
export function frameChunk(kind, index, payload) {
  if (!Number.isInteger(index) || index < 0 || index > 0xffffffff) {
    throw new Error(`invalid chunk index: ${index}`);
  }
  const view = new Uint8Array(HEADER_LENGTH + payload.byteLength);
  view[0] = kind;
  new DataView(view.buffer).setUint32(1, index, false);
  view.set(new Uint8Array(payload), HEADER_LENGTH);
  return view;
}

/** Parse a binary frame. Returns { kind, index, payload: Uint8Array } (payload is a view). */
export function parseFrame(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < HEADER_LENGTH) {
    throw new Error('frame too short');
  }
  const kind = bytes[0];
  if (kind !== FRAME_KIND.RAW && kind !== FRAME_KIND.ENCRYPTED) {
    throw new Error(`unknown frame kind: ${kind}`);
  }
  const index = new DataView(buffer).getUint32(1, false);
  return { kind, index, payload: bytes.slice(HEADER_LENGTH) };
}

/** Parse a control message with a light schema check. */
export function parseControl(data) {
  const msg = JSON.parse(data);
  if (typeof msg !== 'object' || msg === null || typeof msg.t !== 'string') {
    throw new Error('malformed control message');
  }
  if (!Object.values(MSG).includes(msg.t)) {
    throw new Error(`unknown control type: ${msg.t}`);
  }
  return msg;
}

/** Chunk count for a file of given size. Zero bytes → 1 chunk. */
export function chunkCount(fileSize, chunkSize) {
  if (fileSize < 0 || chunkSize <= 0) throw new Error('bad sizes');
  return Math.max(1, Math.ceil(fileSize / chunkSize));
}
