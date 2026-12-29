# Lab: <name>

**Hypothesis:** <X will behave Y because mechanism.>

**Falsification threshold:** <the pre-committed number that decides it.>

## Method

<The minimal repro, in a paragraph. Files involved, how to run.>

## Environment

- Node / browser version: <from `node --version` or `navigator.userAgent`>
- Machine class: <e.g. CI runner 2vCPU, or local laptop>
- Date: <YYYY-MM-DD>

## Results

| Run | Approach A (ms) | Approach B (ms) |
|---|---|---|
| 1 | | |
| … | | |
| **median ± spread** | | |

Deviations from the plan: <none, or list honestly.>

## Verdict

**Confirmed / Refuted / Inconclusive** — <the margin and the one-line interpretation.>

What would change this in a real system: <scale, concurrency, data shape...>

## Decision

<The engineering decision that follows, or the next experiment if inconclusive.>

## Reproduce

```bash
<exact commands from a clean checkout>
```
