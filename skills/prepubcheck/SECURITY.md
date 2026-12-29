# Security Policy

## Supported versions
Only the latest release of the `main` branch is supported.

## Reporting a vulnerability
Please open a private security advisory or contact the repository owner directly. Do not open a public issue for exploitable vulnerabilities.

## Scope
prepubcheck is a static audit tool. It reads files locally and sends nothing over the network. Findings are advisory; the tool may produce false positives (e.g. placeholder secrets that match patterns). Always verify findings manually. Never use real credentials in test fixtures — the bundled fixtures use deliberately fake values.
