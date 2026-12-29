# Changelog

## 0.1.0 — 2026-12-29

Initial release.

- License detection by fingerprints for 14 SPDX ids: MIT, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, GPL-2.0, GPL-3.0, LGPL-2.1, LGPL-3.0, MPL-2.0, Unlicense, CC0-1.0, BSL-1.0.
- Sources: LICENSE*/LICENCE*/COPYING*/UNLICENSE* text, NOTICE* presence, SPDX-License-Identifier headers in source files, package.json license field.
- Findings: missing license, ambiguous text (manual review required), license text that matches a fingerprint but carries substantially more text than the canonical license (added or edited clause) — `modified: manual review required`, package.json mismatch, missing/unparseable license field, conflicting license files, SPDX header mismatch, multi-license monorepo (info), Apache project without NOTICE (info).
- Human table, `--json`, `--quiet`, `--errors-only`, `--help`.
- Exit codes: 0 clean/info, 1 findings, 2 runtime error.
