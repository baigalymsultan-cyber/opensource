#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { scan } = require('../lib/scan');
const { PLACEHOLDER, dotenvOutput, jsonOutput, diffAgainstExisting } = require('../lib/render');

const USAGE = `envetch — generate .env.example from your codebase without leaking secrets

Usage:
  envetch [dir] [options]

Options:
  --check          Exit 1 if .env.example is missing variables found in the scan (CI mode)
  --format <fmt>   Output format: dotenv (default) or json
  --out <file>     Write result to file instead of stdout
  --help, -h       Show this help
  --version, -v    Show version

Security:
  .env files are read ONLY to learn which keys exist. Values are discarded
  immediately and are never printed, written, or included in reports.
  Generated output contains comments and placeholders only.

Examples:
  envetch                       # print .env.example content to stdout
  envetch . --out .env.example  # write .env.example in the current directory
  envetch --check               # CI: fail if .env.example is outdated
  envetch --format json         # machine-readable variable list
`;

function parseArgs(argv) {
  const opts = { dir: '.', check: false, format: 'dotenv', out: null, help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--check':
        opts.check = true;
        break;
      case '--format':
        i += 1;
        if (i >= argv.length) {
          process.stderr.write('envetch: --format requires a value (dotenv|json)\n');
          process.exit(2);
        }
        if (argv[i] !== 'dotenv' && argv[i] !== 'json') {
          process.stderr.write(`envetch: unknown format "${argv[i]}" (expected dotenv or json)\n`);
          process.exit(2);
        }
        opts.format = argv[i];
        break;
      case '--out':
        i += 1;
        if (i >= argv.length) {
          process.stderr.write('envetch: --out requires a file path\n');
          process.exit(2);
        }
        opts.out = argv[i];
        break;
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--version':
      case '-v':
        opts.version = true;
        break;
      default:
        if (a.startsWith('-')) {
          process.stderr.write(`envetch: unknown option "${a}"\n`);
          process.exit(2);
        }
        opts.dir = a;
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(USAGE);
    process.exit(0);
  }
  if (opts.version) {
    const { version } = require('../package.json');
    process.stdout.write(`envetch v${version}\n`);
    process.exit(0);
  }

  const root = path.resolve(opts.dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    process.stderr.write(`envetch: directory not found: ${opts.dir}\n`);
    process.exit(2);
  }

  const result = scan(root);
  const { variables } = result;

  if (opts.format === 'json') {
    process.stdout.write(jsonOutput(variables));
    process.exit(0);
  }

  if (opts.check) {
    const examplePath = path.join(root, '.env.example');
    let existingContent = '';
    if (fs.existsSync(examplePath)) {
      existingContent = fs.readFileSync(examplePath, 'utf8');
    }
    const diff = diffAgainstExisting(variables, existingContent);
    if (diff === null) {
      process.stdout.write('envetch: .env.example is up to date\n');
      process.exit(0);
    }
    process.stderr.write('envetch: .env.example is outdated\n');
    if (diff.missing.length > 0) {
      process.stderr.write(`  missing variables: ${diff.missing.join(', ')}\n`);
    }
    if (diff.extra.length > 0) {
      process.stderr.write(`  stale variables (no longer found): ${diff.extra.join(', ')}\n`);
    }
    process.stderr.write(`  run: envetch ${opts.dir === '.' ? '.' : `"${opts.dir}"`} --out .env.example\n`);
    process.exit(1);
  }

  const output = dotenvOutput(variables);
  if (opts.out) {
    fs.writeFileSync(path.resolve(opts.out), output, 'utf8');
    process.stdout.write(`envetch: wrote ${path.resolve(opts.out)} (${variables.length} variables, ${result.fileCount} files scanned)\n`);
  } else {
    process.stdout.write(output);
  }
  process.exit(0);
}

main();
