# Changelog

## 0.2.0 — 2026-12-29

- Fixed a data-corruption blocker: YAML comments starting with `#` are no longer stripped inside quoted values (`note: "cost #5 total"` keeps its full value). Comment stripping is now quote-aware.
- Added support for zero-indent YAML sequences (`attendees:\n- Ada`).
- Removed a stale nested `.github` workflow directory.

## 0.1.1 — 2026-12-29

- `examples/` — three verified input/output pairs (JSON→CSV, YAML→JSON, NDJSON→Markdown); the test suite runs each through the converter and asserts byte-exact output.
- Test suite grown from 22 to 26 cases.
- README (EN + RU) reconciled with the code: corrected YAML "not supported" list (keys with colons, tab indentation rejected with an error, comments stripped), added CSV/TSV details (RFC 4180 quoting, header row, trailing blank lines) and an Examples section.

## 0.1.0 — 2026-12-29

Initial release.

- Single-file local converter: `dist/index.html` (all CSS/JS inlined, zero network requests).
- Input formats: JSON, NDJSON, CSV, TSV, YAML (subset parser).
- Output formats: JSON, NDJSON, CSV, TSV, Markdown table.
- Nested structures flattened with dot notation; primitive arrays joined with `|`.
- Drag & drop, file picker, paste input; row/column counters and first-rows preview.
- Copy to clipboard and file download.
- Dark/light theme.
- Node-based test suite (node:test) and CI for Node 18/20/22 with a build-reproducibility check.
