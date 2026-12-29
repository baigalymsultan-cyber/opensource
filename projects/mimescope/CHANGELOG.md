# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-12-29

### Fixed

- `ftyp` ISO-media detection now reads the major brand: `qt  ` maps to `mov`,
  `isom`/`mp42`/`mp41`/`iso2` to `mp4`, and unknown brands report a generic
  `ISO media (ftyp)` that never triggers a mismatch (`.mov` files are no longer
  flagged against MP4).
- Read errors during `--all` are reported per file as `error` entries and produce
  exit code 2 for partial failures instead of a stack trace with exit 1.
- README (EN+RU): the OXML heuristic is described as a heuristic, and a
  Limitations section documents ftyp brands, OOXML markers, the java-class /
  Mach-O fat overlap, symlink skipping, and the 8 KiB sniff window.

### Tests

- 23 tests including `.mov` brand and unreadable-file regressions.

[0.1.1]: https://github.com/baigalymsultan-cyber/opensource/releases/tag/v0.2.0

## [0.1.0] - 2026-12-29

### Added

- Initial release.
- Real file-type detection from magic bytes with a built-in signature table: PNG, JPEG, GIF, PDF, ZIP (including OOXML docx/xlsx/pptx), GZIP, ELF, WASM, MP4 (`ftyp` at offset 4), RIFF containers (wav/avi/webp plus generic), SQLite, 7Z, BZIP2, Java class, Windows executable (MZ).
- Extension vs. real-type comparison with alias handling (`jpeg`/`jpg`, `gzip`/`gz`, and similar).
- `--all` flag: check every file in a directory recursively (`.git` skipped).
- `--json` output for CI.
- Exit code 1 on any extension mismatch (CI mode), 0 otherwise, 2 on usage errors.
- Only the first 8 KiB of each file is read; no dependencies, no network.
- 19 tests on the built-in `node:test` runner with hand-written fixture headers and CLI tests via child processes.

[0.1.0]: https://github.com/baigalymsultan-cyber/opensource/releases/tag/v0.2.0
