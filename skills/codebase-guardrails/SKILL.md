---
name: codebase-guardrails
description: >-
  Encode and enforce a codebase's standing invariants before autonomous work.
  Use when entering an unfamiliar repo, before planning changes in a codebase
  with financial/legal/semantic constraints, when the user says "don't touch
  X", "only research here", "be careful with the billing/auth/contracts
  code", or when an agent previously made an unauthorized change. Generalized
  from production ERP guardrails.
---

# codebase-guardrails

Before an agent plans or edits code it does not yet understand, extract the
codebase's standing constraints into a `GUARDRAILS.md` and let every future
task read it first. The pattern comes from production ERPs, where one wrong
edit to posted financial history is a business incident, not a bug.

## When to use

- First contact with a codebase that has non-obvious forbidden zones.
- The owner names areas, semantics, or decisions that must never be touched.
- Recovering after an agent violated an undocumented constraint.

## Workflow

1. **Collect constraints from the owner and the repo.** Three questions:
   - *Hard blockers* — what must never be modified without an explicit owner
     decision? (contracts, migrations of posted data, external API semantics,
     frozen report definitions)
   - *Immutable semantics* — what behaviors are load-bearing assumptions?
     (auth flow, money rounding, status lifecycles, i18n requirements)
   - *Closed work* — what was recently finished and should not be reopened
     without a proven regression?
2. **Write GUARDRAILS.md** from TEMPLATE.md. Every entry needs: an id, the
   exact scope (files/symbols/adrs), and the rule. Vague rules ("be careful
   with payments") are not guardrails; named scopes are.
3. **Define verification gates.** What must pass after any meaningful change:
   the test command, the lint command, any manual check. Gates must be
   runnable by an agent, not "make sure it works".
4. **Attach it.** Put GUARDRAILS.md at the repo root (or `.obvious/`), link it
   from CONTRIBUTING, and reference it in every task brief that touches the
   repo. A guardrail nobody loads is a diary entry, not a guardrail.
5. **Enforce during work.** A blocked area blocks only its own scope — never
   the whole project. Research and docs in a blocked area are allowed; code
   changes are not. If a test or scanner reveals a real regression in closed
   work: investigate → fix → add regression test → re-verify.
6. **Revise on owner decisions only.** Guardrails change when the owner
   changes their mind, dated and versioned — never because an edit was
   inconvenient.

## Example entry

```markdown
| Blocker | Scope | Rule |
|---|---|---|
| AUTH-FLOW | src/auth/**, ADR-007 | No changes without owner decision. Research + docs only. |
```

Anti-pattern: "don't break auth."

## See also

- `TEMPLATE-GUARDRAILS.md` — the file skeleton.
- `README.md` — adoption notes.
