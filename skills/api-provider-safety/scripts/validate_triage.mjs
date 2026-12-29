#!/usr/bin/env node
// validate_triage.mjs — validates the api-provider-safety skill artifacts.
// Usage: node validate_triage.mjs <SKILL.md>
// Exit 0 = skill contract intact; 1 = violations found; 2 = usage error.
//
// The skill's value is the ORDER of the error triage (attach → scope →
// UA/WAF → billing → rate limit → reconnect) and the credential hygiene
// hard rules. This validator pins both so a doc edit cannot silently
// reorder or drop them.
import { readFileSync } from 'node:fs';

const [, , file] = process.argv;
if (!file) {
  console.error('usage: node validate_triage.mjs <SKILL.md>');
  process.exit(2);
}

let text;
try {
  text = readFileSync(file, 'utf8');
} catch (e) {
  console.error(`validate_triage: cannot read ${file}: ${e.message}`);
  process.exit(2);
}

const problems = [];

// The six triage steps, in this exact order. Each step is matched by its
// load-bearing anchor; first-match positions must be strictly increasing.
const STEPS = [
  { n: 1, label: 'credential attached', re: /credential attached/i },
  { n: 2, label: 'scope', re: /\bscope\b/i },
  { n: 3, label: 'user-agent / WAF', re: /user-agent|user agent|WAF/i },
  { n: 4, label: 'billing', re: /\bbilling|402\b/i },
  { n: 5, label: 'rate limit', re: /rate limit|429\b/i },
  { n: 6, label: 'reconnect', re: /\breconnect\b/i },
];

function validateSteps(scope) {
  let prev = -1;
  for (const step of STEPS) {
    const idx = scope.search(step.re);
    if (idx === -1) {
      problems.push(`triage step ${step.n} (${step.label}) missing`);
    } else if (idx <= prev) {
      problems.push(`triage step ${step.n} (${step.label}) appears out of order`);
    } else {
      prev = idx;
    }
  }
}

// 1. The six triage steps, in this exact order, inside the "Error triage"
//    section. Whole-file matching would false-positive on the front matter
//    and cross-references ("debugging 401/403/402/429").
function triageSection() {
  const m = /^#{1,3}\s*Error triage[^\n]*$/im.exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^#{1,3}\s/im);
  return { heading: m[0], body: next === -1 ? rest : rest.slice(0, next) };
}

const triage = triageSection();
if (triage === null) {
  problems.push('missing "Error triage" section');
} else {
  if (!/in this order/i.test(triage.heading)) problems.push('triage section does not state it is an order');
  validateSteps(triage.body);
}

// 2. Credential hygiene hard rules (whole file — they apply everywhere).
const HYGIENE = [
  { label: 'never accept a raw key in chat/flag/file', re: /never ask the user to paste/i },
  { label: 'redaction rule (last 4 max)', re: /last 4 characters/i },
  { label: 'credentials only to documented hosts', re: /documented hosts/i },
  { label: 'no manual key handoff on reconnect', re: /manual key handoff/i },
];
for (const rule of HYGIENE) {
  if (!rule.re.test(text)) problems.push(`hygiene rule missing: ${rule.label}`);
}

// 3. Worked example present — the skill teaches by order-of-operations example.
if (!/worked example/i.test(text)) problems.push('no "Worked example" section');

if (problems.length) {
  console.error(`FAIL ${file}`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`OK ${file}`);
