// FileWisp — transfer engine, transport-agnostic.
// The transport is any object with the DataChannel-ish surface:
//   send(data: ArrayBuffer|Uint8Array|string), binaryType support,
//   plus events wired by the caller via .ondata / state callbacks.
// This keeps the protocol logic testable without a real WebRTC stack.

import { deriveKey, encryptRecord, decryptRecord, randomSalt, safeIterations } from './crypto.js';
import { MSG, FRAME_KIND, frameChunk, parseFrame, parseControl } from './wire.js';
import { ChunkAssembler } from './chunker.js';

const CHUNK_SIZE = 64 * 1024;
// Stop pushing when the buffered amount crosses this; resume on the low event.
const HIGH_WATER = 4 * 1024 * 1024;
const LOW_WATER = 512 * 1024;
// Abort the transfer after this long without receiver progress (ACK watchdog).
const STALL_TIMEOUT_MS = 30_000;

export const SESSION_STATE = Object.freeze({
  IDLE: 'idle',       // constructed, run() not called yet
  ACTIVE: 'active',   // transfer in progress
  DONE: 'done',       // completed successfully
  FAILED: 'failed',   // aborted (peer error or watchdog)
});

/** Decide how to treat an incoming peer connection given the sender's
 *  session state. While a transfer is ACTIVE a second connection would
 *  interleave chunks and corrupt the stop-and-wait ack cursor, so it is
 *  politely declined instead of accepted. */
export function incomingConnectionDecision(sessionState) {
  return sessionState === SESSION_STATE.ACTIVE ? 'reject' : 'accept';
}

/** Which sender status survives the channel's `close` event. A deliberate
 *  cancel (and a completed transfer) are terminal: closing the transport
 *  always fires `close`, and that event must not rewrite the status into an
 *  error. Any other status means the receiver vanished — show the generic
 *  session-over message. */
export function statusAfterChannelClose(currentKey) {
  return currentKey === 'transferCancelled' || currentKey === 'transferComplete'
    ? currentKey
    : 'linkExpired';
}

export class SenderSession {
  /**
   * @param transport {RTCDataChannel-like} must support send(), bufferedAmount,
   *        and setHandlers({ onmessage, onbufferedamountlow }).
   * @param file {File|Blob}
   * @param onprogress {Function} (sentChunks, totalChunks)
   * @param password {string} optional
   * @param stallTimeoutMs {number} abort when no receiver progress for this long
   */
  constructor(transport, file, { onprogress = () => {}, password = null, chunkSize = CHUNK_SIZE, stallTimeoutMs = STALL_TIMEOUT_MS } = {}) {
    this.transport = transport;
    this.file = file;
    this.onprogress = onprogress;
    this.password = password;
    this.chunkSize = chunkSize;
    this.stallTimeoutMs = stallTimeoutMs;
    this.stallTimer = null;
    this.failError = null;
    this.acked = 0; // highest contiguously acked chunk
    this.key = null;
    this.salt = null;
    this.stopped = false;
    this.state = SESSION_STATE.IDLE;
  }

  async run() {
    if (this.state === SESSION_STATE.ACTIVE) {
      throw new Error('session already active');
    }
    if (this.failError) throw this.failError; // failed before run() finished starting
    this.state = SESSION_STATE.ACTIVE;
    const { chunkCount } = await import('./wire.js');
    const { buildManifest } = await import('./chunker.js');
    const manifest = await buildManifest(this.file, this.chunkSize);
    const total = manifest.totalChunks;
    this.total = total;

    if (this.password) {
      this.salt = randomSalt();
      this.key = await deriveKey(this.password, this.salt);
      this.transport.send(JSON.stringify({
        t: MSG.SALT,
        saltB64: btoa(String.fromCharCode(...this.salt)),
        iterations: 250000,
      }));
    }

    // Inline manifest: hashes are computed on the fly per chunk.
    this.transport.send(JSON.stringify({
      t: MSG.MANIFEST,
      manifest,
    }));

    return new Promise((resolve, reject) => {
      // fail() may have fired while run() was still awaiting its imports —
      // settle immediately instead of arming a watchdog for a dead session.
      if (this.failError) {
        reject(this.failError);
        return;
      }
      this.resolve = resolve;
      this.reject = reject;
      this.armStallWatchdog();
      this.pump();
    });
  }

  async pump() {
    if (this.stopped) return;
    while (this.acked < this.total && this.transport.bufferedAmount < HIGH_WATER) {
      await this.sendChunk(this.acked); // send one ahead of the ack cursor
      // Wait for ack before advancing: simple stop-and-wait keeps the
      // resume point exact. Throughput stays fine on a data channel.
      await new Promise((r) => { this.ackWaiter = r; });
      if (this.stopped) return;
    }
    if (this.acked >= this.total) {
      this.clearStallWatchdog();
      this.transport.send(JSON.stringify({ t: MSG.DONE }));
      this.state = SESSION_STATE.DONE;
      this.resolve?.();
      this.resolve = null;
      this.reject = null;
    }
  }

  async sendChunk(index) {
    const offset = index * this.chunkSize;
    const end = Math.min(offset + this.chunkSize, this.file.size);
    const bytes = new Uint8Array(await this.file.slice(offset, end).arrayBuffer());
    if (this.key) {
      const record = await encryptRecord(this.key, bytes);
      this.transport.send(frameChunk(FRAME_KIND.ENCRYPTED, index, record));
    } else {
      this.transport.send(frameChunk(FRAME_KIND.RAW, index, bytes));
    }
  }

  handleControl(raw) {
    let msg;
    try {
      msg = parseControl(raw);
    } catch {
      return;
    }
    if (msg.t === MSG.ACK) {
      if (Number.isInteger(msg.i) && msg.i >= this.acked && msg.i < this.total) {
        this.acked = msg.i + 1;
        this.onprogress(this.acked, this.total);
        this.armStallWatchdog(); // progress: re-arm the watchdog
        if (this.ackWaiter) {
          const w = this.ackWaiter;
          this.ackWaiter = null;
          w();
        }
      }
    } else if (msg.t === MSG.ERROR && this.reject) {
      const err = new Error(`receiver error: ${msg.code || 'unknown'}`);
      this.stop();
      this.state = SESSION_STATE.FAILED;
      this.reject(err);
    }
  }

  handleBinary(buffer) {
    // Sender only receives control messages; binary from receiver is ignored.
    try {
      const { kind } = parseFrame(buffer);
      void kind; // ignored deliberately
    } catch {
      /* ignore malformed frames */
    }
  }

  /** Abort after stallTimeoutMs without an ACK: a silent receiver (closed
   *  tab, dead network) would otherwise hang the sender forever. Closes the
   *  channel so both sides release the connection. */
  armStallWatchdog() {
    this.clearStallWatchdog();
    this.stallTimer = setTimeout(() => {
      const err = new Error(`transfer stalled: no receiver progress for ${this.stallTimeoutMs} ms`);
      err.code = 'stalled';
      this.stop();
      this.state = SESSION_STATE.FAILED;
      try {
        this.transport.close?.();
      } catch { /* already closed */ }
      this.reject?.(err);
      this.resolve = null;
      this.reject = null;
    }, this.stallTimeoutMs);
  }

  clearStallWatchdog() {
    clearTimeout(this.stallTimer);
    this.stallTimer = null;
  }

  /** Fail the session immediately instead of waiting for the stall watchdog.
   *  Called when the underlying connection drops while the transfer is
   *  ACTIVE: without it the sender would sit in ACTIVE for up to
   *  stallTimeoutMs, rejecting legitimate reconnects with `busy`. */
  fail(code = 'connection-lost', message = 'connection lost') {
    if (this.state !== SESSION_STATE.ACTIVE) return false;
    const err = new Error(message);
    err.code = code;
    // Stored before stop()/state changes so a fail() racing run()'s async
    // startup (reject not yet assigned) still settles the run() promise.
    this.failError = err;
    this.stop();
    this.state = SESSION_STATE.FAILED;
    try {
      this.transport.close?.();
    } catch { /* already closed */ }
    this.reject?.(err);
    this.resolve = null;
    this.reject = null;
    return true;
  }

  stop() {
    this.stopped = true;
    this.clearStallWatchdog();
    if (this.ackWaiter) {
      const w = this.ackWaiter;
      this.ackWaiter = null;
      w();
    }
  }

  /** Sender-initiated abort: the user pressed Cancel mid-transfer. Same
   *  machinery as fail() (state machine → FAILED, channel closed so the
   *  receiver notices instead of stalling), but a distinct error code so
   *  the UI can show "cancelled" rather than a failure. The receiver is
   *  told why the channel is dying while it can still hear it, so it can
   *  distinguish a deliberate cancel from a silent sender crash. */
  cancel() {
    if (this.state !== SESSION_STATE.ACTIVE) return false;
    try {
      this.transport.send(JSON.stringify({ t: MSG.CANCELLED }));
    } catch { /* channel already dead: the close event informs the receiver */ }
    return this.fail('cancelled', 'transfer cancelled by sender');
  }
}

export class ReceiverSession {
  /**
   * @param transport {RTCDataChannel-like}
   * @param onprogress {Function} (receivedChunks, totalChunks)
   * @param password {string} optional — must match the sender's
   * @param getPassword {Function} optional — async, called when the sender's
   *   SALT arrives and no password is set; resolves with the entered password
   * @param oncomplete {Function} optional — called when the transfer completes
   * @param oncancelled {Function} optional — called when the sender aborts
   */
  constructor(transport, { onprogress = () => {}, password = null, getPassword = null, oncomplete = () => {}, oncancelled = () => {} } = {}) {
    this.transport = transport;
    this.onprogress = onprogress;
    this.password = password;
    this.getPassword = getPassword;
    this.oncomplete = oncomplete;
    this.oncancelled = oncancelled;
    this.cancelled = false; // sender sent a CANCELLED control message
    this.key = null;
    this.assembler = null;
    this.complete = false;
  }

  async handleControl(raw) {
    let msg;
    try {
      msg = parseControl(raw);
    } catch {
      return;
    }
    if (msg.t === MSG.SALT) {
      let pwd = this.password;
      if (pwd == null && this.getPassword) pwd = await this.getPassword();
      if (!pwd) return; // no password available; sender fails on decrypt
      this.password = pwd;
      const salt = Uint8Array.from(atob(msg.saltB64), (c) => c.charCodeAt(0));
      // Never trust the wire's iteration count blindly (forged SALT could
      // make derivation arbitrarily expensive); out-of-range falls back.
      this.key = await deriveKey(pwd, salt, safeIterations(msg.iterations));
    } else if (msg.t === MSG.MANIFEST) {
      this.assembler = new ChunkAssembler(msg.manifest);
    } else if (msg.t === MSG.DONE) {
      this.complete = this.assembler !== null && this.assembler.isComplete();
      if (this.complete) this.oncomplete();
    } else if (msg.t === MSG.CANCELLED) {
      // Sender aborted deliberately: distinguish this from a silent crash.
      this.cancelled = true;
      this.oncancelled();
    }
  }

  /** Handle an incoming binary frame. Returns {index, ok, duplicate} or {index, error}. */
  async handleBinary(buffer) {
    if (!this.assembler) throw new Error('chunk before manifest');
    let frame;
    try {
      frame = parseFrame(buffer);
    } catch (e) {
      return { index: -1, error: e.message };
    }
    let bytes = frame.payload;
    if (frame.kind === FRAME_KIND.ENCRYPTED) {
      if (!this.key) return { index: frame.index, error: 'encrypted chunk but no key' };
      try {
        bytes = new Uint8Array(await decryptRecord(this.key, bytes));
      } catch {
        this.transport?.send?.(JSON.stringify({ t: MSG.ERROR, code: 'decrypt-failed' }));
        return { index: frame.index, error: 'decrypt-failed' };
      }
    }
    try {
      const added = await this.assembler.addChunk(frame.index, bytes);
      if (added) {
        this.onprogress(this.assembler.received.size, this.assembler.total);
        this.transport.send(JSON.stringify({ t: MSG.ACK, i: frame.index }));
      }
      return { index: frame.index, ok: true, duplicate: !added };
    } catch (e) {
      return { index: frame.index, error: e.message };
    }
  }

  /** The received file as a Blob, if complete. */
  getFile() {
    if (!this.assembler || !this.assembler.isComplete()) return null;
    return this.assembler.assemble();
  }
}

/** Attach a data channel to a session's handlers and wire control/binary routing.
 *  Messages are processed strictly in arrival order (a SALT must finish
 *  deriving the key before the first encrypted chunk is handled), and
 *  handler exceptions are surfaced as ERROR control messages instead of
 *  silent unhandled rejections. */
export function wireChannel(channel, session) {
  let tail = Promise.resolve();
  channel.onmessage = (event) => {
    tail = tail.then(async () => {
      try {
        if (typeof event.data === 'string') {
          await session.handleControl(event.data);
        } else {
          await session.handleBinary(event.data);
        }
      } catch (e) {
        console.error('FileWisp channel handler error:', e);
        try {
          channel.send(JSON.stringify({ t: 'error', code: 'handler-error', message: String(e.message || e) }));
        } catch { /* channel closed */ }
      }
    });
  };
  return channel;
}
