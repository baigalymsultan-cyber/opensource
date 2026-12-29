# codebase-guardrails

Encode a codebase's standing invariants — hard blockers, immutable semantics,
closed work, verification gates — into a `GUARDRAILS.md` that every task in
that repo reads before planning. Generalized from production ERP guardrails
where posted financial history must never be rewritten.

## Contents

- `SKILL.md` — triggers, workflow, worked example, anti-patterns.
- `TEMPLATE-GUARDRAILS.md` — the file skeleton to drop into any repo.

## Adoption

1. Copy `TEMPLATE-GUARDRAILS.md` to the target repo root as `GUARDRAILS.md`.
2. Fill it with the owner (or from ADRs and issue history).
3. Reference it in CONTRIBUTING.md and every task brief touching that repo.

## License

MIT — see the repository root [LICENSE](../../LICENSE).
