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
