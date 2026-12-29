# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
