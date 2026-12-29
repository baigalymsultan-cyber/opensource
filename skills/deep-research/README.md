# deep-research

A skill for producing cited, fact-checked research reports: scope a question,
gather sources wide, read primary sources deep for load-bearing claims, verify,
and synthesize into a verdict-first report. A validator script enforces the
citation contract.

## Contents

- `SKILL.md` — triggers, workflow, citation rules, worked example.
- `TEMPLATE.md` — report skeleton (verdict → evidence table → reasoning → caveats → sources).
- `scripts/check_report.mjs` — structural validator (exit 0/1/2).
- `tests/` — 6 node:test cases over the validator.

## Try it

```bash
node scripts/check_report.mjs TEMPLATE.md   # will FAIL: template placeholders
node --test tests/
```

## License

MIT — see the repository root [LICENSE](../../LICENSE).
