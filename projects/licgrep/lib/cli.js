// CLI orchestration for licgrep: argument parsing, wiring scanner and
// formatters together, and the exit-code policy. Kept side-effect free —
// bin/licgrep.js injects I/O, tests call run() directly.

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { scanWorkspace } from './scan.js';
import { buildFindings } from './findings.js';
import { formatHuman, formatJson, exitCode } from './report.js';

export const USAGE = `licgrep — detect project licenses and check package.json consistency.

Usage: licgrep [dir] [options]

Options:
  [dir]            directory to scan (default: current directory)
  --json           machine-readable JSON output
  --quiet          no output at all — exit code only, for CI
  --errors-only    report and fail on error findings only
  --help           show this help

Exit codes:
  0  clean, or info-level findings only
  1  findings (errors/warnings by default; errors only with --errors-only)
  2  runtime error (bad directory, unknown option)

licgrep never draws legal conclusions: it reports a probable SPDX id, or
"ambiguous: manual review required". It is not legal advice.`;

/**
 * @param {string[]} argv
 * @returns {{dir: string|null, json: boolean, quiet: boolean, errorsOnly: boolean, help: boolean, unknown?: string}}
 */
export function parseArgs(argv) {
  const args = { dir: null, json: false, quiet: false, errorsOnly: false, help: false };
  for (const arg of argv) {
    if (arg === '--json') args.json = true;
    else if (arg === '--quiet') args.quiet = true;
    else if (arg === '--errors-only') args.errorsOnly = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg.startsWith('--')) return { ...args, unknown: arg };
    else if (args.dir !== null) return { ...args, unknown: arg };
    else args.dir = arg;
  }
  return args;
}

/**
 * @param {string[]} argv
 * @param {{cwd?: string, stdout?: (s: string) => void, stderr?: (s: string) => void}} [io]
 * @returns {{code: number}}
 */
export function run(argv, io = {}) {
  const out = io.stdout ?? (() => {});
  const err = io.stderr ?? (() => {});
  const cwd = io.cwd ?? process.cwd();

  const args = parseArgs(argv);
  if (args.help) {
    out(`${USAGE}\n`);
    return { code: 0 };
  }
  if (args.unknown) {
    err(`licgrep: unknown option or extra argument: ${args.unknown}\n${USAGE}\n`);
    return { code: 2 };
  }

  const root = args.dir ? resolve(cwd, args.dir) : cwd;
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    err(`licgrep: not a directory: ${root}\n`);
    return { code: 2 };
  }

  let report;
  try {
    report = scanWorkspace(root);
  } catch (e) {
    err(`licgrep: scan failed: ${e?.message ?? e}\n`);
    return { code: 2 };
  }
  report.findings = buildFindings(report);

  if (!args.quiet) {
    out(args.json ? formatJson(report, { errorsOnly: args.errorsOnly }) : formatHuman(report, { errorsOnly: args.errorsOnly }));
  }
  return { code: exitCode(report.findings, { errorsOnly: args.errorsOnly }) };
}
