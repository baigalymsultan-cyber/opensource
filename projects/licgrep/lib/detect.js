// License detection engine.
//
// Scoring: a normalized text matches a fingerprint when every fragment is
// found (coverage 1.0). A candidate must reach COVERAGE_THRESHOLD; if two
// candidates qualify at once, or none does, the result is
// "ambiguous: manual review required" — licgrep never guesses.

import { normalizeText } from './normalize.js';
import { LICENSES } from './fingerprints.js';

export const COVERAGE_THRESHOLD = 0.9;

/** Fragments of a phrase retained in SPDX header comments. */
const SPDX_HEADER_RE = /SPDX-License-Identifier:\s*([A-Za-z0-9][A-Za-z0-9._+*-]*)/gi;

/**
 * @typedef {Object} DetectionResult
 * @property {'detected'|'ambiguous'} status
 * @property {string|null} id            SPDX id, null when ambiguous.
 * @property {number} confidence         Coverage of the best candidate (0..1).
 * @property {Array<{id: string, coverage: number}>} topCandidates
 */

/**
 * Detect the license of a raw text (LICENSE/COPYING/NOTICE body).
 * @param {string} raw
 * @returns {DetectionResult}
 */
export function detectFromText(raw) {
  const text = normalizeText(raw);
  if (text.length === 0) {
    return { status: 'ambiguous', id: null, confidence: 0, topCandidates: [] };
  }

  const scored = [];
  for (const license of LICENSES) {
    const hits = license.fragments.filter((f) => text.includes(f)).length;
    const ruledOut = (license.absent ?? []).some((f) => text.includes(f));
    scored.push({ id: license.id, coverage: hits / license.fragments.length, ruledOut });
  }

  scored.sort((a, b) => b.coverage - a.coverage || a.id.localeCompare(b.id));
  const candidates = scored.filter((s) => !s.ruledOut && s.coverage >= COVERAGE_THRESHOLD);

  // Below the threshold, or more than one qualifying candidate: refuse to
  // guess and hand the text to a human.
  if (candidates.length !== 1) {
    return {
      status: 'ambiguous',
      id: null,
      confidence: candidates[0]?.coverage ?? scored[0]?.coverage ?? 0,
      topCandidates: candidates.map(({ id, coverage }) => ({ id, coverage })),
    };
  }

  const best = candidates[0];
  return { status: 'detected', id: best.id, confidence: best.coverage, topCandidates: [] };
}

/**
 * Extract SPDX ids from source-file text, e.g.
 * "// SPDX-License-Identifier: <id>".
 * @param {string} source
 * @returns {string[]} unique ids in order of first appearance
 */
export function detectFromHeaders(source) {
  const ids = [];
  for (const match of String(source ?? '').matchAll(SPDX_HEADER_RE)) {
    const id = match[1];
    if (!ids.some((seen) => seen.toLowerCase() === id.toLowerCase())) ids.push(id);
  }
  return ids;
}
