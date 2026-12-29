# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-29

### Added

- Initial release.
- Audit of a `.gitignore` file with three finding types:
  - `tracked-ignored` (blocker): files git tracks that ignore rules match, via `git ls-files -ci --exclude-standard` with a fallback to `git ls-files` plus gitnope's own matcher;
  - `dead-pattern` (warning): non-negated rules matching nothing in the working tree;
  - `redundant-rule` (info): rules fully shadowed by an earlier, broader rule (conservative probe-based check, suppressed when a negation rule sits between).
- Own gitignore matcher implementing the practical subset of gitignore(5): negation, dir-only patterns, anchoring, `**`, `*`, `?`, character classes, escapes, last-match-wins.
- `--json` output for CI.
- Exit code 1 only on blocker findings; 0 otherwise; 2 on usage errors.
- 33 tests on the built-in `node:test` runner; the audit engine is pure and tested without real git calls.

[0.1.0]: https://github.com/baigalymsultan-cyber/opensource/releases/tag/v0.2.0
