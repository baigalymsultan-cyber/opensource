# FileWisp

Browser-to-browser file transfer over WebRTC. No accounts, no storage, no traces.

[English](README.md) · [Русский](README.ru.md)

## What it does

Open FileWisp in your browser, pick a file, and share a link (or QR code). The person who opens it receives the file directly from your browser — it never touches a server.

- **P2P over WebRTC data channels** — the file travels straight between browsers.
- **Optional password** — an extra AES-256-GCM encryption layer (PBKDF2-SHA256, 250k iterations) on top of the already-encrypted WebRTC channel. The receiver must enter the same password.
- **Chunked with integrity checks** — 64 KiB chunks, each SHA-256-verified against the manifest on arrival; corrupted chunks are rejected, not silently saved.
- **Guarded transfer lifecycle** — the sender aborts with a `stalled` error and closes the channel after 30 s without receiver progress; a second peer trying to connect mid-transfer is politely declined.
- **Link + QR pairing** — no accounts, no tokens beyond the one-time peer ID in the link.
- **RU / EN UI** — auto-detected, switchable in one click.
- **Static hosting** — plain HTML/JS, no backend; deploys to GitHub Pages from the repo root.

## Quick start

Serve the repo root with any static server and open it in two browsers:

```bash
git clone https://github.com/baigalymsultan-cyber/FileWisp.git
cd FileWisp
npm test          # run the protocol test suite (Node 18+)
npm run serve     # http://localhost:8080
```

1. In the sender's tab: drop a file, optionally set a password, click **Create transfer link**.
2. Send the link or QR to the receiver.
3. In the receiver's tab: the transfer starts automatically; enter the password if one was set.
4. When every chunk is verified, the **Save file** button appears.

A hosted demo will be available at `https://baigalymsultan-cyber.github.io/FileWisp/` once Pages is enabled on the repository (Settings → Pages → Source: GitHub Actions).

## How it works

```
Sender browser                     Receiver browser
──────────────                     ────────────────
1. hash file → manifest            5. verify each chunk (SHA-256)
2. WebRTC offer ⇄ PeerJS broker ⇄  answer (signaling metadata only)
3. DataChannel: manifest           6. reassemble chunks
4. DataChannel: [idx][chunk] ────► 7. ack per chunk → progress
8. done → receiver saves file
```

- Control messages are JSON (`salt`, `manifest`, `ack`, `done`, `error`); file data is binary frames `[1-byte kind][4-byte index][payload]`.
- The sender is stop-and-wait per chunk: the resume point is always exact.
- The sender arms a watchdog: 30 seconds without an ACK aborts the transfer (`error.code = 'stalled'`) and closes the data channel, so a vanished receiver cannot hang the sender.
- If the receiver's channel drops mid-transfer, the sender fails the session immediately (`error.code = 'connection-lost'`) instead of waiting out the watchdog — a legitimate reconnect is accepted right away rather than answered with `busy` for up to 30 seconds. Note a resume is not automatic: reconnecting restarts the transfer from the beginning.
- WebRTC encrypts the transport (DTLS-SRTP) out of the box. The optional password adds a second, independent AES-256-GCM layer, so even a compromised relay or intercepted transport shows nothing readable — and doubles as access control.

## Self-hosting TURN (optional)

FileWisp connects peer-to-peer when a direct route exists (or when a NAT can be traversed with STUN alone). A TURN relay is needed only when it cannot: symmetric NATs, strict corporate firewalls, or networks that block UDP. Symptom: the link opens but the transfer never starts, and the connection type never resolves.

To run your own relay with [coturn](https://github.com/coturn/coturn):

```bash
# Debian/Ubuntu
apt install coturn
# /etc/turnserver.conf — minimal long-term-credential setup
listening-port=3478
fingerprint
lt-cred-mech
user=filewisp:CHANGE-ME
realm=filewisp.example.org
# then: systemctl enable --now coturn
```

Open `3478/tcp+udp` (and `5349/tls` if you terminate TLS) on the host firewall. Verify with [trickle-ice](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/) using `turn:your-host:3478`.

Then point both browsers at it by appending an `ice` query parameter to the FileWisp URL — URL-encoded JSON of an [RTCIceServer](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceServer) array:

```
https://your-host/?ice=%5B%7B%22urls%22%3A%22turn%3Aturn.example.org%3A3478%22%2C%22username%22%3A%22filewisp%22%2C%22credential%22%3A%22CHANGE-ME%22%7D%5D
```

(that decodes to `[{"urls":"turn:turn.example.org:3478","username":"filewisp","credential":"CHANGE-ME"}]`; bare STUN URLs like `["stun:stun.example.org:3478"]` also work).

The feature is off by default — without the parameter FileWisp uses the PeerJS defaults (public STUN). The parser is strict (stun/turn/turns URLs only, max 8 servers, 4 KiB cap) and a malformed parameter is warned about and ignored, never applied partially. The sender propagates its own `ice` config into the share link so both ends use the same relays — which means **TURN credentials travel inside the link**: share it as carefully as a password.

## Screenshots

Captured from a local preview (`npm run serve`) with staged demo state:

| Sender: pick a file | Sender: share link + QR | Receiver: progress |
|---|---|---|
| ![Sender drop zone](docs/drop-zone.png) | ![Share link and QR](docs/share-panel.png) | ![Receiver progress](docs/receive-panel.png) |

| Drop-zone drag-over highlight | Sender: cancel a running transfer |
|---|---|
| ![Drop-zone drag-over highlight](docs/drop-zone-dragover.png) | ![Cancel transfer during a running transfer](docs/cancel-transfer.png) |

![Mobile layout at 400px](docs/mobile-receive.png)

## Honest limitations

Read before relying on it:

- **No TURN relay is bundled.** FileWisp works when a direct WebRTC connection is possible. Behind strict corporate NATs, symmetric NAT, or UDP-blocking firewalls the connection will fail unless you self-host a relay — see [Self-hosting TURN](#self-hosting-turn-optional).
- **Both tabs must stay open.** The transfer exists only while both browsers are on the page; closing either ends it permanently. There is no offline queue and no storage anywhere.
- **The free public PeerJS broker sees signaling metadata** (peer IDs, SDP offers/answers, IP candidates) — never file contents. For fully self-hosted signaling, run your own PeerJS server.
- **Large files are held in the receiver's memory.** The comfortable range is roughly up to a few hundred MB depending on the device.
- **Peer IDs are capability links.** Anyone with the link can attempt to connect while the sender waits; extra peers during an active transfer are declined with a `busy` error. Set a password if that matters to you.
- **No camera QR scanning** in v0.1 — QR is displayed for the sender; the receiver opens the link by URL.

## Privacy

File data never touches any server: it travels directly between browsers over an encrypted WebRTC channel. No accounts, no storage, no tracking, no analytics. The page loads two public-CDN scripts ([PeerJS](https://github.com/peers/peerjs) and a vendored QR generator, both MIT-licensed).

## Accessibility & mobile

Checked against keyboard-only use and a 400 px viewport:

- Status lines are live regions (`role="status"`, `aria-live="polite"`) — connection and transfer state changes are announced.
- Progress tracks are real `progressbar`s with `aria-valuenow`/`aria-valuetext` updated per chunk and a localized `aria-label`.
- Showing a panel moves focus to it (panels are focusable via `tabindex="-1"`); on completion, focus lands on the **Save file** link.
- The drop zone is keyboard-operable (`role="button"`, Enter/Space) in addition to drag-and-drop.
- `:focus-visible` outlines; `prefers-reduced-motion` disables the progress animation.
- A 480 px media query keeps panels inside the viewport on small screens; button rows wrap instead of colliding. The `viewport` meta is present.

## Development

```bash
npm test        # 47 protocol/crypto/chunking/i18n/ice tests, node:test, zero dependencies
npm run serve   # static server on :8080
```

The protocol logic (`lib/wire.js`, `lib/transfer.js`, `lib/chunker.js`, `lib/crypto.js`) is transport-agnostic and fully covered by `node:test` — the sender and receiver are exercised end-to-end over an in-memory channel, including the password path and failure modes.

CI runs the suite on Node 18/20/22 from the repository-level workflow.

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Security matters belong in [SECURITY.md](SECURITY.md)'s process.

## License

MIT — see [LICENSE](LICENSE). Vendored `vendor/qrcode.js` is MIT © Kazuhiko Arase.
