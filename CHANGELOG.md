# Changelog

All notable changes to the opensource catalog are documented in this file.
Per-project details live in each project's own `CHANGELOG.md`. The format is
based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.3.0] - 2026-12-29

Wave 3: three new tools, feature upgrades to the three browser tools, and the
roundtrip/cancel fixes from PRs #4–#6.

### Added

- **tododebt** (`projects/tododebt`) — CLI that audits TODO/FIXME/HACK/XXX
  markers as a debt policy: marker scan with comment/string detection, glob
  `--ignore`, policy rules requiring an issue and an owner, marker age via
  `git blame`, `--json` and GitHub Actions annotations. Bilingual README with
  an honest Limitations section.
- **licgrep** (`projects/licgrep`) — CLI that detects a project's license by
  fingerprinting LICENSE/COPYING/NOTICE text and SPDX headers (14 SPDX ids),
  cross-checks `package.json`, and flags inconsistencies across a monorepo.
  Ambiguous or modified license text is reported for manual review; it is not
  legal advice.
- **skilldoctor** (`skills/skilldoctor`) — agent skill + CLI that validates a
  `SKILL.md` directory against the portable Agent Skills specification:
  front-matter rules, body link checks, a YAML-subset parser, and
  self-validation of its own skill. Bilingual README with Limitations.

### Changed

- FileWisp 0.2.0 → 0.3.0: the sender can cancel an active transfer and the
  receiver is notified; cancel is kept as a terminal session status (PRs #3, #4).
- converthut 0.2.0 → 0.3.0: YAML as an output format, Ctrl/Cmd+Enter
  conversion, and `aria-live` status regions (PR #3).
- redactlet 0.1.1 → 0.2.0: clipboard fallback for restricted paste targets,
  a Reset control, and AA-contrast theming (PR #3).

### Fixed

- converthut: nested arrays of scalars survive the YAML serialize/parse
  roundtrip without silent data corruption (PR #6).
- licgrep: additive license edits (e.g. an appended clause) are flagged as
  `modified: manual review required` instead of passing as a clean match (PR #5).
- FileWisp/converthut/redactlet: cancel and failure statuses stay terminal —
  late ICE/chat events after a session ends can no longer resurrect it (PR #4).
- tododebt: GitHub annotations are escaped, ages are reported as whole days,
  empty `--marker` and negative `--ignore` globs are usage errors, and
  apostrophes or prose lines no longer hide markers.

## [0.2.0] - 2026-12-29

Catalog release: version bumps, per-project changelogs, and the wave-2 review
fixes for FileWisp, gitnope, mimescope, prepubcheck, and redactlet.
