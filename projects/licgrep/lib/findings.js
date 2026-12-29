// Findings builder: turns a scanWorkspace() report into a flat list of
// findings. Severities:
//   error   — missing/inconsistent licensing, needs a fix
//   warning — suspicious but not fatal
//   info    — visibility only, never fails the run

import { sameSpdxId, spdxExpressionIds, canonicalSpdxId } from './normalize.js';

/**
 * @typedef {'error'|'warning'|'info'} Severity
 * @typedef {Object} Finding
 * @property {Severity} severity
 * @property {string} type
 * @property {string} project      project path or 'monorepo'
 * @property {string} message
 */

/**
 * Compare a declared value (SPDX header id or package.json.license) against
 * the detected license. Accepts simple ids and minimal "X OR Y" expressions:
 * an expression is consistent when ANY of its members matches the detection.
 * @param {string} declared
 * @param {string} detected
 * @returns {boolean}
 */
function declaredMatches(declared, detected) {
  const members = spdxExpressionIds(declared);
  if (members.length === 0) return sameSpdxId(declared, detected);
  return members.some((id) => sameSpdxId(canonicalSpdxId(id), detected));
}

/**
 * @param {WorkspaceReport} report
 * @returns {Finding[]}
 */
export function buildFindings(report) {
  /** @type {Finding[]} */
  const findings = [];

  for (const project of report.projects) {
    const licenseFiles = project.files.filter((f) => f.source === 'license-file');
    const headerIds = [...new Set(project.spdxHeaders.flatMap((h) => h.ids))];

    // Missing license file: nothing to fingerprint at all.
    if (licenseFiles.length === 0) {
      const hint = headerIds.length
        ? `; SPDX headers found in sources (${headerIds.join(', ')}) — a LICENSE file is still required`
        : '';
      findings.push({
        severity: 'error',
        type: 'missing-license',
        project: project.path,
        message: `no LICENSE/COPYING file found${hint}`,
      });
    }

    // Several license files disagreeing with each other.
    const fileIds = project.detectedIds;
    if (fileIds.length > 1) {
      findings.push({
        severity: 'warning',
        type: 'conflicting-license-files',
        project: project.path,
        message: `license files disagree: ${licenseFiles
          .filter((f) => f.id)
          .map((f) => `${f.file}=${f.id}`)
          .join(', ')}`,
      });
    }

    // Ambiguous or modified text: manual review, never a guess.
    for (const file of licenseFiles) {
      if (file.status === 'ambiguous') {
        const candidates = file.topCandidates.map((c) => c.id).join(', ');
        findings.push({
          severity: 'error',
          type: 'ambiguous-license',
          project: project.path,
          message: `${file.file}: ambiguous license text: manual review required${candidates ? ` (closest: ${candidates})` : ''}`,
        });
      } else if (file.status === 'modified') {
        findings.push({
          severity: 'error',
          type: 'modified-license',
          project: project.path,
          message: `${file.file}: ${file.reason ?? 'modified license text: manual review required'}`,
        });
      }
    }

    // SPDX headers vs detected license file. Headers may carry minimal
    // "X OR Y" expressions; the whole expression is shown in the message.
    const detected = fileIds.length === 1 ? fileIds[0] : null;
    if (detected && headerIds.some((id) => !declaredMatches(id, detected))) {
      findings.push({
        severity: 'warning',
        type: 'header-mismatch',
        project: project.path,
        message: `SPDX headers [${headerIds.join(', ')}] do not match the license detected from files (${detected})`,
      });
    }

    // package.json consistency.
    if (project.packageJson) {
      const pkg = project.packageJson;
      if (!pkg.readable) {
        findings.push({
          severity: 'warning',
          type: 'package-json-unreadable',
          project: project.path,
          message: 'package.json could not be parsed',
        });
      } else if (pkg.license === null) {
        findings.push({
          severity: 'warning',
          type: 'missing-license-field',
          project: project.path,
          message: 'package.json has no "license" field',
        });
      } else if (detected && !declaredMatches(pkg.license, detected)) {
        findings.push({
          severity: 'error',
          type: 'license-mismatch',
          project: project.path,
          message: `package.json.license (${pkg.license}) does not match the detected license (${detected})`,
        });
      }
    }

    // Apache policy: NOTICE should accompany Apache-2.0.
    if (detected && sameSpdxId(detected, 'Apache-2.0') && !project.hasNotice) {
      findings.push({
        severity: 'info',
        type: 'apache-missing-notice',
        project: project.path,
        message: 'Apache-2.0 detected but no NOTICE file found',
      });
    }
  }

  // Files skipped during the scan (broken symlinks, oversized, binary):
  // never fatal, but visible so the report explains what was not checked.
  for (const { file, reason } of report.skippedFiles ?? []) {
    findings.push({
      severity: 'warning',
      type: 'skipped-file',
      project: 'monorepo',
      message: `${file} was skipped (${reason}) — its license content was not checked`,
    });
  }

  // Monorepo visibility: different licenses across projects. Every detected
  // id per project is listed, not just the first.
  if (report.projects.length > 1) {
    const perProject = report.projects
      .map((p) => ({ path: p.path, ids: p.detectedIds }))
      .filter((p) => p.ids.length > 0);
    const distinct = new Map();
    for (const { path, ids } of perProject) {
      for (const id of ids) {
        const key = id.toLowerCase();
        if (!distinct.has(key)) distinct.set(key, { id, projects: [] });
        if (!distinct.get(key).projects.includes(path)) distinct.get(key).projects.push(path);
      }
    }
    if (distinct.size > 1) {
      const listing = [...distinct.values()]
        .map(({ id, projects }) => `${id}: ${projects.join(', ')}`)
        .join('; ');
      findings.push({
        severity: 'info',
        type: 'multi-license-monorepo',
        project: 'monorepo',
        message: `projects use different licenses — ${listing}`,
      });
    }
  }

  return findings;
}

/** @param {Finding[]} findings */
export function summarize(findings) {
  return {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    infos: findings.filter((f) => f.severity === 'info').length,
  };
}
