# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-29

### Added

- Initial release.
- Scan sources for environment variable usage: `.js`/`.mjs`/`.cjs`/`.ts` (`process.env.X`, bracket access, `import.meta.env`, Bun/Deno), `.py` (`os.environ`, `os.getenv`), `.env` files (keys only), `docker-compose*.yml`, Dockerfiles, and GitHub Actions workflows.
- Generate `.env.example` with comments and `<your-value-here>` placeholders only — real values are never copied.
- `--check` flag: exit 1 when `.env.example` is outdated or incomplete (CI-friendly).
- `--format json|dotenv` output formats.
- required/optional detection (required = referenced in code without a default).
- Security guarantee: `.env` values are read only to identify existing keys and are immediately discarded; they never reach output or reports.
- 15 tests on the built-in `node:test` runner, including leak-prevention cases.
- GitHub Actions CI across Node.js 18, 20, and 22.

[0.1.0]: https://github.com/baigalymsultan-cyber/envetch/releases/tag/v0.1.0
