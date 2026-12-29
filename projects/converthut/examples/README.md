# Converthut examples

Each `*.input.*` file is fed through `AppCore.convert` in the test suite and must produce exactly the matching `*.expected.*` file — the examples cannot drift from the code.

| Input | Format | Convert to | Expected output |
|---|---|---|---|
| `people.input.json` | JSON | CSV | `people.expected.csv` |
| `notes.input.yaml` | YAML (subset) | JSON | `notes.expected.json` |
| `records.input.ndjson` | NDJSON | Markdown table | `records.expected.md` |

The `records` example shows the flattening rules: nested objects become dotted columns (`user.address.city`), primitive arrays join with `|`, and arrays of objects expand into indexed keys (`items.0.id`).
