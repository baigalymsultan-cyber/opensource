# tododebt

Audit TODO/FIXME debt — a debt policy, not grep.

Every codebase carries markers: `TODO`, `FIXME`, `HACK`, `XXX`. A plain grep buries real debt under string literals, generated code, and decade-old noise. tododebt turns markers into a policy: markers must carry an issue, an owner, and a recent-enough date, or they become errors with a named reason.

## Why

- **Unmanaged debt** — a `TODO` with no issue and no owner is a wish, not a plan. tododebt flags it.
- **Rotting debt** — a `FIXME` from three years ago is not "in progress"; it is abandoned. `--max-age` uses `git blame` to catch markers that stopped being maintained.
- **Noise** — `const s = "TODO: later"` is a string, not a debt. The scanner detects comment context per file type and stays quiet inside string literals.

## Install

No dependencies. Requires Node.js >= 18.

```bash
npm install -g tododebt
# or run directly from a checkout:
node bin/tododebt.js [dir]
```

## Usage

```bash
tododebt                          # audit the current directory
tododebt path/to/repo             # audit another directory
tododebt --require-issue          # TODO(#123) or TODO: https://… or it is an error
tododebt --require-owner          # TODO(@name) or it is an error
tododebt --max-age 90             # markers older than 90 days are errors (git blame)
tododebt --strict                 # warnings (TODO, HACK, XXX) also fail CI
tododebt --marker NOTE --marker SECURITY   # custom markers (repeatable)
tododebt --ignore "gen/" --ignore "*.min.js"  # ignore globs (repeatable)
tododebt --json                   # machine-readable output (CI)
tododebt --github                 # GitHub Actions annotations
```

### Severity and exit codes

- **error** — `FIXME` and `SECURITY` markers, any marker that violates an enabled policy (`--require-issue`, `--require-owner`, `--max-age`), and any warning under `--strict`.
- **warning** — `TODO`, `HACK`, `XXX` and custom markers that satisfy all enabled policies.

Exit codes: `0` — clean or warnings only; `1` — error-level findings; `2` — usage error (bad flag, missing directory).

### Issue and owner references

`--require-issue` accepts these shapes after the marker:

```js
// TODO(#123) — bare issue number
// TODO(org/repo#123) — cross-repo issue
// TODO: https://github.com/org/repo/issues/123 — URL
// TODO(@sultan): https://… — owner and issue together
```

`--require-owner` accepts `TODO(@name)`.

### Age mode (git blame)

`--max-age N` needs history. Inside a git repository tododebt runs `git blame --porcelain` per file with findings and reports each marker's age in days; uncommitted lines are errors. Outside a git repository the age rule is skipped, the human output prints a note, and `--json` reports `"ageAvailable": false` so CI can tell the two modes apart.

### Output formats

- **human** (default) — `file:line:col  severity  MARKER — reason`, plus notes and a summary.
- **`--json`** — `{ ageAvailable, notes, findings: [...] }`, findings sorted by file, line, column; `ageDays` present only when age is known. Stable across runs for diffing and CI.
- **`--github`** — one `::error file=…,line=…,col=…::` or `::warning …` annotation per finding, rendered inline by GitHub Actions.

## Limitations

- **Comment detection is a line-oriented heuristic, not a parser.** It knows the comment syntax of common file types (`//`, `#`, `<!-- -->`, `/* */`) and ignores markers inside string literals — including escaped quotes and template literals. It does not track multi-line state across lines, so a marker inside a multi-line string literal may be reported, and exotic nesting (a comment marker inside a string inside a comment) can mislead it. The policy verdicts (issue, owner, age) are exact; only the comment/string distinction is heuristic. Apostrophes inside words (`don't`) never open a string, and a quote left open at end of line is not a literal. Text formats (`.md`, `.markdown`, `.txt`) have no comments or strings — every marker occurrence counts; on code lines a marker needs comment context or a note-style prefix (bullet, heading, numbering).
- **Blame mode requires git.** `--max-age` outside a repository (or on untracked files) is skipped with a note, not silently. Shallow clones may report unavailable blame for files with truncated history.
- **Unknown extensions** are scanned with the `//`, `/* */`, `#` comment trio; binary files (>1 MiB or a NUL byte in the first 8 KiB) are skipped.
- **Dotfiles are scanned on purpose.** `.env`, `.github/`, and other hidden files are included — secret-bearing files often carry TODO debris (`TODO: rotate this key`). If secret values inside them trigger false findings, exclude them explicitly (`--ignore '.env*'`).
- **Markers are case-sensitive** — `todo` is not `TODO`. Word boundaries apply: `TODOS` or `myTODO` do not match.

## Examples

Policed debt in a comment:

```js
// TODO(#47): cache eviction is O(n²), see the benchmark notes
// FIXME(@sultan): race between resolve and reject — fix before 0.3
// TODO: https://github.com/org/repo/issues/512
```

What tododebt flags with `--require-issue --max-age 90`:

```
src/cache.js:41:7  error  TODO — missing issue reference (expected TODO(#123), TODO(org/repo#123) or a URL)
src/net.js:12:4  error  FIXME — fixme marker (127d old)
```

CI workflow:

```yaml
- run: npx tododebt . --require-issue --json
```

## License

MIT — see the repository-level LICENSE.
