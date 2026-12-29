# GUARDRAILS — <repo name>

Standing constraints for any autonomous work in this repository. Revise only by
owner decision, with a dated note. A blocked area blocks only its own scope.

## Hard blockers (no code changes without owner decision)

| ID | Scope | Rule | Notes |
|---|---|---|---|
| <ID-1> | <exact files/symbols/ADRs> | <what is forbidden> | <research/docs allowed, memo path, ...> |

## Immutable semantics (never change or invent)

- <behavior>: <the invariant, stated precisely>.
- <Never invent> <financial/tax/contract/API semantics — where the authoritative definition lives>.

## Closed work (do not reopen without a proven regression)

- <feature/checkpoint/PR>: <reopen protocol: investigate → fix → regression test → verify>.

## Verification gates (after every meaningful change)

| Gate | Command | Expected |
|---|---|---|
| tests | <exact command> | green |
| lint | <exact command> | green |
| <manual gate> | <how an agent runs it> | <observable result> |

## Change log

- <YYYY-MM-DD>: <what changed and by whose decision>.
