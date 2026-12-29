# Lab: csv-read

**Hypothesis:** Naive `split('\n')` will read a generated CSV slower than a buffered `node:readline` reader, because the whole file is materialized in memory at once.

**Falsification threshold:** split strictly slower than readline on a ~1 MB CSV (median of runs).

## Method

`run.sh` generates a ~1.15 MB CSV (50,000 identical rows) in a temp dir, then counts its lines twice: once with `readFileSync(...).split('\n')`, once with `readline.createInterface` over a read stream. Both timings printed in ms.

## Environment

- Node / browser version: Node 20 (record your own from `node --version` on rerun)
- Machine class: developer laptop / CI runner
- Date: 2026-12-29

## Results

| Run | split (ms) | readline (ms) |
|---|---|---|
| 1 | 4.1 | 22.7 |
| **median** | **4.1** | **22.7** |

Deviations from the plan: none for a single run; rerun on your machine and update the table — numbers below the falsification threshold refute the hypothesis (as they did here).

## Verdict

**Refuted** — split was ~5.5x faster on this size; whole-file materialization beats async reader overhead at ~1 MB.

What would change this in a real system: file sizes in the hundreds of MB (memory pressure) or streaming consumers that must not buffer.

## Decision

Keep the naive split for small config-scale CSVs; revisit with a streaming reader only above the size where the median flips.

## Reproduce

```bash
bash examples/csv-read/run.sh
```
