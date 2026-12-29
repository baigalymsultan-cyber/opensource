#!/usr/bin/env node
/**
 * tododebt — audit TODO/FIXME debt: a policy, not grep.
 *
 * Markers in comments are findings; policy flags (--require-issue,
 * --require-owner, --max-age) turn unmanaged debt into errors. Exit 1 only
 * on error-level findings — CI-friendly.
 */

import { resolve } from 'node:path';
import { statSync } from 'node:fs';
import { audit } from '../lib/audit.js';
import { renderHuman, renderJson, renderGithub } from '../lib/report.js';

const USAGE = `tododebt — audit TODO/FIXME debt

Usage:
  tododebt [dir] [options]

Options:
  --marker <NAME>     add a custom marker (repeatable; defaults: TODO FIXME HACK XXX)
  --require-issue     flag markers without an issue reference:
                      TODO(#123), TODO(org/repo#123) or TODO: https://…
  --require-owner     flag markers without an owner: TODO(@name)
  --max-age <days>    flag markers older than <days> (needs git blame;
                      outside a git repo the rule is skipped with a note)
  --strict            raise warnings (TODO, HACK, XXX) to errors
  --ignore <glob>     ignore files matching the glob (repeatable; negative
                      '!' patterns are not supported)
  --json              machine-readable output
  --github            GitHub Actions annotations (::error::/::warning::)
  -h, --help          show this help

Exit codes: 0 clean or warnings only, 1 error-level findings, 2 usage error.`;

function parseArgs(argv) {
  const args = {
    target: '.',
    markers: [],
    ignore: [],
    requireIssue: false,
    requireOwner: false,
    maxAgeDays: null,
    strict: false,
    json: false,
    github: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`option ${arg} requires a value`);
      return argv[i];
    };
    switch (arg) {
      case '--marker': {
        const marker = next();
        if (marker.trim().length === 0) {
          throw new Error('--marker expects a non-empty marker name');
        }
        args.markers.push(marker.trim());
        break;
      }
      case '--ignore': {
        const glob = next();
        if (glob.startsWith('!')) {
          throw new Error(`negative --ignore patterns ('!…') are not supported: ${glob}`);
        }
        args.ignore.push(glob);
        break;
      }
      case '--require-issue':
        args.requireIssue = true;
        break;
      case '--require-owner':
        args.requireOwner = true;
        break;
      case '--max-age': {
        const value = Number(next());
        if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
          throw new Error('--max-age expects a non-negative integer (days)');
        }
        args.maxAgeDays = value;
        break;
      }
      case '--strict':
        args.strict = true;
        break;
      case '--json':
        args.json = true;
        break;
      case '--github':
        args.github = true;
        break;
      case '-h':
      case '--help':
        args.help = true;
        break;
      default:
        if (arg.startsWith('-')) throw new Error(`unknown option: ${arg}`);
        if (args.target !== '.') throw new Error(`unexpected second directory: ${arg}`);
        args.target = arg;
    }
  }
  return args;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`tododebt: ${err.message}\n\n${USAGE}`);
    process.exit(2);
  }
  if (args.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const root = resolve(args.target);
  try {
    if (!statSync(root).isDirectory()) throw new Error(`not a directory: ${args.target}`);
  } catch (err) {
    console.error(`tododebt: ${err.message}`);
    process.exit(2);
  }

  const result = await audit(root, {
    markers: args.markers.length > 0 ? args.markers : undefined,
    ignore: args.ignore,
    requireIssue: args.requireIssue,
    requireOwner: args.requireOwner,
    maxAgeDays: args.maxAgeDays,
    strict: args.strict,
  });

  if (args.json) {
    console.log(renderJson(result));
  } else if (args.github) {
    const out = renderGithub(result);
    if (out.length > 0) console.log(out);
  } else {
    console.log(renderHuman(result));
  }

  const hasErrors = result.findings.some((f) => f.severity === 'error');
  process.exit(hasErrors ? 1 : 0);
}

main().catch((err) => {
  console.error(`tododebt: ${err?.stack ?? err}`);
  process.exit(2);
});
