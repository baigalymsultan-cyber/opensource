# Open Source · baigalymsultan-cyber

Practical, dependency-light developer tools and reusable agent skills. Every project ships with tests, CI, an MIT license, and honest documentation in English and Russian.

[English](#catalog) · [Русский](#каталог)

## Catalog

| Project | What it is | Type | Tests |
|---|---|---|---|
| [FileWisp](projects/FileWisp/) | Browser-to-browser file transfer over WebRTC. No accounts, no storage, no traces. Optional password (AES-256-GCM), QR/link pairing, per-chunk SHA-256 integrity. The sender can cancel mid-transfer and the receiver is notified, with cancel kept as a terminal status. | Web app (static) | 58 |
| [converthut](projects/converthut/) | Offline single-file browser converter: JSON / NDJSON / CSV / TSV / YAML-subset. Nothing leaves the tab. YAML output, Ctrl/Cmd+Enter conversion, and live-region status announcements. | Web app (single file) | 47 |
| [redactlet](projects/redactlet/) | Offline single-file text redactor: masks emails, IPs, UUIDs, card numbers (Luhn), API-key-like tokens and custom regex patterns before you paste text anywhere. Clipboard fallback, a one-click Reset, AA-contrast theming. | Web app (single file) | 45 |
| [envetch](projects/envetch/) | CLI that scans source/config files and generates a safe `.env.example` with placeholder values — never copies real secrets. | CLI (Node ≥18) | 17 |
| [gitnope](projects/gitnope/) | CLI that audits a `.gitignore`: tracked files matching ignore rules, dead patterns, redundant rules — git(5)-semantics matcher, `--json` for CI. | CLI (Node ≥18) | 38 |
| [tododebt](projects/tododebt/) | Zero-dependency CLI that audits TODO/FIXME/HACK/XXX markers as a debt policy: requires an issue/owner per marker, ages them with `git blame`, skips string literals. `--json` and GitHub annotations for CI. | CLI (Node ≥18) | 112 |
| [licgrep](projects/licgrep/) | Zero-dependency CLI that fingerprints LICENSE/COPYING/NOTICE text and SPDX headers to detect a project's license, cross-checks `package.json`, and flags ambiguous or modified license text for manual review. Not legal advice. | CLI (Node ≥18) | 91 |
| [mimescope](projects/mimescope/) | CLI that detects real file types by magic bytes and flags extensions that lie (a renamed `.exe` is a `.png` no more). `--all` mode for CI. | CLI (Node ≥18) | 23 |
| [prepubcheck](skills/prepubcheck/) | Agent skill + CLI that audits a repository before publication: likely secrets, hygiene gaps, missing README/LICENSE/CI essentials. | Agent skill + CLI | 27 |
| [skilldoctor](skills/skilldoctor/) | Agent skill + zero-dependency CLI that validates a `SKILL.md` directory against the portable Agent Skills spec: front-matter rules, body links, and a YAML-subset parser. | Agent skill + CLI | 66 |

## Skills

| Skill | Use it when |
|---|---|
| [deep-research](skills/deep-research/) | A question needs a cited, fact-checked report: scope → source gathering → claim verification → synthesis. |
| [demolab](skills/demolab/) | A hypothesis needs a fast, reproducible prototype experiment and a verdict, not a full product. |
| [codebase-guardrails](skills/codebase-guardrails/) | Before touching a codebase with standing invariants: encode hard blockers, immutable semantics, and verification gates. |
| [api-provider-safety](skills/api-provider-safety/) | Working with user-connected API providers: credential hygiene, 401/403 triage, WAF quirks, host restriction. |

## Layout

```
projects/   # standalone apps and CLIs, each with its own tests + CI
skills/     # reusable agent skills (SKILL.md + scripts + checks)
.github/    # repo-level CI running every project's test suite
```

## Development

```bash
git clone https://github.com/baigalymsultan-cyber/opensource.git
cd opensource
for d in projects/FileWisp projects/converthut projects/redactlet projects/envetch projects/gitnope projects/mimescope projects/tododebt projects/licgrep skills/prepubcheck skills/skilldoctor skills/deep-research skills/demolab skills/codebase-guardrails skills/api-provider-safety; do npm test --prefix "$d" || exit 1; done
```

CI (GitHub Actions) runs every discovered `package.json` test script on Node 18/20/22 and fails on any red suite.

## Principles

- **Honest limitations over marketing.** Every README states what the tool cannot do.
- **Zero runtime dependencies** for CLIs where possible; built-in `node:test`.
- **Nothing confidential ever leaves your machine** in the browser tools; no telemetry anywhere.
- **Bilingual by default.** EN + RU docs kept in sync per project.

## Contributing & Security

See each project's `CONTRIBUTING.md` and `SECURITY.md`. Repo-level issues are fine too.

## License

MIT — see [LICENSE](LICENSE). Individual projects carry their own license files with author attribution.
