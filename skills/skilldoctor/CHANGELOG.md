# Changelog

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-29

Initial release.

- Agent skill + zero-dependency CLI that validates a `SKILL.md` directory
  against the portable Agent Skills specification.
- Rules: exactly one case-sensitive `SKILL.md` per directory; front matter
  must parse (YAML-subset mini-parser); `name` and `description` constraints;
  `compatibility` length; warnings for non-portable front-matter fields and
  reserved words; directory-layout info; body link checks; soft ~500-line
  limit.
- CLI: human-readable findings, `--json`, exit codes 0 (no errors), 1
  (validation errors), 2 (usage or runtime failure).
- Bilingual README (EN + RU) with a Limitations section covering the YAML
  subset, the evolving specification, the "when to use" heuristic, and
  reserved-word warnings.
- Node-based test suite (`node:test`) covering every rule, boundary values,
  CLI exit codes, and self-validation of skilldoctor's own SKILL.md; CI for
  Node 18/20/22.
