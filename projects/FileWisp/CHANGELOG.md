# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
