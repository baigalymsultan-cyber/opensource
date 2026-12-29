# Contributing

1. Fork, create a feature branch from `main`.
2. No runtime dependencies — the CLI must stay zero-dependency (Node >= 18 built-ins only).
3. Add or update tests under `tests/` (node:test) for every new check.
4. Run `npm test` before opening a PR; CI runs Node 18/20/22.
5. New audit checks must set an appropriate severity (`blocker` | `warn` | `info`) and a concrete `suggestedFix`.
6. Blockers must never be silently downgraded or filtered.
