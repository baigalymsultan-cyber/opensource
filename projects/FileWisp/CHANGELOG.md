# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.2.0] - 2026-12-29

### Added

- ACK-stall watchdog: the sender aborts with `error.code = 'stalled'` after 30 s
  without a chunk ACK and closes the channel (re-armed on every ACK).
- Sender session state machine (`idle → active → done/failed`): duplicate peer
  connections during an active transfer are politely rejected (`busy` + close).
- Optional self-hosted STUN/TURN via the `?ice=` query parameter (URL-encoded
  JSON `RTCIceServer`); off by default, strict parser, documented credential
  caveat when ICE config travels inside the share link.
- Accessibility and mobile polish: `aria-live`/`role=status` statuses, ARIA
  progress bar values, focus management after `show()`, keyboard-operable
  drop-zone, `prefers-reduced-motion`, 480 px layout breakpoint.
- Self-hosted TURN guide (coturn, ports, `?ice=`) and a "connectivity loss and
  reconnect" section in both READMEs, plus UI screenshots in `docs/`.

### Fixed

- A dropped receiver channel now fails the session immediately with
  `connection-lost` instead of waiting out the 30 s watchdog before allowing a
  reconnect (`busy` window eliminated).
- `input[type=file]` click inside the drop-zone no longer recurses / double-opens
  the file dialog (`stopPropagation`).
- Statistics polling stops when a transfer completes instead of running until
  the page is closed.
- PBKDF2 iteration values from the SALT are capped to the integer range
  100 000–2 000 000; anything else falls back to the default 250 000.
- CHANGELOG now reflects the second wave (stale entry, `package.json` version).

### Tests

- 49 tests (protocol, crypto, chunker, transfer, i18n, ICE parser, state
  machine regressions).

[0.2.0]: https://github.com/baigalymsultan-cyber/opensource/releases/tag/v0.2.0

## [0.1.0] - 2026-12-29

### Added
- Browser-to-browser file transfer over WebRTC data channels.
- Share link with one-time peer ID + QR code pairing.
- Optional password protection: PBKDF2-SHA256 (250k iterations) + AES-256-GCM
  encryption layer on top of the WebRTC transport.
- Chunked transfer (64 KiB) with per-chunk SHA-256 verification and per-chunk acks.
- RU / EN interface with automatic detection and a one-click toggle.
- Sender/receiver progress display and verified-save flow on the receiver side.
- Protocol test suite: 32 tests over an in-memory channel (wire framing, crypto
  roundtrip, chunk assembly, end-to-end transfers, failure modes, i18n parity).
- GitHub Actions CI on Node 18/20/22 and GitHub Pages deployment from `main`.
