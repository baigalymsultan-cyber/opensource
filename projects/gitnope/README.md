# gitnope

Audit your `.gitignore` — find tracked-but-ignored files, dead patterns, and redundant rules.

A `.gitignore` rots quietly: patterns for tools you stopped using, a rule duplicated under a broader one, and — the worst one — files git **tracks** that the ignore rules say should be ignored. Those files are not ignored at all: `git add .` keeps committing them while `git status` claims they are ignored. gitnope catches all three before they land in a repo.

## Why

- **Tracked-but-ignored files** are the classic `.env` leak vector: someone adds a rule, the file is already in the index, and everyone assumes it is safe. gitnope reports them as blockers.
- **Dead patterns** (rules that match nothing in the working tree) are noise that hides the rules that matter.
- **Redundant rules** (a narrow rule fully shadowed by an earlier, broader one) show the file evolved without anyone re-reading it.

## Install

No dependencies. Requires Node.js >= 18.

```bash
npm install -g gitnope
# or run directly from a checkout:
node bin/gitnope.js [dir]
```

## Usage

```bash
gitnope                # audit the current directory
gitnope path/to/repo   # audit another directory
gitnope --json         # machine-readable output (CI)
```

### Example

Given a repo where `build/out.js` is tracked despite `build/` being ignored:

```text
$ gitnope
gitnope — .gitignore audit

blocker  tracked file matches ignore rule: build/out.js (rule "build/", line 2)
warning  dead pattern (matches nothing in the working tree): "build/temp" (line 4)
info     redundant rule: "build/temp" (line 4) is shadowed by "build/" (line 2)

3 finding(s): 1 blocker, 1 warning, 1 info
```

`--json`:

```json
{
  "target": "/path/to/repo",
  "trackedMode": "git ls-files -ci --exclude-standard",
  "findings": [
    {
      "severity": "blocker",
      "type": "tracked-ignored",
      "file": "build/out.js",
      "rule": "build/",
      "line": 2,
      "source": ".gitignore"
    }
  ],
  "summary": { "blocker": 1, "warning": 1, "info": 1 }
}
```

### Findings

| Severity | Type | Meaning |
|---|---|---|
| `blocker` | `tracked-ignored` | git tracks this file, but an ignore rule matches it — the rule does nothing for it and may mislead people into thinking it is untracked |
| `warning` | `dead-pattern` | a non-negated rule matches nothing in the working tree (the `.gitignore` files themselves are not counted) |
| `info` | `redundant-rule` | a rule is fully shadowed by an earlier, broader rule |

Redundancy detection is deliberately conservative: a negation rule between the two rules suppresses the finding, because full git negation semantics over directory ancestry are subtle.

### Exit codes

| Code | Meaning |
|---|---|
| `0` | no blocker findings (warnings are fine) |
| `1` | at least one blocker — CI should fail |
| `2` | usage error (no `.gitignore`, unknown option) or an unexpected internal error (message on stderr) |

There is no `--fix` on purpose: ignore decisions belong to humans.

## How it works

- **Tracked files**: fast path runs `git ls-files -ci --exclude-standard` (git does the matching). If that fails, it falls back to `git ls-files` plus gitnope's own matcher; if git is unavailable, the tracked check is skipped with a note and the other findings still run.
- **Matcher**: gitnope implements the practical subset of gitignore(5) — comments, negation (`!`), dir-only patterns (trailing `/`), anchoring (leading `/` or embedded `/`), `**`, `*`, `?`, character classes, backslash escapes, and last-match-wins resolution. A rule that names a directory also covers everything inside it, like git.
- **Working tree scan**: recursive walk that skips `.git`. Symlinks are never followed, but their paths are collected and keep matching patterns alive — a pattern that matches only a symlink is not reported as dead.

### Negation under an excluded directory

Git never descends into a directory excluded by a directory pattern like `build/`, so `!build/important.md` under it cannot re-include the file — git reports `build/important.md` as tracked-ignored anyway. gitnope reproduces this: a negation rule is honored only when no ancestor directory of the file is itself ignored.

## Development

```bash
npm test        # node:test, no test framework to install
```

The audit engine is pure: tests feed it rule strings, tracked-file lists, and fixture trees built in temporary directories — no real git calls in the test suite.

## License

[MIT](../../LICENSE) — (c) 2026 Sultan Baigalym
