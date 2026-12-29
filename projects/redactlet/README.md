# Redactlet

A **local, browser-based text redactor** that ships as a single HTML file. Paste text, get sensitive bits masked, copy the result — with **zero network requests**: no server, no CDN, no analytics, no telemetry. Your text never leaves the browser tab.

- **Detectors:** email, IPv4, UUID, bank card (Luhn-verified), API-key-like tokens (`sk-`, `ghp_`, `AKIA`, long base64/hex ≥ 32 chars), plus your own regex patterns
- **Masking:** `[REDACTED:type]` placeholder or partial (keeps the last 4 characters) — a switch
- **Counters:** findings per detector type

## Why single-file and offline?

Redactlet exists for text you are about to paste somewhere — a bug tracker, a chat, a support form — and do not want to leak. The entire app — CSS, JavaScript, the detection engine — is inlined into one `dist/index.html` that makes **no network requests of any kind**. You can verify this: open your browser DevTools network tab, it stays empty; or run it with your network disconnected. The only persistent state is the theme and language preference in `localStorage`.

## UI sketch

```
┌──────────────────────────────────────────────────────────┐
│ Redactlet — offline text redactor   [RU] [🌗 Theme]      │
├──────────────────────────────────────────────────────────┤
│ ● All processing happens locally / Обработка только      │
│   локально                                               │
├──────────────────────────────────────────────────────────┤
│ Input   Masking: [[REDACTED:type] ▾]        [Redact]     │
│ ┌──────────────────────────────────────────────────────┐ │
│ │  Contact ada@example.com or 192.168.1.10, key sk-…   │ │
│ └──────────────────────────────────────────────────────┘ │
│ Emails: 1 · IPv4: 1 · API keys: 1                        │
├──────────────────────────────────────────────────────────┤
│ Output                                            [Copy] │
│ ┌──────────────────────────────────────────────────────┐ │
│ │  Contact [REDACTED:email] or [REDACTED:ipv4], key    │ │
│ │  [REDACTED:apikey]                                   │ │
│ └──────────────────────────────────────────────────────┘ │
├──────────────────────────────────────────────────────────┤
│ Custom patterns                                          │
│  name: [employee-id]  regex: [EMP-\d{4}]        [Add]    │
└──────────────────────────────────────────────────────────┘
```

## Usage

1. Open `dist/index.html` in any modern browser (double-click it, or drag it into a browser window).
2. Paste text into the input box — redaction runs as you type.
3. Pick the masking mode: `[REDACTED:type]` placeholder or partial (last 4 characters kept).
4. Check the counters, review the output, then **Copy** it.
5. **Reset** clears the input and the result in one click (the original text stays in your clipboard history only if you copied it — Redactlet itself keeps nothing).

### Copying — what happens in each context

- **https / localhost** (secure context): the modern async Clipboard API is used.
- **Plain http** (e.g. `file://` in some setups or an intranet host): the Clipboard API is unavailable, so Copy falls back to `document.execCommand('copy')` on a selection of the output.
- **Neither available**: Copy shows an explicit "Could not copy — select the text and copy it manually" message instead of failing silently. The strategy decision lives in the pure `copyPlan()` helper and is unit-tested.

Status messages (copied / failure / redaction summary / reset confirmation) are `role="status"` live regions (`aria-live="polite"`), so screen readers announce them without moving focus.

### Accessibility notes

- All three status lines (input summary, output copy status, pattern messages) are polite live regions.
- Status colors meet WCAG AA contrast in both themes: success `#15803d` on white (5.0:1), count chips `#3d54d9` on their background (5.4:1); dark-theme tokens exceed 6:1.
- The markup has no duplicate element IDs.

### Custom patterns

Add your own regex in the "Custom patterns" card. Give it a name — matches are masked under that name (e.g. `[REDACTED:employee-id]`) and counted separately. Custom patterns take priority over built-in detectors when both claim the same span.

## What the detectors catch

| Detector | Matches | Verified |
|---|---|---|
| `card` | 13–19 digit numbers (with spaces or dashes) | Luhn checksum |
| `uuid` | canonical 8-4-4-4-12 hex form | format only |
| `email` | `local@domain.tld` | format only |
| `ipv4` | four octets 0–255, not embedded in longer dotted numbers | format only |
| `apikey` | `sk-…` (16+ chars), `ghp_…` (20+ chars), `AKIA` + 16 uppercase/digits, or a bare 32+ char base64url/hex token not embedded in a path or dotted name | format only |

When two detectors claim overlapping spans, the earlier-starting match wins; ties go to the more specific detector, in this order: custom > card > uuid > email > ipv4 > apikey (an API-key-shaped token is the lowest priority — a card, UUID, email, or IPv4 overlapping it wins).

## Limitations — read this before trusting the output

**The detectors are heuristic. There is no 100% guarantee.** Redactlet is a first-pass scrubber, not a data-loss-prevention product.

- **False negatives are likely.** Names, phone numbers, addresses, IBANs, non-canonical UUIDs, IPv6, JWTs with unusual shapes, base58 keys, and anything else not matching the patterns above will pass through untouched. A clean-looking output does not mean the text is safe.
- **False positives happen.** A 16-digit order number that happens to pass Luhn will be masked as a card; a long random-looking filename can be masked as an API key. Review what was masked and why.
- **Card detection is checksum-verified, not issuer-verified.** Any 13–19 digit sequence passing Luhn is masked — including non-card numbers that pass it.
- **Partial mode leaks the last 4 characters.** That is its purpose (recognising a card or key you own), but those characters are still real data.
- **Any word of 32+ characters is masked as an API key.** Long random strings, hashes, encoded blobs — anything matching the bare-token shape gets the apikey mask, even if it is not a secret.
- **Version strings can be masked as IPv4.** Anything shaped like four 0–255 octets (`1.2.3.4`) is detected as an IP address, including software versions that happen to look like one.
- **Custom patterns can hang the tab.** A user-supplied regex with catastrophic backtracking (e.g. nested quantifiers) can freeze the page; there is no sandboxing of custom patterns.
- **Multiple keys on one line silently become a string.** YAML-style `key: value` shapes inside custom patterns or detector input are not structured — several `name: value` pairs on one line are treated as plain text.
- **Custom patterns are user-supplied regex.** A broken pattern is your responsibility; the UI validates syntax only.
- **Always review the output yourself** before pasting it anywhere. The counters tell you what was masked — not what was missed.

## Development

```sh
npm test          # 44 test cases (node:test) — detectors, Luhn, masking modes, custom patterns, copyPlan
npm run build     # node build.mjs — inline redaction.js into dist/index.html
npm run verify    # build + fail if dist/index.html is stale
```

- `redaction.js` — pure detection and masking logic, a plain ES module (no DOM, no I/O).
- `template.html` — UI shell with an inline marker where the engine is injected.
- `build.mjs` — the tiny builder; **`dist/index.html` is committed** and never edited by hand.

CI (`.github/workflows/ci.yml` at the repo root) runs the tests on Node 18/20/22 and fails if a committed `dist/index.html` does not match a fresh rebuild.

## Privacy

No server. No uploads. No external requests. No frameworks. The engine is a pure module with unit tests; the UI never sends your text anywhere.

## License

[MIT](../LICENSE) © 2026 Sultan Baigalym
