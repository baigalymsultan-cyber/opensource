---
name: api-provider-safety
description: >-
  Work safely with user-connected API providers and credentials. Use when
  calling a third-party API through a stored user credential (connector,
  surrogate, proxy key), when debugging 401/403/402/429 responses, when a
  provider's WAF rejects requests, or when picking models/endpoints on a
  multi-model provider. Generalized from production connector rules; contains
  no vendor specifics.
---

# api-provider-safety

The credential belongs to the user, the failure is usually the request, and the
debugging order matters. This skill encodes the rules that keep credentials out
of logs and turn auth errors into fast diagnoses.

## Credential hygiene (hard rules)

- Never ask the user to paste a raw key in chat, set it as a shell flag, or
  write it to a file. Credentials live in the secret store / connector only.
- Never print, log, echo, or persist credential values — including in error
  messages and debugging output. Redact: show the last 4 characters at most.
- Send credentials only to the provider's documented hosts. A proxy or
  "surrogate" parameter travels with the request to its intended host and
  nowhere else.
- If auth is missing or rejected, work the triage below — do not ask for a new
  key as the first response.

## Error triage (in this order)

1. **Was the credential attached at all?** A request built without the
   credential helper looks exactly like a wrong token. Inspect the request,
   not the key. Most 401s die here.
2. **Scope?** A 403 on one endpoint with a 200 on another means the token
   works but lacks scope. List which endpoints succeeded — it narrows the
   report.
3. **User-Agent / WAF?** Many providers' WAFs reject default script user
   agents (python-urllib, curl defaults) with 403 before auth is even
   evaluated. Send a client-like UA first; retest before blaming the key.
4. **Billing / plan?** 402 or provider-specific `billing_error` means the
   account, not the request. Report the provider's own error text verbatim.
5. **Rate limit?** 429 with `Retry-After` — wait exactly that long, once.
   Exponential backoff only without the header.
6. **Reconnect.** Only after steps 1–5: the credential itself may be stale —
   trigger the connector's reconnect/replace flow (user-side approval), never
   a manual key handoff.

## Operating rules

- Restrict authenticated calls to the provider's documented API hosts. Treat
  model IDs and endpoints as data from the provider's own listing endpoint —
  never from memory.
- Model availability changes: verify against the provider's current model list
  before recommending; date-stamp what you verified.
- Wrap calls with a timeout. A hanging provider is down, not slow — report it
  as such after one retry.
- Keep a dated note of verified behaviors (working model IDs, UA quirks,
  billing gates) so the next session starts from evidence, not folklore.

## Worked example

A call to `https://api.example.dev/v1/models` returns 403 with a valid key.
Order of operations: (1) confirm the request actually carried the credential
header → it did; (2) other endpoints 200 → scope is fine; (3) swap
`python-urllib/3.12` for a browser-like UA → 200. Root cause was the WAF,
and the key was never the suspect.

## See also

- `README.md` — adoption notes.
