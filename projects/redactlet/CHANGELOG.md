# Changelog

## 0.1.1 — 2026-12-29

- IPv4 addresses at the end of a sentence are now masked (`server at 10.0.0.1.`) without regressing version-like strings such as `1.2.3.4.5`.
- README (EN+RU): corrected the detector-priority description to match the code and expanded Limitations (long-word API-key masking, IPv4-like versions, custom-pattern ReDoS).

## 0.1.0 — 2026-12-29

Initial release.

- Single-file local text redactor: `dist/index.html` (all CSS/JS inlined, zero network requests).
- Detection engine (`redaction.js`, pure ES module): email, IPv4, UUID, bank card with Luhn verification, API-key-like tokens (`sk-`, `ghp_`, `AKIA`, bare base64url/hex ≥ 32 chars).
- Custom regex patterns added via the UI; they take priority over built-in detectors.
- Masking modes: `[REDACTED:type]` placeholder or partial (last 4 characters kept) — a switch.
- Find counters per detector type.
- Copy to clipboard, live re-redaction while typing.
- RU/EN language toggle and dark/light theme (persisted in `localStorage`).
- Node-based test suite (node:test), 38 cases; CI for Node 18/20/22 with a build-reproducibility check.
- README (EN + RU) with an honest Limitations section: detectors are heuristic, no 100% guarantee.
