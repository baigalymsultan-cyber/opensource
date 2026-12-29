/**
 * tododebt — debt policy: issue references, owners, severity, age.
 *
 * Severity rules:
 *   - FIXME and SECURITY markers are errors.
 *   - TODO, HACK, XXX (and custom markers) are warnings.
 *   - A policy violation (--require-issue, --require-owner, --max-age)
 *     escalates the finding to error: a policy that never affects the exit
 *     code is decoration, not enforcement.
 *   - --strict raises every warning to error.
 */

export const ERROR_SEVERITY_MARKERS = new Set(['FIXME', 'SECURITY']);

export function baseSeverity(marker) {
  return ERROR_SEVERITY_MARKERS.has(marker.toUpperCase()) ? 'error' : 'warning';
}

/**
 * Extract the text after the marker, minus one optional `:` separator.
 * Returns null when nothing follows the marker.
 */
export function textAfterMarker(line, column) {
  let rest = line.slice(column - 1).replace(/^[A-Za-z]+/, '');
  rest = rest.replace(/^\s*:?\s*/, '');
  return rest.length > 0 ? rest : null;
}

// TODO(#123), TODO(org/repo#123), TODO: https://… — an owner prefix is
// allowed before the issue (TODO(@name): https://…).
const ISSUE_REF = /^(?:(?:\(\s*(#[0-9]+|[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+#[0-9]+)\s*\))|(?:https?:\/\/\S+))/;
const OWNER_REF = /^\(\s*@([A-Za-z0-9_.-]+)\s*\)/;

export function hasIssueRef(after) {
  if (after === null) return false;
  // `TODO: https://…` and `TODO https://…` both count; `TODO(#123)` too;
  // an owner prefix (@name) is stripped first.
  const rest = after.replace(/^\(\s*@[A-Za-z0-9_.-]+\s*\)\s*/, '').replace(/^\s*:?\s*/, '');
  return ISSUE_REF.test(rest);
}

export function hasOwnerRef(after) {
  if (after === null) return false;
  return OWNER_REF.test(after);
}

/**
 * Evaluate policy for one marker hit.
 * Returns { severity, reason } — reason is human-readable and names the rule.
 */
export function evaluateHit({ marker, text, column }, policy, age) {
  const after = textAfterMarker(text, column);
  const reasons = [];

  if (policy.requireIssue && !hasIssueRef(after)) {
    reasons.push('missing issue reference (expected TODO(#123), TODO(org/repo#123) or a URL)');
  }
  if (policy.requireOwner && !hasOwnerRef(after)) {
    reasons.push('missing owner (expected TODO(@name))');
  }
  if (policy.maxAgeDays !== null && age.available) {
    if (age.days === null) {
      reasons.push('uncommitted line — blame age unknown');
    } else if (age.days > policy.maxAgeDays) {
      // Age arrives as a blame-derived float; the verdict compares exactly,
      // the reason reports whole days ("3 days old", never "3.5 days old").
      reasons.push(`marker is ${Math.floor(age.days)} days old (max-age is ${policy.maxAgeDays})`);
    }
  }

  let severity = baseSeverity(marker);
  if (reasons.length > 0) severity = 'error';
  else if (policy.strict && severity === 'warning') severity = 'error';

  const reason = reasons.length > 0 ? reasons.join('; ') : `${marker.toLowerCase()} marker`;
  return { severity, reason };
}

/** Sort key for stable output order across formats. */
export function compareFindings(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.line !== b.line) return a.line - b.line;
  return a.column - b.column;
}
