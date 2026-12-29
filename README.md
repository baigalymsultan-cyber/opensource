# Open Source · baigalymsultan-cyber

Practical, dependency-light developer tools and reusable agent skills. Every project ships with tests, CI, an MIT license, and honest documentation in English and Russian.

[English](#catalog) · [Русский](#каталог)

## Catalog

| Project | What it is | Type | Tests |
|---|---|---|---|
| [FileWisp](projects/FileWisp/) | Browser-to-browser file transfer over WebRTC. No accounts, no storage, no traces. Optional password (AES-256-GCM), QR/link pairing, per-chunk SHA-256 integrity. | Web app (static) | 32 |
| [converthut](projects/converthut/) | Offline single-file browser converter: JSON / NDJSON / CSV / TSV / YAML-subset. Nothing leaves the tab. | Web app (single file) | 22 |
| [envetch](projects/envetch/) | CLI that scans source/config files and generates a safe `.env.example` with placeholder values — never copies real secrets. | CLI (Node ≥18) | 15 |
| [prepubcheck](skills/prepubcheck/) | Agent skill + CLI that audits a repository before publication: likely secrets, hygiene gaps, missing README/LICENSE/CI essentials. | Agent skill + CLI | 14 |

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
npm test --prefix projects/FileWisp
npm test --prefix projects/converthut
npm test --prefix projects/envetch
npm test --prefix skills/prepubcheck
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
