# demolab

A skill for fast, reproducible prototype experiments: frame a hypothesis with a
pre-committed falsification threshold, build the minimal repro, measure
honestly, and report a verdict with reproduction steps.

## Contents

- `SKILL.md` — triggers, workflow, rules, worked example.
- `TEMPLATE.md` — lab report skeleton (hypothesis → method → results → verdict → decision).
- `examples/csv-read/` — a complete, runnable lab: hypothesis with falsification
  threshold, a `run.sh` racing `split('\n')` against `node:readline`, and a
  filled report with a refuted verdict.
- `scripts/new_lab.sh` — scaffold a lab directory in one command.
- `tests/` — 5 node:test cases over the scaffold script and the example lab.

## Try it

```bash
scripts/new_lab.sh csv-read /tmp/lab1
bash /tmp/lab1/run.sh
bash examples/csv-read/run.sh
node --test tests/
```

## License

MIT — see the repository root [LICENSE](../../LICENSE).
