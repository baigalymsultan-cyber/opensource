# Contributing to envetch

Thanks for your interest in improving envetch!

## Development setup

Requirements: Node.js >= 18 and npm. The project has zero runtime dependencies, so setup is just:

```bash
git clone https://github.com/baigalymsultan-cyber/envetch
cd envetch
npm test
```

## How to contribute

1. Open an issue describing the bug or feature before large changes.
2. Fork the repository and create a feature branch (`git checkout -b feat/my-change`).
3. Add or update tests for any behavior change. `npm test` must pass on Node 18, 20, and 22.
4. Keep the zero-dependency policy: use Node.js built-ins only.
5. Update both `README.md` and `README.ru.md` when behavior or flags change.
6. Add an entry under "Unreleased" in `CHANGELOG.md`.
7. Commit with a clear message (`feat:`, `fix:`, `docs:`, `test:`, `chore:` prefixes are appreciated) and open a pull request.

## Security-sensitive contributions

envetch's core promise is that secret values never reach its output. When touching
`lib/scan.js`, `lib/render.js`, or `bin/envetch.js`:

- never add a code path that passes raw `.env` values beyond key extraction;
- add a test asserting the new path does not leak values;
- describe the security impact in your pull request.

## Code style

- CommonJS (`require`/`module.exports`), plain JavaScript, no build step.
- Keep functions small and comment only the non-obvious.
