# skilldoctor

Agent skill + zero-dependency CLI that validates a `SKILL.md` skill directory against the **portable Agent Skills specification** (the six front matter fields that work across implementations — not Claude Code-specific extensions).

Part of the [opensource catalog](../../README.md).

## Install

No dependencies to install. Requires Node.js >= 18.

```bash
git clone https://github.com/baigalymsultan-cyber/opensource.git
cd opensource/skills/skilldoctor
```

Optional global command:

```bash
npm link   # exposes `skilldoctor`
```

## Usage

```bash
node scripts/validate.mjs <skill-dir>          # human-readable findings
node scripts/validate.mjs <skill-dir> --json   # machine-readable report
node scripts/validate.mjs --help               # usage and exit codes
```

Omit the directory to validate the current one. Exit codes: `0` — no errors (warnings/info may remain), `1` — validation errors found, `2` — usage or runtime failure.

### What is checked

| Severity | Rule |
|---|---|
| error | Exactly one `SKILL.md` per directory; filename is case-sensitive (`skill.md`, `SKILL.MD` are errors) |
| error | YAML front matter between `---` markers must parse (mini-parser for a YAML subset) |
| error | `name`: required, 1–64 chars, `[a-z0-9-]` only, no leading/trailing/consecutive hyphens, no XML tags, matches the directory name |
| warn | `name` contains a reserved word (`anthropic`, `claude`) |
| error | `description`: required, non-empty, ≤1024 chars, no XML tags |
| warn | `description` does not say when to use the skill |
| error | `compatibility` >500 chars |
| warn | Front matter field outside the portable allowlist `{name, description, license, compatibility, metadata, allowed-tools}` — Claude Code-specific fields (`model`, `hooks`, `context`, …) are not portable |
| info | Top-level directory other than the optional `scripts/`, `references/`, `assets/` |
| error | Body link to a file that does not exist in the skill directory |
| warn | Body link path using backslashes |
| warn | `SKILL.md` longer than ~500 lines (soft limit) |

## Tests

```bash
npm test   # 66 tests: every rule on minimal fake skills, boundary values, self-validation of skilldoctor's own SKILL.md, CLI exit codes
```

## Limitations

- **YAML subset parser.** The front matter parser is deliberately minimal: top-level keys, nested maps, block lists (`- item`), inline lists (`[a, b]`), quoted and plain scalars, comments. It does not implement full YAML — anchors, multi-line scalars (`|`, `>`), flow maps, tags, or duplicate-key handling. A file a real YAML parser accepts may still be reported as invalid YAML; double-check such findings before acting on them. Value scanning is quote-aware: a `#` starts a comment only outside quotes (a quoted `"value # not a comment"` keeps its `#`), and quoted values keep commas inside inline lists.
- **The specification evolves.** Rules here reflect the Agent Skills docs as of December 2026 ([platform.claude.com](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview), [code.claude.com](https://code.claude.com/docs/en/skills)). Re-check the docs before relying on a rule — the validator may lag behind or ahead of a given implementation.
- **"When to use" is a heuristic.** The description warning matches common phrasings ("use when", "useful", …); a description that states when to use the skill in other words may still trigger it.
- **Reserved words are a warning, not an error.** The specification disallows the reserved words `anthropic`/`claude` in skill names, but the validator reports them as warnings for backward compatibility with existing skills that still validate elsewhere.
- **Link checking is file-existence only.** Links are verified against the skill directory's filesystem; external URLs are not fetched, and anchors are ignored. `file://` links are reported as info ("external link") and not checked; links starting with `../` are reported as info ("escapes the skill directory") and not checked either.

## License

MIT
