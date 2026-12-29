# prepubcheck

Agent skill + zero-dependency CLI that audits a repository before it is published publicly — secrets, hygiene, missing community files.

## Why

Publishing a repo publicly is a one-way door for anything already committed: an AWS key or a `.env` with real values is compromised the moment it lands in public history. `prepubcheck` runs a fast, local, offline audit and reports what must be fixed before you push.

## Features

- Secret detection in file contents: AWS `AKIA` keys, private RSA/EC/OpenSSH key blocks, GitHub (`ghp_`) and Slack (`xoxb`/`xoxp`) tokens, generic `API_KEY`/`SECRET` assignments, `.env` files with real values (`.env.example` is allowed).
- Repository hygiene: missing LICENSE or non-MIT license, missing README or README without Install/Usage sections, missing CI under `.github/workflows`, missing `.gitignore` when `node_modules`/`.env` present.
- Reporting: TODO/FIXME/HACK counter, junk-file candidates (`*.log`, `*.tmp`, `*.bak`, `.DS_Store`), files larger than 1 MB, personal emails and absolute home paths in sources.

## Install

No dependencies, no install step. Requires Node >= 18.

```bash
git clone https://github.com/baigalymsultan-cyber/prepubcheck.git
```

## Usage

```bash
node scripts/audit.mjs --path /path/to/repo          # human-readable table
node scripts/audit.mjs --path /path/to/repo --json   # machine-readable JSON
```

Exit codes: `0` — no blockers; `1` — at least one blocker; `2` — bad path.

Severity levels:

- `blocker` — do not publish until fixed (secrets, real `.env` values).
- `warn` — should be fixed (LICENSE, README sections, CI, large files).
- `info` — review recommended (TODO markers, junk files, emails, home paths).

Findings are never hidden: every blocker is reported, and the CLI exits non-zero until it is fixed.

## As an agent skill

See [SKILL.md](SKILL.md) for the instructions an AI agent should follow when applying this skill before a public release.

## Tests

```bash
npm test
```

## License

[MIT](LICENSE) © 2026 Sultan Baigalym
