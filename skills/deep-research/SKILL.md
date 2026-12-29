---
name: deep-research
description: >-
  Produce a cited, fact-checked research report on any question. Use when the
  user asks to "research X", "deep dive into X", "сделай глубокое исследование",
  "сравни варианты с источниками", needs a decision brief with verified
  numbers, or when a claim you are about to publish must be sourced. Covers
  scoping, source gathering, claim verification, contradiction handling, and
  the final report format.
---

# deep-research

Turn a question into a decision-ready report where every material claim carries
a source you actually opened, uncertain claims are labeled, and contradictions
between sources are surfaced instead of averaged away.

## When to use

- The user asks for research, a comparison, a market/tech overview, or a
  decision brief.
- You are about to state numbers, dates, or names in a deliverable and have no
  retrieved source for them.

## Workflow

1. **Scope the question.** Write the decision the research serves and 3–7
   sub-questions. If every plausible answer leads to the same next step,
   narrow or abandon the research.
2. **Gather breadth first.** Use wide search queries per sub-question
   (different phrasings, different source types: docs, benchmarks, changelogs,
   issue trackers, official announcements). Log every promising hit in the
   working notes with its URL.
3. **Read deep on load-bearing claims.** Open the primary source (spec, docs,
   pricing page, release notes) for every number or fact the conclusion
   depends on. A search snippet is never a citation.
4. **Verify.** For each material claim, note: source URL, what exactly the
   source showed, and the date (from the source, not your memory). If two
   sources disagree, report both with dates and say which you trust and why.
5. **Synthesize.** Write the report per TEMPLATE.md: verdict first, then
   evidence, then caveats and open questions.
6. **Self-check.** Run `node scripts/check_report.mjs <report.md>` — it fails
   the report that cites domains it never lists in Sources, or that contains
   unqualified quantitative claims without nearby citations.

## Citation rules (hard)

- Every number, date, version, or name from the web carries a citation to a
  URL listed in the report's `## Sources` section.
- Knowledge from training is labeled: "from training data, not checked this
  session".
- If you cannot re-verify a number later, write "I can't evidence that from
  here" — never reconstruct a plausible trail.

## Example

Input: "Which static host is cheaper for a 5 GB traffic/month site: GitHub
Pages or Cloudflare Pages?"

- Bad: a paragraph of hedged generalities, no sources.
- Good: verdict ("GitHub Pages — free for public repos, but its 100 GB/month
  soft bandwidth limit is the binding constraint; Cloudflare Pages is
  unlimited on free tier [source]"), a small comparison table with per-cell
  citations, and a caveat naming what would reverse the verdict.

## See also

- `TEMPLATE.md` — report skeleton.
- `scripts/check_report.mjs` — report validator (node:test covered in
  `tests/`).
