# Changelog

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
