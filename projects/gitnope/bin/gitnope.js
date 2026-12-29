#!/usr/bin/env node
/**
 * gitnope — audit your .gitignore.
 *
 * Finds:
 *   blocker  tracked files matched by ignore rules (they silently stay in the repo)
 *   warning  dead patterns that match nothing in the working tree
 *   info     redundant rules shadowed by an earlier, broader rule
 *
 * Exit code 1 only when blockers are found — CI-friendly. No --fix on
 * purpose: ignoring decisions belong to humans, not to a linter.
 */

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { auditRules } from '../lib/audit.js';
import { walkTree } from '../lib/walk.js';

const USAGE = `gitnope — audit a .gitignore file

Usage:
  gitnope [dir] [--json]

  dir      directory to audit (default: current directory)
  --json   machine-readable output

Exit codes: 0 clean (warnings allowed), 1 blocker findings, 2 usage error.`;

function parseArgs(argv) {
  const args = { target: '.', json: false };
  for (const arg of argv) {
    if (arg === '--json') args.json = true;
    else if (arg === '-h' || arg === '--help') args.help = true;
    else if (arg.startsWith('-')) throw new Error(`unknown option: ${arg}`);
    else args.target = arg;
  }
  return args;
}

function runGit(args, dir) {
  return new Promise((resolvePromise) => {
    execFile('git', args, { cwd: dir, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      resolvePromise(err ? null : stdout.split('\n').filter(Boolean));
    });
  });
}

async function listTrackedFiles(dir) {
  const fast = await runGit(['ls-files', '-ci', '--exclude-standard'], dir);
  if (fast) return { files: fast, mode: 'git ls-files -ci --exclude-standard' };
  const all = await runGit(['ls-files'], dir);
  if (all) return { files: all, mode: 'own gitignore matcher' };
  return { files: null, mode: null };
}

/** Working-tree entries minus `.git` and the `.gitignore` files themselves. */
function auditTargets(dir) {
  return walkTree(dir).filter((e) => e.path !== '.gitignore' && !e.path.endsWith('/.gitignore'));
}

function renderHuman(result, trackedMode) {
  const lines = [`gitnope — .gitignore audit`, ''];
  if (trackedMode === null) {
    lines.push('note: git not available here — tracked-but-ignored check skipped');
  }
  const bySeverity = { blocker: [], warning: [], info: [] };
  for (const f of result.findings) bySeverity[f.severity].push(f);
  if (result.findings.length === 0) lines.push('no findings — .gitignore looks clean');
  for (const f of bySeverity.blocker) {
    lines.push(`blocker  tracked file matches ignore rule: ${f.file} (rule "${f.rule}", line ${f.line})`);
  }
  for (const f of bySeverity.warning) {
    lines.push(`warning  dead pattern (matches nothing in the working tree): "${f.rule}" (line ${f.line})`);
  }
  for (const f of bySeverity.info) {
    lines.push(
      `info     redundant rule: "${f.rule}" (line ${f.line}) is shadowed by "${f.shadowedBy}" (line ${f.shadowedLine})`,
    );
  }
  const s = result.summary;
  if (result.findings.length > 0) {
    lines.push('');
    lines.push(`${result.findings.length} finding(s): ${s.blocker} blocker, ${s.warning} warning, ${s.info} info`);
  }
  return lines.join('\n');
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`gitnope: ${err.message}\n\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (args.help) {
    console.log(USAGE);
    return;
  }

  const dir = resolve(args.target);
  let content;
  try {
    content = await readFile(join(dir, '.gitignore'), 'utf8');
  } catch {
    console.error(`gitnope: no .gitignore found in ${dir}`);
    process.exitCode = 2;
    return;
  }

  const { files, mode } = await listTrackedFiles(dir);
  const result = auditRules(content, files, auditTargets(dir));

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          target: dir,
          trackedMode: mode,
          findings: result.findings,
          summary: result.summary,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(renderHuman(result, mode));
  }
  process.exitCode = result.summary.blocker > 0 ? 1 : 0;
}

main().catch((err) => {
  // Unhandled error: distinct from blocker findings (exit 1) and usage
  // errors (exit 2 for arg parsing) — an unexpected crash also exits 2.
  console.error(`gitnope: ${err && err.stack ? err.stack : err}`);
  process.exitCode = 2;
});
