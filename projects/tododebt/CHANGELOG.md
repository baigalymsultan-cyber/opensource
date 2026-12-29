# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-29

Initial release.

- Marker scan for `TODO`, `FIXME`, `HACK`, `XXX` and custom `--marker` values,
  with per-file-type comment-context detection — markers inside string
  literals are not debt.
- Glob `--ignore` patterns (repeatable); binary files and generated noise are
  skipped by the walker.
- Policy rules: `--require-issue` (issue number, org/repo#N, or URL),
  `--require-owner` (`TODO(@name)`), `--strict` to fail warnings too.
- Age mode: `--max-age N` reads `git blame --porcelain` and reports each
  marker's age in whole days; uncommitted lines are errors; outside a git
  repository the rule is skipped and `--json` reports `ageAvailable: false`.
- Human summary, `--json` for CI, and `--github` annotations (escaped).
- Exit codes: 0 clean or warnings only, 1 error-level findings, 2 usage error
  (bad flag, missing directory).
- Bilingual README (EN + RU) with an honest Limitations section.
- Node-based test suite (`node:test`); CI for Node 18/20/22.
