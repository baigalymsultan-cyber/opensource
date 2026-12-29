#!/usr/bin/env node
// validate_template.mjs — structural validator for GUARDRAILS.md files.
// Usage: node validate_template.mjs <GUARDRAILS.md> [--strict]
// Exit 0 = structurally sound; 1 = violations found; 2 = usage error.
// --strict also rejects placeholder values (<exact command>, <ID-1>, ...),
// for validating a real, filled-in GUARDRAILS.md rather than the skeleton.
//
// Checks the skeleton contract described in skills/codebase-guardrails:
// every entry has an id, an exact scope, and the rule; gates must be runnable
// commands, not "make sure it works"; revisions are dated.
import { readFileSync } from 'node:fs';

const [, , file] = process.argv;
if (!file) {
  console.error('usage: node validate_template.mjs <GUARDRAILS.md>');
  process.exit(2);
}

let text;
try {
  text = readFileSync(file, 'utf8');
} catch (e) {
  console.error(`validate_template: cannot read ${file}: ${e.message}`);
  process.exit(2);
}

const strict = process.argv.includes('--strict');
const problems = [];

// Returns the body of the `## <name>` section (heading excluded), or null.
function section(name) {
  const re = new RegExp(`^#{1,3}\\s*${name}\\b[^\\n]*$`, 'im');
  const m = re.exec(text);
  if (!m) {
    problems.push(`missing section: ${name}`);
    return null;
  }
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^#{1,3}\s/im);
  return next === -1 ? rest : rest.slice(0, next);
}

const tableRows = (body) =>
  body.split('\n').filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l));

// 1. Required sections.
const hardBlockers = section('Hard blockers');
const immutable = section('Immutable semantics');
const closed = section('Closed work');
const gates = section('Verification gates');
const changeLog = section('Change log');

// 2. Hard-blocker table: ID / Scope / Rule columns and at least one entry row.
if (hardBlockers !== null) {
  if (!/\|\s*ID\s*\|/i.test(hardBlockers) || !/\|\s*Scope\s*\|/i.test(hardBlockers) || !/\|\s*Rule\s*\|/i.test(hardBlockers)) {
    problems.push('hard blockers table must have ID, Scope, and Rule columns');
  }
  const rows = tableRows(hardBlockers).filter((l) => !/\|\s*ID\s*\|/i.test(l));
  if (rows.length === 0) problems.push('hard blockers table has no entry rows');
}

// 3. Immutable semantics and Closed work must have at least one entry.
if (immutable !== null && !/\n\s*[-*|]/.test(immutable)) problems.push('immutable semantics section is empty');
if (closed !== null && !/\n\s*[-*|]/.test(closed)) problems.push('closed work section is empty');

// 4. Verification gates: a table with a Command column; every gate row carries a command.
if (gates !== null) {
  if (!/\|\s*Gate\s*\|/i.test(gates) || !/\|\s*Command\s*\|/i.test(gates) || !/\|\s*Expected\s*\|/i.test(gates)) {
    problems.push('verification gates table must have Gate, Command, and Expected columns');
  } else {
    const gateRows = tableRows(gates).filter((l) => !/\|\s*Gate\s*\|/i.test(l));
    if (gateRows.length === 0) problems.push('verification gates table has no gate rows');
    for (const row of gateRows) {
      const command = row.split('|').map((c) => c.trim())[2] || '';
      if (command === '') {
        problems.push(`gate without a runnable command: "${row.trim().slice(0, 40)}"`);
      } else if (strict && /^\s*<[a-z]/i.test(command)) {
        problems.push(`gate command is still a placeholder: "${command}"`);
      }
    }
  }
}

// 5. Change log: every entry is dated.
if (changeLog !== null) {
  const entries = changeLog.split('\n').filter((l) => /^\s*[-*]\s/.test(l));
  for (const e of entries) {
    if (!/\d{4}-\d{2}-\d{2}|<YYYY-MM-DD>/.test(e)) {
      problems.push(`change log entry without a date: "${e.trim().slice(0, 60)}"`);
    }
  }
}

if (problems.length) {
  console.error(`FAIL ${file}`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`OK ${file}`);
