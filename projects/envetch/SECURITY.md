# Security Policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | ✅ |

## Reporting a vulnerability

If you discover a security issue — especially anything involving secret leakage — please **do not open a public issue**.

Instead, email **baigalymsultan@gmail.com** with:

- a description of the issue;
- steps to reproduce (a minimal fixture is ideal);
- your assessment of severity.

You will receive a response within 72 hours. Please allow up to 90 days for a fix before public disclosure.

## Security model

envetch's core guarantee: **real values from `.env` files never appear in generated output, reports, or logs.**

- `.env` files are read only to determine which keys exist; values are discarded during parsing.
- The output layer (`lib/render.js`) receives variable names and metadata only — there is no code path that can emit a value.
- Generated files contain comments and `<your-value-here>` placeholders exclusively.
- `--check` compares key names only.
- The tool performs no network access and collects no telemetry.

A vulnerability is anything that breaks this guarantee (a leak path), as well as path traversal or arbitrary code execution while scanning a hostile repository.
