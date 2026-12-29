// License detection engine.
//
// Scoring: a normalized text matches a fingerprint when every fragment is
// found (coverage 1.0). A candidate must reach COVERAGE_THRESHOLD; if two
// candidates qualify at once, or none does, the result is
// "ambiguous: manual review required" — licgrep never guesses.
//
// Coverage alone cannot see ADDED text: "MIT + Commons Clause" covers every
// MIT fragment and still carries ~950 normalized characters the MIT license
// never contained. So after a single candidate qualifies, the engine counts
// the uncovered remainder (normalized length minus matched fragment
// characters) and compares it against the fingerprint's expectedExtra — the
// uncovered size of the canonical text itself. A remainder beyond
// EXTRA_MARGIN over that expectation (and beyond an absolute floor, so
// formatting noise never triggers it) yields "modified: manual review
// required" with the probable SPDX id. A modified result never reports
// confidence 1.0.

import { normalizeText } from './normalize.js';
import { LICENSES } from './fingerprints.js';

export const COVERAGE_THRESHOLD = 0.9;

/** Uncovered normalized characters tolerated beyond the canonical baseline. */
export const EXTRA_MARGIN = 200;
/** Absolute floor: remainders below this are formatting noise, never 'modified'. */
export const EXTRA_FLOOR = 1000;

/**
 * Fragments of a phrase retained in SPDX header comments. Captures either a
 * parenthesized expression "(X OR Y)" or a bare id optionally followed by
 * " OR <id>" repetitions, so "MIT OR Apache-2.0" stays whole.
 */
const SPDX_HEADER_RE = /SPDX-License-Identifier:\s*(\([^)]*\)|(?:[A-Za-z0-9][A-Za-z0-9._+*-]*)(?:\s+OR\s+[A-Za-z0-9][A-Za-z0-9._+*-]*)*)/gi;

/**
 * @typedef {Object} DetectionResult
 * @property {'detected'|'ambiguous'|'modified'} status
 * @property {string|null} id            SPDX id, null when ambiguous.
 * @property {number} confidence         Coverage of the best candidate (0..1);
 *                                       capped below 1 for modified texts.
 * @property {Array<{id: string, coverage: number}>} topCandidates
 * @property {string|null} [reason]      For modified: what looks changed.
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
    let hits = 0;
    let covered = 0;
    for (const fragment of license.fragments) {
      if (text.includes(fragment)) {
        hits += 1;
        covered += fragment.length;
      }
    }
    const ruledOut = (license.absent ?? []).some((f) => text.includes(f));
    scored.push({ id: license.id, coverage: hits / license.fragments.length, covered, ruledOut });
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
  const license = LICENSES.find((l) => l.id === best.id);
  const extra = text.length - best.covered;
  // Tolerated uncovered text = the canonical baseline plus a margin. The
  // floor stays absolute so formatting noise never triggers the check.
  // Known boundary: fingerprints are sparse for long licenses (Apache, GPL
  // family), so their canonical baseline is large and a short excerpt can
  // absorb an appended clause without tripping the check. Reliable for
  // fragment-dense licenses (MIT, ISC, BSD, Unlicense, BSL) and for full
  // canonical texts of dense-fingerprint licenses.
  const tolerated = (license?.expectedExtra ?? 0) + EXTRA_MARGIN;
  if (extra > EXTRA_FLOOR && extra > tolerated) {
    // The text matches this fingerprint but carries far more uncovered text
    // than the canonical license — an appended or patched clause. Report the
    // probable base id, never with full confidence.
    return {
      status: 'modified',
      id: best.id,
      confidence: Math.min(best.coverage, 0.99),
      topCandidates: [],
      reason: `text matches ${best.id} but carries ${extra} uncovered characters (expected ~${license?.expectedExtra ?? 0} for the canonical text) — likely an added or edited clause: manual review required`,
    };
  }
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
