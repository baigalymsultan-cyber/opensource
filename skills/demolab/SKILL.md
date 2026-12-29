---
name: demolab
description: >-
  Run a fast, reproducible prototype experiment to test a hypothesis and get a
  verdict. Use when the user says "проверь гипотезу", "will X work?", "which
  approach is faster/lighter/better", "сделай эксперимент", "run a quick
  benchmark", or when a design decision is disputed and evidence is cheaper
  than debate. Covers hypothesis framing, minimal repro, measurement, and the
  lab report.
---

# demolab

Answer "will it work?" with a small, honest experiment instead of an opinion:
state the hypothesis, build the minimum thing that can prove it wrong, measure,
and report the verdict with the reproduction steps.

## When to use

- A technical decision is disputed and one measurement would settle it.
- The user asks to validate an idea, approach, library, or configuration
  before building the real thing.

## Workflow

1. **Frame the hypothesis.** One sentence: "<X> will <behave> because <mechanism>."
   Name the number that proves it right or wrong *before* building anything.
2. **Design the minimal repro.** The smallest runnable artifact that can
   falsify the hypothesis — a script, a tiny page, a config diff. No
   production polish. Reuse templates from `scripts/new_lab.sh` to scaffold.
3. **Measure honestly.** Record raw numbers (runs, medians, error rates), the
   environment (Node/browser version, machine class), and every deviation from
   the plan. A measurement that surprises you is a finding, not a mistake to
   hide.
4. **Verdict.** Confirmed / refuted / inconclusive — with the margin. Name what
   would change the verdict in a real system.
5. **Report.** Fill `TEMPLATE.md`. Include exact reproduction steps and all
   files in the lab directory; anyone must be able to rerun it.
6. **Decide.** State the engineering decision that follows. If inconclusive,
   say what the next, more expensive experiment would be — or recommend
   deciding on other grounds.

## Rules

- One lab tests one hypothesis. A second question gets a second lab.
- No cherry-picking: report the median and the spread, not the best run.
- The lab directory is disposable; the report is not. Keep the report small
  and standalone.

## Example

Hypothesis: "Reading a 50 MB CSV with `split('\n')` will be slower than a
buffered line reader in Node 20 on this machine." Lab: `scripts/new_lab.sh
csv-read`, two runners, 20 runs each, median ± spread in the report. Verdict:
"Refuted for this size — naive split wins by 2.1x; revisit above 500 MB."

## See also

- `TEMPLATE.md` — lab report skeleton.
- `scripts/new_lab.sh` — scaffold a lab directory.
- `tests/` — scaffold script checks.
