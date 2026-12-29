# FileWisp

Browser-to-browser file transfer over WebRTC. No accounts, no storage, no traces.

[English](README.md) · [Русский](README.ru.md)

## What it does

Open FileWisp in your browser, pick a file, and share a link (or QR code). The person who opens it receives the file directly from your browser — it never touches a server.

- **P2P over WebRTC data channels** — the file travels straight between browsers.
- **Optional password** — an extra AES-256-GCM encryption layer (PBKDF2-SHA256, 250k iterations) on top of the already-encrypted WebRTC channel. The receiver must enter the same password.
- **Chunked with integrity checks** — 64 KiB chunks, each SHA-256-verified against the manifest on arrival; corrupted chunks are rejected, not silently saved.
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
- WebRTC encrypts the transport (DTLS-SRTP) out of the box. The optional password adds a second, independent AES-256-GCM layer, so even a compromised relay or intercepted transport shows nothing readable — and doubles as access control.

## Honest limitations

Read before relying on it:

- **No TURN relay is bundled.** FileWisp works when a direct WebRTC connection is possible. Behind strict corporate NATs, symmetric NAT, or UDP-blocking firewalls, the connection will fail. Self-hosters can add a TURN server by configuring PeerJS's ICE servers in `js/app.js`.
- **Both tabs must stay open.** The transfer exists only while both browsers are on the page; closing either ends it permanently. There is no offline queue and no storage anywhere.
- **The free public PeerJS broker sees signaling metadata** (peer IDs, SDP offers/answers, IP candidates) — never file contents. For fully self-hosted signaling, run your own PeerJS server.
- **Large files are held in the receiver's memory.** The comfortable range is roughly up to a few hundred MB depending on the device.
- **Peer IDs are capability links.** Anyone with the link can attempt to connect while the sender waits. Set a password if that matters to you.
- **No camera QR scanning** in v0.1 — QR is displayed for the sender; the receiver opens the link by URL.

## Privacy

File data never touches any server: it travels directly between browsers over an encrypted WebRTC channel. No accounts, no storage, no tracking, no analytics. The page loads two public-CDN scripts ([PeerJS](https://github.com/peers/peerjs) and a vendored QR generator, both MIT-licensed).

## Development

```bash
npm test        # 32 protocol/crypto/chunking/i18n tests, node:test, zero dependencies
npm run serve   # static server on :8080
```

The protocol logic (`lib/wire.js`, `lib/transfer.js`, `lib/chunker.js`, `lib/crypto.js`) is transport-agnostic and fully covered by `node:test` — the sender and receiver are exercised end-to-end over an in-memory channel, including the password path and failure modes.

CI runs the suite on Node 18/20/22 and deploys the site to GitHub Pages after a green `main`.

## Contributing

Issues and PRs are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Security matters belong in [SECURITY.md](SECURITY.md)'s process.

## License

MIT — see [LICENSE](LICENSE). Vendored `vendor/qrcode.js` is MIT © Kazuhiko Arase.
