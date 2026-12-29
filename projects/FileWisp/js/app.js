// FileWisp — browser wiring: PeerJS signaling, QR, UI state, downloads.
// PeerJS and the QR generator are loaded globally by index.html.

import { detectLang, t } from '../lib/i18n.js';
import { SenderSession, ReceiverSession, wireChannel, incomingConnectionDecision, statusAfterChannelClose, SESSION_STATE } from '../lib/transfer.js';
import { parseIceConfig, iceParamFromSearch } from '../lib/ice.js';

const PEERJS_CDN_OK = typeof Peer !== 'undefined';
const state = {
  lang: localStorage.getItem('filewisp-lang') || detectLang(),
  file: null,
  session: null,
  senderStatus: null, // key of the status currently shown in #status
};

const $ = (id) => document.getElementById(id);

/** Optional STUN/TURN servers from the `?ice=` query parameter (self-host
 *  guide in README). Off by default: without the parameter the PeerJS
 *  defaults (public STUN) are used. A malformed parameter is reported and
 *  ignored rather than breaking the transfer. */
function loadIceServers() {
  const raw = iceParamFromSearch(location.search);
  if (raw == null) return [];
  try {
    return parseIceConfig(raw);
  } catch (e) {
    console.warn('FileWisp: ignoring malformed ?ice= parameter:', e.message);
    return [];
  }
}

function peerOptions(iceServers) {
  return iceServers.length > 0 ? { config: { iceServers } } : {};
}

function applyLang() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(state.lang, el.dataset.i18n);
  });
  $('lang-toggle').textContent = t(state.lang, 'langToggle');
  $('progress-track').setAttribute('aria-label', t(state.lang, 'progressLabel'));
  $('recv-progress-track').setAttribute('aria-label', t(state.lang, 'progressLabel'));
  $('cancel-transfer').setAttribute('aria-label', t(state.lang, 'cancelAria'));
  localStorage.setItem('filewisp-lang', state.lang);
}

function show(id) {
  document.querySelectorAll('.panel').forEach((p) => p.classList.add('hidden'));
  const panel = $(id);
  panel.classList.remove('hidden');
  panel.focus(); // announce the new screen to assistive tech and keyboard users
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = n;
  let u = 'B';
  for (const next of units) {
    if (v < 1024) break;
    v /= 1024;
    u = next;
  }
  return `${v.toFixed(1)} ${u}`;
}

function renderQr(text, target) {
  const el = $(target);
  el.innerHTML = '';
  if (typeof qrcode === 'undefined') return;
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
}

function setStatus(key, kind = '', prefix = '') {
  const el = $(`${prefix}status`);
  el.textContent = t(state.lang, key);
  el.className = `status ${kind}`;
  if (prefix === '') state.senderStatus = key; // close-handler consults this
}

function setProgress(done, total, prefix = '') {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  $(`${prefix}progress-fill`).style.width = `${pct}%`;
  $(`${prefix}progress-text`).textContent = `${pct}% (${done}/${total})`;
  const track = $(`${prefix}progress-track`);
  track.setAttribute('aria-valuenow', String(pct));
  track.setAttribute('aria-valuetext', `${pct}% (${done}/${total})`);
}
function watchConnection(pc, onLost) {
  let stopped = false;
  (async () => {
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000));
      if (stopped) return;
      if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        onLost?.(); // surface the drop even when no 'close' event arrives
        return;
      }
      try {
        const stats = await pc.getStats();
        let type = null;
        stats.forEach((rep) => {
          if (rep.type === 'candidate-pair' && rep.state === 'succeeded' && rep.nominated) {
            const local = stats.get(rep.localCandidateId);
            if (local && local.candidateType) type = local.candidateType;
          }
        });
        if (type === 'relay') $('conn-type').textContent = t(state.lang, 'connRelay');
        else if (type) $('conn-type').textContent = t(state.lang, 'connDirect');
      } catch {
        return;
      }
    }
  })();
  return () => { stopped = true; }; // stop polling when the transfer ends
}

// ---- Sender flow ----

async function createLink() {
  if (!state.file) return;
  if (!PEERJS_CDN_OK) {
    setStatus('errorGeneric', 'error');
    return;
  }
  const password = $('password').value;
  const iceServers = loadIceServers();
  const peer = new Peer(peerOptions(iceServers));
  setStatus('waitingReceiver');
  $('qr').innerHTML = '';

  peer.on('open', (id) => {
    // Carry the sender's ICE config into the link so the receiver connects
    // through the same relays. Note: TURN credentials then travel in the
    // link itself — see the README self-hosting guide.
    const rawIce = iceParamFromSearch(location.search);
    const qs = rawIce ? `?ice=${encodeURIComponent(rawIce)}` : '';
    const url = `${location.origin}${location.pathname}${qs}#${id}`;
    $('share-link').textContent = url;
    renderQr(url, 'qr');
    show('share-panel');
  });
  peer.on('connection', (conn) => {
    // A second connection while a transfer is running would interleave
    // chunks and corrupt the stop-and-wait ack cursor: decline politely.
    if (incomingConnectionDecision(state.session?.state) === 'reject') {
      conn.on('open', () => {
        try {
          conn.send(JSON.stringify({ t: 'error', code: 'busy', message: 'sender is mid-transfer' }));
        } catch { /* channel already closing */ }
        setTimeout(() => conn.close?.(), 250); // let the error drain first
      });
      return;
    }
    conn.on('open', async () => {
      conn.binaryType = 'arraybuffer';
      setStatus('receiverConnected');
      $('cancel-transfer').classList.remove('hidden'); // the sender can abort from now on
      const stopWatch = watchConnection(peer, () => {
        // Peer connection failed without a channel 'close' event (ICE death):
        // fail the session immediately rather than waiting for the watchdog.
        if (state.session?.state === SESSION_STATE.ACTIVE) {
          state.session.fail('connection-lost', 'peer connection failed');
        }
      });
      const channel = adaptConn(conn);
      const senderSession = new SenderSession(channel, state.file, {
        password: password || null,
        onprogress: setProgress,
      });
      state.session = senderSession;
      wireChannel(channel, senderSession); // route messages into the session
      try {
        await senderSession.run();
        setStatus('transferComplete', 'ok');
      } catch (e) {
        console.error(e);
        // A deliberate cancel is not a failure: say so, and skip the alarm.
        setStatus(e.code === 'cancelled' ? 'transferCancelled' : 'errorGeneric',
          e.code === 'cancelled' ? '' : 'error');
      } finally {
        stopWatch(); // transfer over: stop the getStats polling
        $('cancel-transfer').classList.add('hidden');
        state.session = null; // new peers are accepted again
      }
    });
    conn.on('close', () => {
      // The receiver vanished mid-transfer: fail the session at once so a
      // legitimate reconnect is not declined with `busy` until the
      // 30 s watchdog fires.
      if (state.session?.state === SESSION_STATE.ACTIVE) {
        state.session.fail('connection-lost', 'receiver connection lost');
      }
      // A deliberate cancel (and a completed transfer) is terminal: the
      // close event that transport.close() fires right after must not
      // rewrite the status the user was just shown.
      const next = statusAfterChannelClose(state.senderStatus);
      if (next !== state.senderStatus) setStatus(next, 'error');
    });
  });
  peer.on('error', (err) => {
    console.error(err);
    setStatus('errorGeneric', 'error');
  });
}

/** Adapt a PeerJS DataConnection (EventEmitter 'data') to the DataChannel
 *  surface wireChannel expects: .send(), an .onmessage property and .close(). */
function adaptConn(conn) {
  const ch = { send: (data) => conn.send(data), close: () => conn.close() };
  conn.on('data', (data) => ch.onmessage?.({ data }));
  return ch;
}

// ---- Receiver flow ----

async function receiveFlow() {
  const peerId = location.hash.slice(1);
  if (!peerId) return;
  show('receive-panel');
  if (!PEERJS_CDN_OK) {
    setStatus('errorGeneric', 'error', 'recv-');
    return;
  }
  // The password is requested when the sender's SALT arrives (the transfer
  // declares itself protected), not at page load.
  const receiver = new ReceiverSession(null, {
    onprogress: (done, total) => {
      setStatus('receiving', '', 'recv-');
      setProgress(done, total, 'recv-');
    },
    getPassword: () => promptPassword(),
    oncomplete: () => {
      stopReceiverWatch(); // transfer over: stop the getStats polling
      setStatus('transferComplete', 'ok', 'recv-');
      const blob = receiver.getFile();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      $('download').href = url;
      $('download').download = receiver.assembler.manifest.name;
      $('download').classList.remove('hidden');
      $('recv-password-row').classList.add('hidden');
      $('download').focus(); // keyboard users land straight on Save file
    },
    oncancelled: () => {
      stopReceiverWatch();
      // The sender aborted on purpose: a notice, not an error.
      setStatus('senderCancelled', '', 'recv-');
    },
  });
  window.__filewispReceiver = receiver; // for debugging
  let stopReceiverWatch = () => {}; // set once the connection opens
  const iceServers = loadIceServers();
  const peer = new Peer(peerOptions(iceServers));
  peer.on('open', () => {
    const conn = peer.connect(peerId, { reliable: true });
    conn.on('open', () => {
      conn.binaryType = 'arraybuffer';
      stopReceiverWatch = watchConnection(peer);
      wireChannel(adaptConn(conn), receiver);
    });
    conn.on('close', () => {
      stopReceiverWatch();
      // The channel died before completion: a cancelled transfer already
      // showed its own status; a silent drop must not freeze on "Receiving…".
      if (receiver.complete || receiver.cancelled) return;
      setStatus('senderDisconnected', 'error', 'recv-');
    });
  });
  peer.on('error', (err) => {
    stopReceiverWatch();
    console.error(err);
    setStatus('linkExpired', 'error', 'recv-');
  });
}

/** Show the password row once and resolve with the entered value on Unlock
 *  or Enter. Resolves immediately if the user already typed one. */
function promptPassword() {
  $('recv-password-row').classList.remove('hidden');
  $('recv-status').textContent = t(state.lang, 'enterPassword');
  $('recv-status').className = 'status';
  return new Promise((resolve) => {
    const input = $('recv-password');
    const submit = () => {
      const v = input.value;
      if (!v) return; // a protected transfer cannot proceed without it
      cleanup();
      resolve(v);
    };
    const onEnter = (e) => { if (e.key === 'Enter') submit(); };
    const cleanup = () => {
      $('recv-unlock').removeEventListener('click', submit);
      input.removeEventListener('keydown', onEnter);
    };
    $('recv-unlock').addEventListener('click', submit);
    input.addEventListener('keydown', onEnter);
    input.focus();
  });
}

// ---- Wiring ----

function initDropZone() {
  const zone = $('drop-zone');
  const input = $('file-input');
  zone.setAttribute('role', 'button');
  zone.setAttribute('tabindex', '0');
  zone.setAttribute('aria-label', t(state.lang, 'pickFile'));
  // The input lives inside the zone: a click on it bubbles to the zone's
  // handler, which calls input.click() again — the dialog opens twice (and
  // can recurse). Swallow clicks that originate on the input itself.
  input.addEventListener('click', (e) => e.stopPropagation());
  const activate = () => input.click();
  zone.addEventListener('click', activate);
  zone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate();
    }
  });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    if (e.dataTransfer.files.length > 0) setFile(e.dataTransfer.files[0]);
  });
  input.addEventListener('change', () => {
    if (input.files.length > 0) setFile(input.files[0]);
  });
}

function setFile(file) {
  state.file = file;
  $('file-info').textContent = `${file.name} — ${fmtBytes(file.size)}`;
  $('file-info').classList.remove('hidden');
  $('create-link').disabled = false;
}

function init() {
  applyLang();
  initDropZone();
  $('lang-toggle').addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'ru' : 'en';
    applyLang();
  });
  $('create-link').addEventListener('click', createLink);
  $('cancel-transfer').addEventListener('click', () => {
    // cancel() rejects run() with code 'cancelled'; the catch block shows
    // the localized "cancelled" status. No-op outside an active transfer.
    state.session?.cancel();
  });
  $('copy-link').addEventListener('click', async () => {
    await navigator.clipboard.writeText($('share-link').textContent);
    $('copy-link').textContent = t(state.lang, 'copied');
  });
  if (location.hash.length > 1) receiveFlow();
}

if (typeof document !== 'undefined' && document.getElementById('app')) {
  document.addEventListener('DOMContentLoaded', init);
}
