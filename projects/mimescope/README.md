# mimescope

Detect the real file type from magic bytes — and flag files whose extension lies.

Browsers, mail gateways and users all trust extensions, and extensions lie constantly: an `.exe` renamed to `.png` sails through filters, a `.docx` that is really a zip breaks parsers. mimescope reads the leading bytes of a file, matches them against a built-in signature table, and reports when the real type disagrees with the extension — exit code 1 for CI.

## Why

- **Security**: a mismatch between declared and real type is the classic malware-rename trick. mimescope catches it in CI or on demand.
- **Debugging**: "this .xlsx won't open" — often it is an HTML error page or a zip, not a workbook. Magic bytes don't lie.
- **No dependencies**: the signature table ships in the box; nothing to install, nothing leaves the machine.

## Install

No dependencies. Requires Node.js >= 18.

```bash
npm install -g mimescope
# or run directly from a checkout:
node bin/mimescope.js <file> [...]
```

## Usage

```bash
mimescope photo.png                  # check one file
mimescope *.pdf *.png                # check several files
mimescope --all .                    # check every file in a directory (recursive)
mimescope --all . --json             # machine-readable output (CI)
```

### Example

A directory containing an executable renamed to `.png`:

```text
$ mimescope --all .
mimescope — 3 file(s) checked in /tmp/mstest

ok       db.sqlite — SQLite database (application/vnd.sqlite3)
MISMATCH photo.png — real type Windows executable (MZ) (application/x-msdownload), extension says .png
ok       sub/real.png — PNG image (image/png)

1 mismatch(es) — real type disagrees with extension
```

`--json`:

```json
{
  "target": "/tmp/mstest",
  "files": [
    {
      "file": "photo.png",
      "detected": {
        "id": "exe",
        "label": "Windows executable (MZ)",
        "ext": "exe",
        "mime": "application/x-msdownload"
      },
      "expected": "png",
      "mismatch": true
    }
  ],
  "summary": { "checked": 3, "mismatch": 1 }
}
```

### Detected formats

| Format | Extension | MIME type |
|---|---|---|
| PNG image | `png` | `image/png` |
| JPEG image | `jpg` | `image/jpeg` |
| GIF image | `gif` | `image/gif` |
| PDF document | `pdf` | `application/pdf` |
| ZIP archive | `zip` | `application/zip` |
| Word document (OOXML) | `docx` | `application/vnd.…wordprocessingml.document` |
| Excel workbook (OOXML) | `xlsx` | `application/vnd.…spreadsheetml.sheet` |
| PowerPoint (OOXML) | `pptx` | `application/vnd.…presentationml.presentation` |
| GZIP archive | `gz` | `application/gzip` |
| ELF binary | `elf` | `application/x-elf` |
| WebAssembly binary | `wasm` | `application/wasm` |
| MP4 video | `mp4` | `video/mp4` |
| WAV / AVI / WebP (RIFF) | `wav` / `avi` / `webp` | per format |
| SQLite database | `sqlite` | `application/vnd.sqlite3` |
| 7-Zip archive | `7z` | `application/x-7z-compressed` |
| BZIP2 archive | `bz2` | `application/x-bzip2` |
| Java class file | `class` | `application/java-vm` |
| Windows executable | `exe` | `application/x-msdownload` |

OOXML formats are recognized inside their ZIP container by scanning stored file names for `word/`, `xl/` and `ppt/` markers — a plain zip stays a plain zip.

### Exit codes

| Code | Meaning |
|---|---|
| `0` | every identified file matches its extension (unknown types are fine) |
| `1` | at least one mismatch — CI should fail |
| `2` | usage error (no files given, missing file, unknown option) or files that could not be read (reported per file as `error`, never a stack trace) |

Files with no extension, or with an extension mimescope does not know, are reported as checked but never mismatch. Alias extensions (`jpeg`/`jpg`, `gzip`/`gz`, `tiff`/`tif`, `html`/`htm`, `mpeg`/`mpg`, `yaml`/`yml`) are treated as matching. During `--all`, a file that cannot be read (e.g. `EACCES`) is reported as an `error` record and the run exits `2` — distinct from a mismatch (`1`) and from a clean run (`0`); the remaining files are still checked.

## How it works

- Reads only the first 8 KiB of each file — no full scans, nothing uploaded.
- Matches bytes against the built-in signature table, most specific first: ftyp major brands at offset 8 (`qt  ` → mov, `isom`/`mp42`/`mp41`/`iso2` → mp4, anything else → generic ftyp), format tags at offset 8 inside RIFF containers, the level digit for BZIP2, Office markers inside ZIP.
- `--all` walks the directory recursively, skipping `.git`.

## Development

```bash
npm test        # node:test, no test framework to install
```

Tests build every fixture file by writing the documented headers by hand — including the mismatch cases (an `.exe` renamed to `.png`) — and exercise the CLI through spawned child processes in temporary directories.

## License

[MIT](../../LICENSE) — (c) 2026 Sultan Baigalym
