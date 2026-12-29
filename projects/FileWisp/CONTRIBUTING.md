# Contributing to FileWisp

Thanks for your interest. Bug reports, protocol fixes, and docs are all welcome.

## Ground rules

- **Keep it dependency-free at runtime.** The app is plain ES modules; tests use the built-in `node:test`.
- **Honesty over marketing.** Anything the app cannot do belongs in the README's limitations section, not in a footnote.
- **No secrets, ever.** Don't commit tokens, keys, or real credentials; tests use fixtures only.

## Workflow

1. Fork or branch from `main`.
2. Make your change with tests: `npm test` must stay green on Node 18+.
3. Keep the RU/EN READMEs in sync — a feature without a Russian paragraph is an incomplete feature.
4. Update `CHANGELOG.md` under an "Unreleased" heading.
5. Commit with a clear message; keep commits focused.
6. Open a PR describing what changed and why.

## Protocol changes

`lib/wire.js` defines the wire format. Any change to frames or control messages must:

- bump the format documentation in both READMEs,
- update the test vectors in `tests/wire.test.mjs`,
- be backwards-compatible within a transfer session or explicitly marked breaking.

## Reporting security issues

See [SECURITY.md](SECURITY.md). Please don't open public issues for vulnerabilities.
