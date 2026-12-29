#!/usr/bin/env node
/**
 * mimescope — detect the real file type from magic bytes.
 *
 * Reads the leading bytes of each file, matches them against a built-in
 * signature table, and compares the result with the file's extension.
 * Exit code 1 when any real type disagrees with its extension — CI mode.
 * Everything happens locally: no dependencies, no network.
 */

import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { detect, SNIFF_LIMIT } from '../lib/detect.js';
import { compareExt } from '../lib/compare.js';
import { walkFiles } from '../lib/walk.js';

const USAGE = `mimescope — detect real file types from magic bytes

Usage:
  mimescope <file> [file...]   check specific files
  mimescope --all [dir]        check every file in a directory (recursive)
  mimescope --all dir --json   machine-readable output

Exit codes: 0 all extensions match, 1 at least one mismatch, 2 usage error or
files that could not be read (reported per file, never a stack trace).`;

function parseArgs(argv) {
  const args = { files: [], all: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') args.json = true;
    else if (arg === '-h' || arg === '--help') args.help = true;
    else if (arg === '--all') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        args.all = next;
        i += 1;
      } else {
        args.all = '.';
      }
    } else if (arg.startsWith('-')) throw new Error(`unknown option: ${arg}`);
    else args.files.push(arg);
  }
  if (args.all === null && args.files.length === 0) {
    throw new Error('no files given (pass files or --all [dir])');
  }
  return args;
}

async function sniff(filePath) {
  let buf;
  const handle = await open(filePath, 'r');
  try {
    buf = Buffer.alloc(SNIFF_LIMIT);
    const { bytesRead } = await handle.read(buf, 0, SNIFF_LIMIT, 0);
    buf = buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  return detect(buf);
}

/**
 * One check record: detected real type vs. declared extension.
 * A file we cannot identify (detected === null) never mismatches.
 * `error` marks a file that could not be read (permissions, races).
 */
function checkOne(relPath, detected) {
  const { actual, mismatch } = compareExt(detected ? detected.ext : null, relPath);
  return { file: relPath, detected, expected: actual, mismatch };
}

function errorRecord(relPath, err) {
  return {
    file: relPath,
    detected: null,
    expected: null,
    mismatch: false,
    error: err && err.code ? `${err.code}: could not read file` : 'could not read file',
  };
}

function renderHuman(records, target) {
  const lines = [`mimescope — ${records.length} file(s) checked in ${target}`, ''];
  for (const r of records) {
    if (r.error) {
      lines.push(`error    ${r.file} — ${r.error}`);
    } else if (r.mismatch) {
      lines.push(`MISMATCH ${r.file} — real type ${r.detected.label} (${r.detected.mime}), extension says .${r.expected}`);
    } else if (r.detected) {
      lines.push(`ok       ${r.file} — ${r.detected.label} (${r.detected.mime})`);
    } else {
      lines.push(`unknown  ${r.file} — no signature match`);
    }
  }
  const mismatches = records.filter((r) => r.mismatch).length;
  const errors = records.filter((r) => r.error).length;
  if (mismatches > 0 || errors > 0) {
    lines.push('');
    if (mismatches > 0) {
      lines.push(`${mismatches} mismatch(es) — real type disagrees with extension`);
    }
    if (errors > 0) {
      lines.push(`${errors} file(s) could not be read — run with sufficient permissions`);
    }
  }
  return lines.join('\n');
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`mimescope: ${err.message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(USAGE);
    return;
  }

  const target = args.all !== null ? resolve(args.all) : '.';
  const relFiles = args.all !== null ? walkFiles(target) : args.files;
  const records = [];
  for (const rel of relFiles) {
    const filePath = args.all !== null ? `${target}/${rel}` : rel;
    try {
      records.push(checkOne(rel, await sniff(filePath)));
    } catch (err) {
      if (err && err.code === 'ENOENT' && args.all === null) {
        console.error(`mimescope: no such file: ${filePath}`);
        process.exitCode = 2;
        return;
      }
      // Any other read failure (EACCES, races) becomes a per-file error
      // record: the audit continues, and partial failure exits 2 — distinct
      // from mismatches (1) and from a fully clean run (0).
      records.push(errorRecord(rel, err));
    }
  }

  const hadErrors = records.some((r) => r.error);
  if (args.json) {
    console.log(
      JSON.stringify(
        {
          target,
          files: records,
          summary: {
            checked: records.length,
            mismatch: records.filter((r) => r.mismatch).length,
            errors: records.filter((r) => r.error).length,
          },
        },
        null,
        2,
      ),
    );
  } else {
    console.log(renderHuman(records, target));
  }
  process.exitCode = hadErrors ? 2 : records.some((r) => r.mismatch) ? 1 : 0;
}

main().catch((err) => {
  console.error(`mimescope: ${err && err.stack ? err.stack : err}`);
  process.exitCode = 1;
});
