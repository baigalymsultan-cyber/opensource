# Contributing

Thanks for your interest in Converthut!

## Development

```sh
npm test          # run the node:test suite
npm run build     # rebuild dist/index.html from template.html + app-core.js
npm run verify    # build and fail if dist/index.html is out of date
```

- Edit logic in `app-core.js` (pure functions, no DOM) and UI in `template.html`.
- `dist/index.html` is a build artifact: never edit it by hand — run `node build.mjs` and commit the rebuilt file.
- Add tests for any parser/serializer change in `test/`.
- Keep the app fully offline: no CDN links, no external fonts, no analytics, no network requests of any kind.

## Pull requests

1. Fork/branch from `main`.
2. Ensure `npm test` and `npm run verify` pass on Node 18, 20 and 22.
3. Update `CHANGELOG.md` under an *Unreleased* heading.
4. Update both `README.md` and `README.ru.md` if user-facing behavior changes.
