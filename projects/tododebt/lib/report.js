/**
 * tododebt — output renderers. Pure: audit result in, string out.
 */

import { compareFindings } from './rules.js';

export function renderHuman({ findings, notes, ageAvailable }) {
  const lines = ['tododebt — TODO debt audit', ''];
  if (!ageAvailable) {
    lines.push('note: no git repository here — age rules skipped');
  }
  for (const note of notes) lines.push(`note: ${note}`);
  if (findings.length === 0) {
    lines.push('no findings — debt policy satisfied');
  }
  for (const f of findings) {
    const age = f.ageDays === null ? '' : ` (${f.ageDays}d old)`;
    lines.push(`${f.file}:${f.line}:${f.column}  ${f.severity}  ${f.marker} — ${f.reason}${age}`);
  }
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.length - errors;
  lines.push('');
  lines.push(`${findings.length} finding${findings.length === 1 ? '' : 's'}: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}`);
  return lines.join('\n');
}

/** Machine-readable: findings sorted by file/line/column, notes included. */
export function renderJson(auditResult) {
  const { findings, notes, ageAvailable } = auditResult;
  const sorted = [...findings].sort(compareFindings);
  return JSON.stringify(
    {
      ageAvailable,
      notes,
      findings: sorted.map((f) => ({
        file: f.file,
        line: f.line,
        column: f.column,
        marker: f.marker,
        severity: f.severity,
        reason: f.reason,
        ...(f.ageDays === null ? {} : { ageDays: f.ageDays }),
      })),
    },
    null,
    2,
  );
}

/** GitHub Actions workflow commands (annotations). */
export function renderGithub({ findings }) {
  return findings
    .map((f) =>
      `::${f.severity} file=${f.file},line=${f.line},col=${f.column}::` +
      `${f.file}:${f.line}: ${f.marker} — ${f.reason}`,
    )
    .join('\n');
}
