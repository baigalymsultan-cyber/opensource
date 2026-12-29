// Text normalization for license fingerprint matching.
//
// License texts drift between copies in formatting only: different quote
// characters, line wrapping, all-caps paragraphs, and pasted copyright
// headers. Normalization erases exactly those differences (and nothing
// else) so that byte-level fragments of a canonical text can be found
// with a plain substring test afterwards.

// A real copyright notice line: starts with (c)/© anywhere, or with the
// word "copyright" and carries a year. Mid-sentence wrapped lines that
// merely begin with "copyright" ("copyright notice and this permission
// notice appear in all copies.") have no year and must survive.
const COPYRIGHT_LINE = /^\s*(?:\(c\)|©|copyright\b.*\d{4})/i;

/**
 * Normalize license text: lowercase, strip quote characters, drop
 * copyright lines and collapse all whitespace (including newlines)
 * into single spaces.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeText(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  const lines = raw
    .split(/\r?\n/)
    .filter((line) => !COPYRIGHT_LINE.test(line))
    .map((line) =>
      line
        .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
        .replace(/['"`]/g, '')
        .toLowerCase(),
    );
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Compare two SPDX ids case-insensitively and ignoring surrounding
 * whitespace, e.g. "mit" === "MIT".
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function sameSpdxId(a, b) {
  return typeof a === 'string' && typeof b === 'string' &&
    a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Matches a minimal SPDX expression member: an id, possibly with "+". */
const SPDX_ID_RE = /[A-Za-z0-9][A-Za-z0-9._+*-]*/g;

/**
 * Deprecated SPDX forms that licgrep fingerprints under the base id:
 * "GPL-2.0-only" and "GPL-2.0-or-later" are the same license text as
 * GPL-2.0 with an explicit version-choice clause, so both map to GPL-2.0.
 * @type {Record<string, string>}
 */
export const DEPRECATED_SPDX_ALIASES = {
  'gpl-2.0-only': 'GPL-2.0',
  'gpl-2.0-or-later': 'GPL-2.0',
  'gpl-3.0-only': 'GPL-3.0',
  'gpl-3.0-or-later': 'GPL-3.0',
  'lgpl-2.1-only': 'LGPL-2.1',
  'lgpl-2.1-or-later': 'LGPL-2.1',
  'lgpl-3.0-only': 'LGPL-3.0',
  'lgpl-3.0-or-later': 'LGPL-3.0',
  'agpl-3.0-only': 'AGPL-3.0',
  'agpl-3.0-or-later': 'AGPL-3.0',
};

/**
 * Canonicalize a declared SPDX id for comparison: resolves deprecated
 * "-only"/"-or-later" forms to the fingerprinted base id. Unknown ids and
 * already-canonical ids pass through unchanged.
 * @param {string} id
 * @returns {string}
 */
export function canonicalSpdxId(id) {
  if (typeof id !== 'string') return id;
  return DEPRECATED_SPDX_ALIASES[id.trim().toLowerCase()] ?? id.trim();
}

/**
 * Extract the member ids of a minimal SPDX expression: "MIT OR Apache-2.0",
 * "(MIT OR Apache-2.0)". Splits on OR (case-insensitive) and returns every
 * id it contains, in order. A plain id returns as a single-element list.
 * AND/WITH and other SPDX operators are not expressions licgrep understands;
 * an id list is still extracted, but callers decide what is consistent.
 * @param {string} expression
 * @returns {string[]} member ids, or [] for non-string input
 */
export function spdxExpressionIds(expression) {
  if (typeof expression !== 'string') return [];
  const withoutParens = expression.replace(/[()]/g, ' ');
  // The SPDX OR operator is whitespace-delimited. Requiring surrounding
  // spaces keeps hyphenated ids like "GPL-2.0-or-later" intact — their
  // "-or-" has word boundaries but no whitespace.
  if (!/\s+OR\s+/i.test(withoutParens)) {
    const single = withoutParens.trim();
    return single ? [single] : [];
  }
  return withoutParens
    .split(/\s+OR\s+/i)
    .map((part) => {
      const match = part.match(SPDX_ID_RE);
      return match ? match[0] : '';
    })
    .filter(Boolean);
}
