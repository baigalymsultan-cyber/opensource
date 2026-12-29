/**
 * tododebt — marker detection.
 *
 * Line-oriented heuristic, not a parser: a marker counts as debt only in
 * comment context (per-extension comment syntax) or at the start of a line
 * after optional list-bullet characters (markdown-style notes). Markers
 * inside string literals are ignored, so `const s = "TODO: later"` stays
 * silent. See README → Limitations for where the heuristic bends.
 */

export const DEFAULT_MARKERS = ['TODO', 'FIXME', 'HACK', 'XXX'];

// Comment syntaxes by file extension family. `close` marks a block comment;
// without `close` the opener comments out the rest of the line.
const CLIKE = [
  { text: '//' },
  { text: '/*', close: '*/' },
];
const HASH = [{ text: '#' }];
const HTML = [{ text: '<!--', close: '-->' }];
const SQL = [
  { text: '--' },
  { text: '/*', close: '*/' },
];
const NONE = [];

const EXT_STYLE = {
  js: CLIKE, mjs: CLIKE, cjs: CLIKE, jsx: CLIKE, ts: CLIKE, tsx: CLIKE,
  java: CLIKE, c: CLIKE, h: CLIKE, cpp: CLIKE, hpp: CLIKE, cs: CLIKE,
  go: CLIKE, rs: CLIKE, swift: CLIKE, kt: CLIKE, php: CLIKE, scala: CLIKE, dart: CLIKE,
  css: CLIKE, scss: CLIKE, less: CLIKE,
  sh: HASH, bash: HASH, zsh: HASH, py: HASH, rb: HASH, yml: HASH, yaml: HASH,
  toml: HASH, ini: HASH, env: HASH, conf: HASH, cfg: HASH, r: HASH, pl: HASH,
  sql: SQL, lua: SQL, hs: SQL,
  html: HTML, htm: HTML, xml: HTML, vue: HTML, svelte: HTML, svg: HTML,
  md: NONE, markdown: NONE, txt: NONE, json: NONE,
};

// Files with unknown extensions: assume the common `//`, `/* */`, `#` trio.
const UNKNOWN_STYLE = [{ text: '//' }, { text: '/*', close: '*/' }, { text: '#' }];

export function styleForFile(path) {
  const ext = path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : '';
  return EXT_STYLE[ext] ?? UNKNOWN_STYLE;
}

export function markerRegex(markers) {
  const escaped = markers.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Word boundary on both sides: `TODOS` and `todo` (lowercase) stay quiet;
  // markers are matched case-sensitively by design.
  return new RegExp(`(?<![A-Za-z0-9_])(?:${escaped.join('|')})(?![A-Za-z0-9_])`, 'g');
}

// A marker preceded only by whitespace/bullets/numbering is a note, not code:
// `- TODO buy milk`, `## TODO docs`, `1. TODO first`, `- [ ] TODO ship`.
const BULLET_PREFIX = /^(?:[\s\-*+>#]|\[[\sxX]*\]|\d+[.)])*$/;

/** Per-character state of the line: 'code' | 'string' | 'comment'. */
function charStates(line, style) {
  const states = new Array(line.length).fill('code');
  let inString = null; // opening quote char
  let blockClose = null; // expected block-comment closer, e.g. '*/'
  let i = 0;
  while (i < line.length) {
    if (inString) {
      states[i] = 'string';
      if (line[i] === '\\') {
        if (i + 1 < line.length) states[i + 1] = 'string';
        i += 2;
        continue;
      }
      if (line[i] === inString) inString = null;
      i += 1;
      continue;
    }
    if (blockClose) {
      if (line.startsWith(blockClose, i)) {
        for (let k = 0; k < blockClose.length; k++) states[i + k] = 'comment';
        i += blockClose.length;
        blockClose = null;
        continue;
      }
      states[i] = 'comment';
      i += 1;
      continue;
    }
    let opener = null;
    for (const op of style) {
      if (line.startsWith(op.text, i)) {
        opener = op;
        break;
      }
    }
    if (opener) {
      if (opener.close) {
        for (let k = 0; k < opener.text.length; k++) states[i + k] = 'comment';
        blockClose = opener.close;
        i += opener.text.length;
      } else {
        for (let k = i; k < line.length; k++) states[k] = 'comment';
        i = line.length;
      }
      continue;
    }
    const c = line[i];
    if (c === '"' || c === "'" || c === '`') {
      inString = c;
      states[i] = 'string';
    }
    i += 1;
  }
  return states;
}

/**
 * Find markers on one line. Returns [{ marker, column }] with 1-based column.
 */
export function scanLine(line, markers, style) {
  const states = charStates(line, style);
  const out = [];
  for (const match of line.matchAll(markerRegex(markers))) {
    const state = states[match.index];
    if (state === 'string') continue;
    if (state === 'code' && !BULLET_PREFIX.test(line.slice(0, match.index))) continue;
    out.push({ marker: match[0], column: match.index + 1 });
  }
  return out;
}

/** Scan whole file content; returns findings without the file attached. */
export function scanContent(content, { markers = DEFAULT_MARKERS, style }) {
  const findings = [];
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const hit of scanLine(line, markers, style)) {
      findings.push({ line: idx + 1, column: hit.column, marker: hit.marker, text: line });
    }
  });
  return findings;
}
