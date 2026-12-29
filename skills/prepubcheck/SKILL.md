# Skill: Pre-Publication Repository Audit

## When to apply

Use this skill when a repository is being prepared for public publication — before the first public push, before making a private repo public, or before sharing a codebase outside the team. The goal is to catch secrets, hygiene issues, and missing community files that would be embarrassing or dangerous once the code is visible to the world.

## Inputs

- A local repository checkout (the audit runs on a working tree or a given path).
- Optional flags: `--json` (machine-readable output), `--path <dir>` (target directory).

## Steps

1. Locate the skill directory and run `node scripts/audit.mjs --path <repo-root>`.
2. Read the findings table. Every row has: **severity** (`blocker` | `warn` | `info`), **file**, an **explanation**, and a **suggested fix**.
3. For each `blocker`, apply the suggested fix (or advise the owner to) BEFORE publishing. Blockers must never be hidden, suppressed, or downgraded — a repo with blockers is not ready to publish, period.
4. Re-run the audit after fixes and confirm blockers reach zero.
5. Share the report with the repo owner, including remaining `warn`/`info` items as a punch list.

## Report format

Findings are reported as a table:

| severity | file | explanation | suggested fix |
|----------|------|-------------|---------------|

- `blocker` — must be fixed before publication (e.g. a real-looking secret, a `.env` with real values, a private RSA key).
- `warn` — should be fixed (e.g. missing LICENSE, missing CI, files >1MB).
- `info` — worth reviewing (e.g. TODO/FIXME count, junk-file candidates).

## Rules

- NEVER hide, filter out, or mark blockers as resolved without a verified fix.
- NEVER publish or push while any blocker remains open.
- The CLI exits with code 1 when blockers exist; treat a non-zero exit as "not ready".
