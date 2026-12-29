# Converthut

A **local, browser-based data converter** that ships as a single HTML file. Open it, drop a file in, pick an output format, done — with **zero network requests**: no server, no CDN, no analytics, no telemetry. Your data never leaves the browser tab.

- **Input:** JSON, NDJSON, CSV, TSV, YAML (subset)
- **Output:** JSON, NDJSON, CSV, TSV, Markdown table

## Why single-file and offline?

Converthut exists for data you may not want to paste into random websites: API dumps, customer records, logs, internal exports. The entire app — CSS, JavaScript, parsers — is inlined into one `dist/index.html` that makes **no network requests of any kind**. You can verify this: open your browser DevTools network tab, it stays empty; or run it with your network disconnected. The only persistent state is the theme preference in `localStorage`.

## UI sketch

```
┌──────────────────────────────────────────────────────────┐
│ Converthut — local data converter            [🌗 Theme] │
├──────────────────────────────────────────────────────────┤
│ ● All processing happens locally / Обработка только     │
│   локально                                               │
│ ┌──────────────────────────────────────────────────────┐ │
│ │        Drag & drop a file here, or click to          │ │
│ │                choose a file                         │ │
│ └──────────────────────────────────────────────────────┘ │
├──────────────────────────────────────────────────────────┤
│ Input: [Auto-detect ▾]  Output: [CSV ▾]   [Convert]      │
│ ┌──────────────────────────────────────────────────────┐ │
│ │  {                                                   │ │
│ │    "user": { "name": "Ada", "tags": ["dev","ops"] }  │ │
│ │  }                                                   │ │
│ └──────────────────────────────────────────────────────┘ │
├──────────────────────────────────────────────────────────┤
│ Output                              [Copy] [Download]    │
│ ┌──────────────────────────────────────────────────────┐ │
│ │  user.name,user.tags                                 │ │
│ │  Ada,dev|ops                                         │ │
│ └──────────────────────────────────────────────────────┘ │
├──────────────────────────────────────────────────────────┤
│ Preview (first rows)                                     │
│ ┌──────────┬───────────┐                                 │
│ │ user.name│ user.tags │                                 │
│ ├──────────┼───────────┤                                 │
│ │ Ada      │ dev|ops   │                                 │
│ └──────────┴───────────┘                                 │
│ 1 rows × 2 columns                                       │
└──────────────────────────────────────────────────────────┘
```

## Usage

1. Open `dist/index.html` in any modern browser (double-click it, or drag it into a browser window).
2. Provide input by drag & drop, the file picker, or by pasting text.
3. Choose the input format (or leave it on auto-detect) and the output format.
4. **Copy** the result to the clipboard or **Download** it as a file.

### Examples

Input (`people.json`):

```json
[{"name": "Ada", "age": 36, "langs": ["en", "fr"]},
 {"name": "Alan", "age": 41, "langs": ["en"]}]
```

Output → CSV:

```csv
name,age,langs
Ada,36,en|fr
Alan,41,en
```

Input (`notes.yaml`):

```yaml
title: Standup
attendees:
  - Ada
  - Alan
meta:
  duration: 15
  recorded: false
```

Output → JSON:

```json
{
  "title": "Standup",
  "attendees": ["Ada", "Alan"],
  "meta": { "duration": 15, "recorded": false }
}
```

## Flattening rules (CSV / TSV / Markdown output)

Nested objects become columns using dot notation: `{"user": {"address": {"city": "Oslo"}}}` → column `user.address.city`.

Arrays of primitives join into one cell with `|`: `{"tags": ["dev", "ops"]}` → `dev|ops`.

Arrays of objects are expanded into indexed keys: `{"items": [{"id": 1}]}` → column `items.0.id`.

## YAML support — honest limits

The YAML parser is a **compact, hand-written subset**, not a full YAML 1.2 implementation. It supports:

- nested mappings and sequences via indentation (2-space style, or a sequence at the key's own indent: `key:` followed by `- item` lines at the same indent)
- scalars: plain strings, numbers, `true` / `false` / `null` / `~`
- single- and double-quoted strings (with `''` and `\"` escapes)
- inline flow collections: `[a, b]`, `{k: v}`
- line comments (`#` to end of line) are stripped before parsing, but only outside quotes — a `#` inside a quoted value is data

**Not supported:** block scalars (`|`, `>`), anchors/aliases (`&`, `*`), multi-document streams (`---`), tags, merge keys, tab indentation (rejected with an error), keys containing colons, flow collections spanning multiple lines. Comments are stripped quote-aware, so `#` inside `'single'` or `"double"` values is kept. If you need full YAML, convert with a complete parser first, then feed JSON here.

YAML is also available as an **output** format. The serializer emits the same subset: nested mappings/sequences via 2-space indentation, and single quotes around anything that would otherwise be misread (`'2'`, `'true'`, values containing `: `, leading `-`). Multi-line strings are rejected with an error instead of silently emitting broken YAML. The test suite asserts `parse(serialize(parse(src)))` identity for a representative subset.

## CSV / TSV details

- The first row is always the header; data starts on row two.
- Quoting follows RFC 4180: fields containing the delimiter, quotes, or newlines are wrapped in `"`, embedded quotes are doubled (`""`).
- A quote is only recognized at the start of a field; a quote in the middle of a value is literal.
- Trailing blank lines are dropped; fully empty input yields no rows.
- A leading UTF-8 BOM (as written by Excel's "CSV UTF-8" export) is stripped, so the first header name comes through clean.

## Keyboard

- <kbd>Ctrl/Cmd</kbd>+<kbd>Enter</kbd> — convert, from either textarea (same as the Convert button).

## Accessibility

Conversion status (success and error) is announced to screen readers: both status lines are `role="status"` live regions with `aria-live="polite"`. The output panel is a labelled region, and focus stays where you are while converting — nothing moves it.

## Examples

The `examples/` directory holds three input/output pairs, and the test suite runs each one through the converter and asserts byte-exact output — the examples cannot drift from the code:

- `people.input.json` → CSV (`people.expected.csv`)
- `notes.input.yaml` → JSON (`notes.expected.json`)
- `records.input.ndjson` → Markdown table (`records.expected.md`) — shows the flattening rules above

## Development

```sh
npm test          # 39 test cases (node:test) — CSV escaping, NDJSON, YAML subset + roundtrip, flattening, examples
npm run build     # node build.mjs — inline app-core.js into dist/index.html
npm run verify    # build + fail if dist/index.html is stale
```

- `app-core.js` — pure conversion logic, UMD-style (`module.exports` under Node, `window.AppCore` in the browser).
- `template.html` — UI shell with an inline marker where the core is injected.
- `build.mjs` — the tiny builder; **`dist/index.html` is committed** and never edited by hand.

CI (`.github/workflows/ci.yml`) runs the tests on Node 18/20/22 and fails if a committed `dist/index.html` does not match a fresh rebuild.

## Privacy

No server. No uploads. No external requests. No frameworks. See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Sultan Baigalym
