// Output formatting: human-readable table, JSON, and the exit-code policy.
// Only error and warning findings fail the run by default; --errors-only
// narrows both the output and the failure condition to error findings.

import { summarize } from './findings.js';

/**
 * @typedef {import('./scan.js').WorkspaceReport} WorkspaceReport
 * @typedef {import('./findings.js').Finding} Finding
 */

/**
 * Rows for the human table and the per-file entries of the JSON report.
 * @param {WorkspaceReport} report
 */
export function buildRows(report) {
  const rows = [];
  for (const project of report.projects) {
    for (const file of project.files) {
      rows.push({
        project: project.path,
        file: file.file,
        id: file.id,
        status: file.status,
        confidence: file.confidence,
        source: file.source,
      });
    }
    for (const header of project.spdxHeaders) {
      for (const id of header.ids) {
        rows.push({
          project: project.path,
          file: header.file,
          id,
          status: 'spdx-header',
          confidence: null,
          source: 'spdx-header',
        });
      }
    }
    if (project.packageJson) {
      rows.push({
        project: project.path,
        file: 'package.json',
        id: project.packageJson.license,
        status: project.packageJson.readable ? 'declared' : 'unreadable',
        confidence: null,
        source: 'package.json',
      });
    }
  }
  return rows;
}

const pad = (s, width) => String(s).padEnd(width, ' ');

/**
 * @param {WorkspaceReport} report
 * @param {{errorsOnly?: boolean}} [options]
 * @returns {string}
 */
export function formatHuman(report, { errorsOnly = false } = {}) {
  const findings = errorsOnly
    ? report.findings.filter((f) => f.severity === 'error')
    : report.findings;
  const lines = [];
  lines.push(`licgrep — license report for ${report.root} (${report.projects.length} project${report.projects.length === 1 ? '' : 's'})`);

  for (const project of report.projects) {
    lines.push('');
    lines.push(`project: ${project.path}`);
    for (const row of buildRows({ ...report, projects: [project] })) {
      if (row.source === 'spdx-header' || row.source === 'package.json') {
        lines.push(`  ${pad(row.file, 24)} ${pad(row.id ?? '—', 16)} ${pad('—', 8)} ${row.source}`);
      } else if (row.status === 'notice') {
        lines.push(`  ${pad(row.file, 24)} ${pad('(present)', 16)} ${pad('—', 8)} ${row.source}`);
      } else if (row.status === 'detected') {
        lines.push(`  ${pad(row.file, 24)} ${pad(row.id, 16)} ${pad(`${Math.round(row.confidence * 100)}%`, 8)} ${row.source}`);
      } else if (row.status === 'modified') {
        lines.push(`  ${pad(row.file, 24)} ${pad(`modified of ${row.id ?? '?'}`, 16)} ${pad(`${Math.round((row.confidence ?? 0) * 100)}%`, 8)} ${row.source}`);
      } else {
        lines.push(`  ${pad(row.file, 24)} ${pad('ambiguous: manual review required', 16)} ${pad(`${Math.round((row.confidence ?? 0) * 100)}%`, 8)} ${row.source}`);
      }
    }
  }

  for (const { file, reason } of report.skippedFiles ?? []) {
    lines.push(`skipped: ${file} (${reason})`);
  }

  if (findings.length) {
    lines.push('');
    lines.push('findings:');
    for (const f of findings) {
      lines.push(`  [${f.severity}] ${f.project}: ${f.type} — ${f.message}`);
    }
  }

  const summary = summarize(findings);
  lines.push('');
  lines.push(`summary: ${summary.errors} error${summary.errors === 1 ? '' : 's'}, ${summary.warnings} warning${summary.warnings === 1 ? '' : 's'}, ${summary.infos} info`);
  return lines.join('\n') + '\n';
}

/**
 * @param {WorkspaceReport} report
 * @param {{errorsOnly?: boolean}} [options]
 * @returns {string}
 */
export function formatJson(report, { errorsOnly = false } = {}) {
  const findings = errorsOnly
    ? report.findings.filter((f) => f.severity === 'error')
    : report.findings;
  return `${JSON.stringify({
    root: report.root,
    projects: report.projects.map((p) => ({
      path: p.path,
      files: p.files,
      spdxHeaders: p.spdxHeaders,
      packageJson: p.packageJson,
      detected: p.detectedIds,
      hasNotice: p.hasNotice,
    })),
    skippedFiles: report.skippedFiles ?? [],
    findings,
    summary: summarize(findings),
  }, null, 2)}\n`;
}

/**
 * Exit code for a findings list. Default: any error or warning fails;
 * with errorsOnly only errors do. Infos never fail.
 * @param {Finding[]} findings
 * @param {{errorsOnly?: boolean}} [options]
 * @returns {0|1}
 */
export function exitCode(findings, { errorsOnly = false } = {}) {
  const failing = errorsOnly
    ? findings.some((f) => f.severity === 'error')
    : findings.some((f) => f.severity === 'error' || f.severity === 'warning');
  return failing ? 1 : 0;
}
