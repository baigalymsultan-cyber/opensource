---
name: skilldoctor
description: Validate a SKILL.md skill directory against the portable Agent Skills specification (name, description, front matter, structure). Use when authoring a new skill, reviewing someone else's skill, or checking that an existing skill still conforms before publishing or sharing it.
license: MIT
---

# Skill: SKILL.md Validation (skilldoctor)

## When to apply

Use this skill whenever a skill directory needs a conformance check: before publishing a skill, when reviewing a skill written by another agent or person, or after editing a skill's front matter. The check follows the portable Agent Skills specification — the six front matter fields (`name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`) that work across implementations, not Claude Code-specific extensions.

## Inputs

- A skill directory containing `SKILL.md` (the directory to check, not the file).
- Optional flags: `--json` (machine-readable output), `--help`.

## Steps

1. Run the validator: `node scripts/validate.mjs <skill-dir>` (omit the argument to check the current directory).
2. Read the findings. Every finding has a **severity** (`error` | `warn` | `info`), a **file:line** or **field** location, and a **message**.
3. Fix every `error` — the directory does not conform to the spec while any error remains. Address `warn` findings when portability matters (unknown front matter fields, missing "when to use" in the description, over-long SKILL.md). `info` findings (unusual top-level directories) are advisory.
4. Re-run until the exit code is 0. Exit codes: `0` clean, `1` errors found, `2` usage or runtime failure.
5. For a machine-readable report (CI, aggregation), use `node scripts/validate.mjs <skill-dir> --json` and read `summary.errors` / `summary.ok`.

## What is checked

- Exactly one `SKILL.md` per directory, exact-case filename, YAML front matter between `---` markers.
- `name`: 1–64 chars, `[a-z0-9-]` only, no leading/trailing/consecutive hyphens, no XML tags, matches the directory name; `anthropic`/`claude` reserved words produce a warning.
- `description`: required, non-empty, ≤1024 chars, no XML tags; warns when it does not say when to use the skill.
- `compatibility` ≤500 chars; unknown front matter fields warn as non-portable.
- Structure: optional `scripts/`, `references/`, `assets/`; body links must point to existing files using forward slashes; SKILL.md over ~500 lines warns.

## Rules

- NEVER report a skill as conformant while any `error` finding is unresolved.
- NEVER edit the skill under review to make it pass without telling the owner which rules failed.
- The validator parses a YAML subset, not full YAML — a finding of "invalid YAML" on a file a real YAML parser accepts should be double-checked before acting on it (see README Limitations).
