import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SenderSession, ReceiverSession, wireChannel, incomingConnectionDecision, statusAfterChannelClose, SESSION_STATE } from '../lib/transfer.js';

const CHUNK = 16;

// In-memory pair of channels with the DataChannel surface used by the sessions.
function mockPair() {
  const A = {};
  const B = {};
  const mk = (channel, peerChannel) => {
    channel.bufferedAmount = 0;
    channel.onmessage = null;
    channel.send = (data) => {
      // Deliver asynchronously, like a real channel.
      queueMicrotask(() => {
        const msg = typeof data === 'string'
          ? data
          : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        peerChannel.onmessage?.({ data: msg });
      });
    };
  };
  A.channel = {};
  B.channel = {};
  mk(A.channel, B.channel);
  mk(B.channel, A.channel);
  return { A, B };
}

function fakeFile(bytes, name = 'photo.bin', type = 'image/png') {
  return {
    name,
    size: bytes.byteLength,
    type,
    slice(start, end) {
      const out = bytes.slice(start, end);
      return { arrayBuffer: async () => out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) };
    },
  };
}

async function runTransfer(bytes, { password = null, name = 'photo.bin' } = {}) {
  const { A, B } = mockPair();
  const file = fakeFile(bytes, name);
  const sender = new SenderSession(A.channel, file, { password, chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, { password });

  let senderProgress = [];
  sender.onprogress = (d, t) => senderProgress.push([d, t]);
  let receiverProgress = [];
  receiver.onprogress = (d, t) => receiverProgress.push([d, t]);

  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);

  const runP = sender.run();
  await runP;
  assert.ok(receiver.complete, 'receiver marked complete');
  const blob = receiver.getFile();
  assert.ok(blob, 'blob assembled');
  const got = new Uint8Array(await blob.arrayBuffer());
  assert.equal(got.length, bytes.length);
  assert.deepEqual([...got], [...bytes]);
  assert.equal(blob.type, 'image/png');
  return { sender, receiver, senderProgress, receiverProgress, manifest: receiver.assembler.manifest };
}

test('plain transfer end-to-end over mock channel', async () => {
  const bytes = new Uint8Array(50).map((_, i) => (i * 11) % 253);
  const { sender, receiverProgress, manifest } = await runTransfer(bytes);
  assert.equal(sender.acked, sender.total);
  assert.equal(manifest.name, 'photo.bin');
  assert.equal(receiverProgress.at(-1)[0], receiverProgress.at(-1)[1]);
});


// F-3 regression: a dropped receiver channel must fail the sender session
// immediately (error.code 'connection-lost'), not leave it ACTIVE until the
// stall watchdog — which made legitimate reconnects get `busy` for up to 30 s.
test('connection drop mid-transfer fails session immediately and unblocks reconnect', async () => {
  const { A } = mockPair();
  const file = fakeFile(new Uint8Array(40));
  // No receiver wired: the channel goes silent, like a vanished peer.
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK, stallTimeoutMs: 30_000 });
  const runP = sender.run();
  assert.equal(incomingConnectionDecision(sender.state), 'reject');

  // The channel's close event fires mid-transfer (app.js calls fail() here).
  const closedAt = process.hrtime.bigint();
  sender.fail('connection-lost', 'receiver connection lost');
  await assert.rejects(runP, (e) => e.code === 'connection-lost');
  const elapsedMs = Number(process.hrtime.bigint() - closedAt) / 1e6;

  assert.equal(sender.state, SESSION_STATE.FAILED);
  assert.ok(elapsedMs < 5000, `failed in ${elapsedMs.toFixed(0)} ms, well under the watchdog`);
  // The busy window is closed: the next connection is accepted again.
  assert.equal(incomingConnectionDecision(sender.state), 'accept');
});

test('fail() is a no-op once the session is no longer ACTIVE', async () => {
  const bytes = new Uint8Array(30).fill(7);
  const { sender } = await runTransfer(bytes);
  assert.equal(sender.state, SESSION_STATE.DONE);
  assert.equal(sender.fail('connection-lost'), false);
  assert.equal(sender.state, SESSION_STATE.DONE);
});

test('password-protected transfer end-to-end', async () => {
  const bytes = new TextEncoder().encode('TOP SECRET attachment payload 1234567890');
  const { sender, receiver } = await runTransfer(bytes, { password: 's3cret', name: 'notes.txt' });
  assert.equal(sender.key !== null, true);
  assert.equal(receiver.key !== null, true);
  const blob = receiver.getFile();
  const got = new TextDecoder().decode(await blob.arrayBuffer());
  assert.equal(got, 'TOP SECRET attachment payload 1234567890');
});

test('receiver with wrong password cannot read chunks', async () => {
  const bytes = new TextEncoder().encode('classified data payload');
  const { A, B } = mockPair();
  const file = fakeFile(bytes, 'secret.txt');
  const sender = new SenderSession(A.channel, file, { password: 'right', chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, { password: 'WRONG' });
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  await assert.rejects(sender.run(), /decrypt-failed/);
  assert.equal(receiver.getFile(), null);
});

test('duplicate chunk delivery does not double-count', async () => {
  const bytes = new Uint8Array(CHUNK).fill(7);
  const { A, B } = mockPair();
  const file = fakeFile(bytes, 'dup.bin');
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, {});
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  await sender.run();
  const before = receiver.assembler.received.size;
  const { frameChunk, FRAME_KIND } = await import('../lib/wire.js');
  const res = await receiver.handleBinary(frameChunk(FRAME_KIND.RAW, 0, bytes).buffer);
  assert.equal(res.duplicate, true);
  assert.equal(receiver.assembler.received.size, before);
});

test('receiver prompts for password on SALT and fires oncomplete', async () => {
  const bytes = new TextEncoder().encode('prompted password transfer payload');
  const { A, B } = mockPair();
  const file = fakeFile(bytes, 'prompt.txt');
  const sender = new SenderSession(A.channel, file, { password: 'pw123', chunkSize: CHUNK });
  let prompted = 0;
  let completed = false;
  const receiver = new ReceiverSession(B.channel, {
    getPassword: async () => { prompted++; return 'pw123'; },
    oncomplete: () => { completed = true; },
  });
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  await sender.run();
  assert.equal(prompted, 1);
  assert.equal(completed, true);
  const got = new TextDecoder().decode(await receiver.getFile().arrayBuffer());
  assert.equal(got, 'prompted password transfer payload');
});

test('empty file transfers as a single empty chunk', async () => {
  const bytes = new Uint8Array(0);
  const { A, B } = mockPair();
  const file = fakeFile(bytes, 'empty.dat');
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, {});
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  await sender.run();
  const blob = receiver.getFile();
  assert.ok(blob);
  assert.equal(blob.size, 0);
});

test('manifest sent before chunks (receiver rejects chunk before manifest)', async () => {
  const noManifestReceiver = new ReceiverSession(mockPair().B.channel, {});
  await assert.rejects(
    () => noManifestReceiver.handleBinary(new Uint8Array(10).buffer),
    /chunk before manifest/,
  );
});

test('ACK watchdog aborts with a stalled error and closes the channel when the receiver goes silent', async () => {
  const { A } = mockPair();
  const file = fakeFile(new Uint8Array(CHUNK).fill(1), 'stall.bin');
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK, stallTimeoutMs: 50 });
  let closed = false;
  A.channel.close = () => { closed = true; };
  A.channel.onmessage = null; // receiver never answers -> no ACK ever arrives
  await assert.rejects(sender.run(), (err) => {
    assert.equal(err.code, 'stalled');
    assert.match(err.message, /stalled/);
    return true;
  });
  assert.equal(closed, true, 'transport closed on stall');
  assert.equal(sender.stopped, true);
});

test('receiver ignores forged SALT iteration counts (falls back to default)', async () => {
  const bytes = new Uint8Array(30).map((_, i) => (i * 7) % 251);
  const { A, B } = mockPair();
  const file = fakeFile(bytes, 'forged.bin');
  const sender = new SenderSession(A.channel, file, { password: 'pw', chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, { password: 'pw' });
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  // Sabotage the SALT message in transit: a huge iteration count must not
  // be trusted by the receiver.
  const origSend = A.channel.send;
  A.channel.send = (data) => {
    if (typeof data === 'string' && data.includes('"salt"')) {
      const msg = JSON.parse(data);
      msg.iterations = 1_000_000_000; // forged DoS value
      data = JSON.stringify(msg);
    }
    origSend(data); // original mock delivery (converts binary to ArrayBuffer)
  };
  await sender.run(); // completes: receiver used the safe default instead
  assert.ok(receiver.getFile(), 'file assembled despite forged iterations');
  assert.equal(receiver.complete, true);
});

test('active sender session rejects duplicate peer connections (state machine)', async () => {
  const { A } = mockPair();
  const bytes = new Uint8Array(CHUNK * 2).map((_, i) => (i * 13) % 249);
  const file = fakeFile(bytes, 'busy.bin');
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK });

  // Idle: a first connection is accepted.
  assert.equal(sender.state, SESSION_STATE.IDLE);
  assert.equal(incomingConnectionDecision(sender.state), 'accept');

  // Suppress acks so the session stays mid-transfer.
  A.channel.onmessage = null;
  const runP = sender.run();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(sender.state, SESSION_STATE.ACTIVE);
  assert.equal(incomingConnectionDecision(sender.state), 'reject',
    'a second peer must be declined while a transfer is running');
  await assert.rejects(() => sender.run(), /session already active/);

  // Resume the transfer by feeding acks back in; state flips to done.
  for (let i = 0; i < sender.total; i++) {
    sender.handleControl(JSON.stringify({ t: 'ack', i }));
    await new Promise((r) => setTimeout(r, 5));
  }
  await runP;
  assert.equal(sender.state, SESSION_STATE.DONE);
  assert.equal(incomingConnectionDecision(sender.state), 'accept');
});

test('failed sender session accepts new peers again', async () => {
  const { A } = mockPair();
  const sender = new SenderSession(A.channel, fakeFile(new Uint8Array(CHUNK), 'fail.bin'),
    { chunkSize: CHUNK, stallTimeoutMs: 20 });
  A.channel.onmessage = null;
  await assert.rejects(sender.run(), /stalled/);
  assert.equal(sender.state, SESSION_STATE.FAILED);
  assert.equal(incomingConnectionDecision(sender.state), 'accept');
});

test('cancel() aborts an active transfer with code cancelled and closes the channel', async () => {
  const { A } = mockPair();
  const file = fakeFile(new Uint8Array(CHUNK).fill(3), 'cancel.bin');
  const sender = new SenderSession(A.channel, file, { chunkSize: CHUNK, stallTimeoutMs: 30_000 });
  A.channel.onmessage = null; // receiver silent: transfer stays mid-flight
  let closed = false;
  A.channel.close = () => { closed = true; };

  const runP = sender.run();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(sender.state, SESSION_STATE.ACTIVE);

  sender.cancel();
  await assert.rejects(runP, (e) => {
    assert.equal(e.code, 'cancelled');
    assert.match(e.message, /cancelled/);
    return true;
  });
  assert.equal(sender.state, SESSION_STATE.FAILED);
  assert.equal(closed, true, 'transport closed so the receiver notices immediately');
  assert.equal(sender.stopped, true, 'pump loop and watchdog stopped');
  // The busy window is closed: new peers are accepted again.
  assert.equal(incomingConnectionDecision(sender.state), 'accept');
});

test('cancel() is a no-op once the transfer has completed', async () => {
  const bytes = new Uint8Array(CHUNK).fill(9);
  const { A, B } = mockPair();
  const sender = new SenderSession(A.channel, fakeFile(bytes, 'done.bin'), { chunkSize: CHUNK });
  const receiver = new ReceiverSession(B.channel, {});
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  await sender.run();
  assert.equal(sender.state, SESSION_STATE.DONE);
  assert.equal(sender.cancel(), false, 'cancel after DONE does not touch the state machine');
  assert.equal(sender.state, SESSION_STATE.DONE);
});

test('cancel() before completion never marks the receiver complete', async () => {
  const { A, B } = mockPair();
  const sender = new SenderSession(A.channel, fakeFile(new Uint8Array(CHUNK * 2), 'nodone.bin'),
    { chunkSize: CHUNK, stallTimeoutMs: 30_000 });
  const receiver = new ReceiverSession(B.channel, {});
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  // Swallow ACKs before run(): the receiver still gets chunks, but the
  // stop-and-wait sender never advances — deterministic mid-flight state
  // (mock delivery is microtask-fast, so a late pause races completion).
  B.channel.send = () => {};
  const runP = sender.run();
  await new Promise((r) => setTimeout(r, 10));
  sender.cancel();
  await assert.rejects(runP, (e) => {
    assert.equal(e.code, 'cancelled');
    return true;
  });
  await new Promise((r) => setTimeout(r, 20)); // let queued messages drain
  assert.equal(receiver.complete, false, 'receiver never marks a cancelled transfer complete');
  assert.equal(receiver.getFile(), null);
});

// ---------- statusAfterChannelClose: the terminal-cancel guard ----------

// Blocker regression: closing the transport always fires a channel 'close'
// event — including right after a deliberate cancel. That event must not
// rewrite the just-shown "Transfer cancelled" into an error.
test('a cancelled status survives the close event that cancel itself triggers', () => {
  assert.equal(statusAfterChannelClose('transferCancelled'), 'transferCancelled');
  assert.equal(statusAfterChannelClose('transferComplete'), 'transferComplete');
});

test('a close without cancel still shows the session-over error as before', () => {
  assert.equal(statusAfterChannelClose('receiverConnected'), 'linkExpired');
  assert.equal(statusAfterChannelClose('waitingReceiver'), 'linkExpired');
  assert.equal(statusAfterChannelClose(null), 'linkExpired');
});

// ---------- receiver learns about a deliberate cancel ----------

test('cancel() announces the abort to the receiver before closing the channel', async () => {
  const { A, B } = mockPair();
  const sender = new SenderSession(A.channel, fakeFile(new Uint8Array(CHUNK * 2), 'announce.bin'),
    { chunkSize: CHUNK, stallTimeoutMs: 30_000 });
  let cancelledEvents = 0;
  const receiver = new ReceiverSession(B.channel, { oncancelled: () => { cancelledEvents++; } });
  wireChannel(A.channel, sender);
  wireChannel(B.channel, receiver);
  // Swallow ACKs so the transfer stays deterministically mid-flight.
  B.channel.send = () => {};
  const runP = sender.run();
  await new Promise((r) => setTimeout(r, 10));
  sender.cancel();
  await assert.rejects(runP, (e) => e.code === 'cancelled');
  await new Promise((r) => setTimeout(r, 20)); // let the queued message drain
  assert.equal(receiver.cancelled, true, 'receiver saw the cancelled control message');
  assert.equal(cancelledEvents, 1, 'oncancelled fired exactly once');
  assert.equal(receiver.complete, false, 'a cancelled transfer is never complete');
});

test('receiver marks cancelled on a direct CANCELLED control message', async () => {
  const receiver = new ReceiverSession(mockPair().B.channel, {});
  assert.equal(receiver.cancelled, false);
  await receiver.handleControl(JSON.stringify({ t: 'cancelled' }));
  assert.equal(receiver.cancelled, true);
});
