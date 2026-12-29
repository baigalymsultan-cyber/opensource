# Changelog

## 0.1.0 — 2026-12-29

- Initial release: agent skill (SKILL.md) + zero-dependency audit CLI (scripts/audit.mjs).
- Checks: secrets (AWS keys, RSA private blocks, API tokens, .env with real values), LICENSE (MIT), README (Install/Usage), CI workflow, .gitignore presence, TODO/FIXME/HACK counter, junk-file candidates, files >1MB, personal emails and home paths.
- Output: human-readable table, `--json`, exit 1 on blockers.
- 14 tests on fixtures; CI on Node 18/20/22.
