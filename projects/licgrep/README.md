# licgrep

Zero-dependency Node.js CLI that detects a project's license from `LICENSE` / `COPYING` / `NOTICE` files and `SPDX-License-Identifier` source headers, then checks that the result agrees with `package.json`. Reports inconsistencies across a monorepo.

licgrep does **not** draw legal conclusions. It reports a probable SPDX identifier with a confidence score — or `ambiguous: manual review required` when the text does not clearly match. It is not legal advice.

## Install

licgrep lives in the `projects/licgrep/` directory of the [opensource monorepo](https://github.com/baigalymsultan-cyber/opensource). No runtime dependencies; requires Node.js >= 18.

```sh
# Clone and run directly
git clone https://github.com/baigalymsultan-cyber/opensource
node opensource/projects/licgrep/bin/licgrep.js --help

# Or expose it on PATH
cd opensource/projects/licgrep && npm link
licgrep --help
```

## Usage

```sh
licgrep                 # scan the current directory
licgrep ./packages      # scan a different workspace root
licgrep --json          # machine-readable output
licgrep --quiet         # no output at all — exit code only, for CI
licgrep --errors-only   # report and fail on error findings only
licgrep --help
```

Example output:

```
licgrep — license report for /work/app (1 project)

project: .
  LICENSE                  MIT              100%    license-file
  package.json             MIT              —       package.json
  src/cli.js               MIT              —       spdx-header

findings:
  [info] .: Apache-2.0 detected but no NOTICE file found

summary: 0 errors, 0 warnings, 1 info
```

### What it checks

| Check | Severity |
|---|---|
| No `LICENSE`/`COPYING` file in a project | error |
| License text is ambiguous (below fingerprint threshold or several candidates) — `manual review required` | error |
| License text matches a fingerprint but carries substantially more text than the canonical license (added or edited clause, e.g. a Commons Clause appended to MIT) — `modified: manual review required` | error |
| `package.json.license` disagrees with the detected license | error |
| `package.json` has no `license` field or is unparseable | warning |
| Several license files in one project disagree | warning |
| `SPDX-License-Identifier` headers disagree with the license files | warning |
| A file could not be read (broken symlink, oversized, binary) and was skipped | warning |
| Monorepo projects use different licenses | info |
| Apache-2.0 project without a `NOTICE` file | info |

### Exit codes

- `0` — clean, or info-level findings only
- `1` — findings (errors and warnings by default; only errors with `--errors-only`)
- `2` — runtime error (bad directory, unknown option)

### CI example

```sh
licgrep --quiet || echo "license findings — fix them before release"
```

## Recognized licenses

MIT, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, GPL-2.0, GPL-3.0, LGPL-2.1, LGPL-3.0, MPL-2.0, Unlicense, CC0-1.0, BSL-1.0.

Detection sources, in priority order:

1. License file text — `LICENSE*`, `LICENCE*`, `COPYING*`, `UNLICENSE*` (fingerprinted against the canonical text).
2. `SPDX-License-Identifier:` headers in source files (`.js`, `.ts`, `.py`, `.go`, `.rs`, `.c`, `.sh`, and more).
3. `NOTICE*` files — reported as present, used for the Apache check.
4. `package.json.license` — declared value, compared against the detection.

## How detection works

licgrep uses **fingerprints, not a parser**: each supported license is a set of verbatim fragments from its canonical text. Before matching, text is normalized — lowercased, whitespace collapsed, quotes stripped, copyright header lines removed. A match requires ~90% of fragments to be found; close siblings are separated by "must not contain" clauses (e.g. BSD-2-Clause vs BSD-3-Clause, ISC vs 0BSD). Minimal `X OR Y` SPDX expressions in headers and `package.json.license` are accepted: the value is consistent when any member matches the detection, and deprecated `GPL-2.0-only` / `GPL-2.0-or-later` style ids compare equal to their base license.

## Limitations

- **Fingerprints, not a parser.** Heavily edited, reformatted beyond normalization, or shortened license texts fall below the confidence threshold and are reported as `ambiguous: manual review required`. That is intentional — licgrep refuses to guess.
- **Added or patched clauses are flagged, not silently accepted.** A text that matches a fingerprint but carries substantially more uncovered text than the canonical license — e.g. MIT with a Commons Clause appended — is reported as `modified: manual review required` with the probable base SPDX id and never with full confidence. The extra-text margin is a heuristic calibrated per license, not a legal judgment. Known boundary: fingerprints are sparse for long licenses (Apache, GPL family), so a short excerpt of such a license can absorb an appended clause without tripping the check; the check is reliable for fragment-dense licenses (MIT, ISC, BSD, Unlicense, BSL).
- **Text concatenated from two licenses is always ambiguous**, never "one of them".
- **No legal conclusions.** A detected SPDX id says the text resembles a standard license; it does not tell you what you may legally do. Not legal advice.
- **No network access** — everything runs locally, no dependencies, nothing is uploaded.
- SPDX headers are trusted as declared values; the check is consistency, not proof.

## Development

```sh
cd projects/licgrep
npm test          # node --test, 60+ tests
```

## License

MIT — see [LICENSE](LICENSE).
