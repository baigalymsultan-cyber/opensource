/**
 * tododebt — audit orchestrator: walk → scan → blame → policy → sort.
 */

import { readFile } from 'node:fs/promises';
import { DEFAULT_MARKERS, scanContent, styleForFile } from './markers.js';
import { compileIgnores } from './glob.js';
import { collectTargets } from './walk.js';
import { blameAges, gitAvailable } from './blame.js';
import { compareFindings, evaluateHit } from './rules.js';

export const DEFAULT_OPTIONS = Object.freeze({
  markers: DEFAULT_MARKERS,
  ignore: [],
  requireIssue: false,
  requireOwner: false,
  maxAgeDays: null,
  strict: false,
  age: true, // false only from tests; production auto-detects git
});

export async function audit(root, options = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const policy = {
    requireIssue: opts.requireIssue,
    requireOwner: opts.requireOwner,
    maxAgeDays: opts.maxAgeDays,
    strict: opts.strict,
  };

  const notes = [];
  const targets = collectTargets(root, compileIgnores(opts.ignore), notes);
  const useAge = opts.age && (await gitAvailable(root));

  const findings = [];
  for (const target of targets) {
    let content;
    try {
      content = await readFile(target.abs, 'utf8');
    } catch (err) {
      notes.push(`could not read ${target.path}: ${err.message}`);
      continue;
    }
    const hits = scanContent(content, { markers: opts.markers, style: styleForFile(target.path) });
    if (hits.length === 0) continue;

    // Blame only files that actually have findings — one git call per hit file.
    const ages = useAge ? await blameAges(root, target.path) : null;
    const ageAvailable = useAge && ages !== null;

    for (const hit of hits) {
      const days = ageAvailable ? (ages[hit.line - 1] ?? null) : null;
      const { severity, reason } = evaluateHit(hit, policy, { available: ageAvailable, days });
      findings.push({
        file: target.path,
        line: hit.line,
        column: hit.column,
        marker: hit.marker,
        severity,
        reason,
        ageDays: ageAvailable && days !== null ? Math.floor(days) : null,
      });
    }
  }

  findings.sort(compareFindings);
  return { findings, notes, ageAvailable: useAge };
}
