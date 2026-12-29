# codebase-guardrails

Encode a codebase's standing invariants — hard blockers, immutable semantics,
closed work, verification gates — into a `GUARDRAILS.md` that every task in
that repo reads before planning. Generalized from production ERP guardrails
where posted financial history must never be rewritten.

## Contents

- `SKILL.md` — triggers, workflow, worked example, anti-patterns.
- `TEMPLATE-GUARDRAILS.md` — the file skeleton to drop into any repo.
- `scripts/validate_template.mjs` — structural validator for any `GUARDRAILS.md`
  (exit 0/1/2; `--strict` also rejects unfilled placeholders).
- `tests/` — 8 node:test cases over the validator.

## Try it

```bash
node scripts/validate_template.mjs TEMPLATE-GUARDRAILS.md            # OK (skeleton)
node scripts/validate_template.mjs TEMPLATE-GUARDRAILS.md --strict   # FAIL: placeholders
node --test tests/
```

## Adoption

1. Copy `TEMPLATE-GUARDRAILS.md` to the target repo root as `GUARDRAILS.md`.
2. Fill it with the owner (or from ADRs and issue history).
3. Validate: `node scripts/validate_template.mjs GUARDRAILS.md --strict`.
4. Reference it in CONTRIBUTING.md and every task brief touching that repo.

## License

MIT — see the repository root [LICENSE](../../LICENSE).
