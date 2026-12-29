# api-provider-safety

Rules for working with user-connected API providers: credential hygiene, the
error-triage order (attach → scope → UA/WAF → billing → rate limit →
reconnect), host restriction, and dated verification notes. Generalized from
production connector rules; no vendor specifics, no secrets.

## Contents

- `SKILL.md` — hard rules, triage order, worked example.
- `scripts/validate_triage.mjs` — validates the skill artifacts: the six
  triage steps in order (scoped to the "Error triage" section), the credential
  hygiene hard rules, and the worked example. Exit 0/1/2.
- `tests/` — 8 node:test cases over the validator, including reorder and drop
  mutations of the contract.

## Try it

```bash
node scripts/validate_triage.mjs SKILL.md   # OK
node --test tests/
```

## Adoption

Load the skill whenever a thread calls a third-party API through a stored
credential, or debug any 401/403/402/429 from a provider. Vendor-specific
credentials and hosts stay in the connector config, never in the skill.

## License

MIT — see the repository root [LICENSE](../../LICENSE).
