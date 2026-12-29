#!/usr/bin/env node
// check_report.mjs — validator for deep-research reports.
// Usage: node check_report.mjs <report.md>
// Exit 0 = report structurally sound; 1 = violations found; 2 = usage error.
import { readFileSync } from 'node:fs';

const [, , file] = process.argv;
if (!file) {
  console.error('usage: node check_report.mjs <report.md>');
  process.exit(2);
}

const text = readFileSync(file, 'utf8');
const problems = [];

// 1. Verdict must exist and be non-empty.
const verdict = text.match(/\*\*Verdict:\*\*\s*(.+)/);
if (!verdict || verdict[1].replace(/<[^>]+>/g, '').trim() === '') {
  problems.push('no Verdict line (expected `**Verdict:** <text>`)');
}

// 2. A Sources section with at least one URL.
const sourcesIdx = text.lastIndexOf('## Sources');
if (sourcesIdx === -1) {
  problems.push('missing `## Sources` section');
} else {
  const sources = text.slice(sourcesIdx);
  const urls = [...sources.matchAll(/https?:\/\/[^\s)\]]+/g)].map((m) => {
    try { return new URL(m[0]).host; } catch { return null; }
  }).filter(Boolean);
  if (urls.length === 0) problems.push('Sources section lists no URLs');
  // 3. Inline links in the body must point at hosts listed in Sources.
  const body = text.slice(0, sourcesIdx);
  const inline = [...body.matchAll(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)]
    .map((m) => { try { return new URL(m[2]).host; } catch { return null; } })
    .filter(Boolean);
  for (const host of new Set(inline)) {
    if (!urls.includes(host)) {
      problems.push(`inline citation to ${host} is not listed in Sources`);
    }
  }
}

// 4. "as of"-style quantitative claims in the body should sit near a link or
//    a labeled-source marker.
const claimRe = /(\d[\d.,]*\s?(%|GB|MB|TB|USD|\$|₸|€|per month|мес))/gi;
for (const line of text.split('\n')) {
  if (line.startsWith('|') || line.startsWith('#')) continue; // evidence table rows are cited structurally
  if (claimRe.test(line) && !/https?:\/\/|\[source|источник/i.test(line)) {
    problems.push(`quantitative claim without citation: "${line.trim().slice(0, 80)}"`);
  }
  claimRe.lastIndex = 0;
}

if (problems.length) {
  console.error(`FAIL ${file}`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`OK ${file}`);
