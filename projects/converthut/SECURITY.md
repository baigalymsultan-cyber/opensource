# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.1.x   | Yes       |

## Reporting a vulnerability

Open a private security advisory via GitHub ("Security" → "Report a vulnerability"), or contact the maintainer directly. Please do not open a public issue for security problems.

## Design notes

Converthut runs entirely in your browser. It makes no network requests, stores nothing outside the current tab (the only exception is the theme preference in `localStorage`), and has no server component. Files are read with the standard File API after explicit user action.

If you find a way in which data could leave the browser tab, that is a security bug — please report it.
