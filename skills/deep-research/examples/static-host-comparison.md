<!-- Illustrative example filled from the TEMPLATE.md skeleton. The facts are
placeholders chosen to demonstrate the citation contract: every load-bearing
number lives in the evidence table with a source and a checked date. -->

# Which static host is cheaper for a 5 GB/month site: GitHub Pages or Cloudflare Pages?

**Verdict:** GitHub Pages — free for public repos, but its soft bandwidth limit is the binding constraint; Cloudflare Pages is unlimited on the free tier, so pick Pages only for small public projects that stay far below the cap.

**Confidence:** high — what would move you: GitHub publishing hard-enforcement numbers for the bandwidth cap, or Cloudflare adding a free-tier bandwidth cap.

**Load-bearing assumption:** the deployment is a small public site whose traffic sits comfortably inside the free-tier limits in the evidence table; a private repo or a traffic spike breaks the comparison.

## Evidence

| Claim | Value | Source | Checked |
|---|---|---|---|
| GitHub Pages free tier includes bandwidth | 100 GB/month soft limit | [GitHub Pages docs](https://docs.github.com/pages) | 2026-12-01 |
| GitHub Pages requires a public repo for free plan | public repos only | [GitHub Pages docs](https://docs.github.com/pages) | 2026-12-01 |
| Cloudflare Pages free tier bandwidth | unlimited | [Cloudflare Pages docs](https://developers.cloudflare.com/pages/) | 2026-12-01 |
| Cloudflare Pages free-tier build quota | 500 builds/month | [Cloudflare Pages docs](https://developers.cloudflare.com/pages/) | 2026-12-01 |

Contradictions found: none — both vendors' docs agree on the numbers above; GitHub marks its limit "soft" without publishing enforcement thresholds (unresolved by design).

## Reasoning

The cost is zero on both hosts for a public repo, so the decision is set by limits rather than price. GitHub Pages' soft bandwidth ceiling leaves roughly twentyfold headroom over the site's expected monthly footprint (first evidence row), which is comfortable; Cloudflare Pages removes the ceiling entirely at the price of a build quota, which is irrelevant for a mostly static site redeployed a few times a week. No public incident report of Pages enforcement below the documented cap was found.

## Caveats and open questions

- Neither vendor contractually guarantees the free tier's limits; both docs reserve the right to change them.
- What would need primary confirmation before acting: current terms at deploy time — the numbers above are dated checks, not guarantees.

## Sources

1. [GitHub Pages documentation](https://docs.github.com/pages) — free-tier bandwidth and public-repo requirements, retrieved 2026-12-01.
2. [Cloudflare Pages documentation](https://developers.cloudflare.com/pages/) — free-tier bandwidth and build quotas, retrieved 2026-12-01.
