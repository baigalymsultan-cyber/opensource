/*
 * redaction.js — pure detection and masking logic for Redactlet.
 * No DOM, no I/O. Detectors are heuristic; see README "Limitations".
 */
'use strict';

/** Built-in detector types, in UI display order. */
const DETECTOR_TYPES = ['card', 'uuid', 'email', 'ipv4', 'apikey'];

/** Lower priority number wins when two detectors claim the same span. */
const PRIORITY = { custom: 0, card: 1, uuid: 2, email: 3, ipv4: 4, apikey: 5 };

// Order matters for same-start overlaps: card (Luhn-verified) beats uuid,
// uuid beats apikey (a UUID is also a 32+ char token), email beats apikey
// (a long local part must not be masked as a key).
const DETECTOR_SOURCES = {
  card: '(?<![\\dA-Za-z])(?:\\d[ -]?){12,18}\\d(?![\\dA-Za-z])',
  uuid: '\\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\b',
  email: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
  ipv4: '(?<![\\d.])(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(?:\\.(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)){3}(?!\\.?\\d)',
  apikey: '(?<![A-Za-z0-9_])(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})' +
    // Bare token: base64url/hex-ish run of 32+. '/' and '.' are excluded from the
    // class and the neighbour lookarounds so file paths and dotted names don't match.
    '|(?<![A-Za-z0-9_+/.-])[A-Za-z0-9_+=-]{32,}(?![A-Za-z0-9_+/.-])'
};

/** Luhn checksum over digits (non-digits are ignored). */
function luhnCheck(value) {
  const s = String(value).replace(/[^0-9]/g, '');
  if (s.length < 2) return false;
  let sum = 0;
  let double = false;
  for (let i = s.length - 1; i >= 0; i--) {
    let d = s.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function isCardCandidate(value) {
  const digits = value.replace(/[ -]/g, '');
  return digits.length >= 13 && digits.length <= 19 && luhnCheck(digits);
}

const BUILTIN_DETECTORS = [
  { type: 'card', priority: PRIORITY.card, verify: isCardCandidate },
  { type: 'uuid', priority: PRIORITY.uuid, verify: null },
  { type: 'email', priority: PRIORITY.email, verify: null },
  { type: 'ipv4', priority: PRIORITY.ipv4, verify: null },
  { type: 'apikey', priority: PRIORITY.apikey, verify: null }
].map(function (d) {
  return Object.assign({}, d, { regex: new RegExp(DETECTOR_SOURCES[d.type], 'g') });
});

/** Validate and compile one user-supplied pattern: { name, source }. */
function compileCustomPattern(spec) {
  const name = spec && typeof spec.name === 'string' ? spec.name.trim() : '';
  if (name === '') throw new Error('Custom pattern needs a non-empty name');
  if (!spec || typeof spec.source !== 'string' || spec.source === '') {
    throw new Error('Custom pattern "' + name + '" needs a non-empty regex source');
  }
  let regex;
  try {
    regex = new RegExp(spec.source, 'g');
  } catch (e) {
    throw new Error('Invalid regex for "' + name + '": ' + e.message);
  }
  return { type: name, priority: PRIORITY.custom, regex: regex, verify: null };
}

function findMatches(text, detector) {
  const matches = [];
  // Fresh regex per call: /g regexes carry lastIndex state between runs.
  const re = new RegExp(detector.regex.source, detector.regex.flags);
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (!detector.verify || detector.verify(m[0])) {
      matches.push({
        type: detector.type,
        priority: detector.priority,
        start: m.index,
        end: m.index + m[0].length,
        value: m[0]
      });
    }
  }
  return matches;
}

/** Greedy non-overlapping resolution: earlier start, then higher priority, then longer. */
function resolveOverlaps(findings) {
  const sorted = findings.slice().sort(function (a, b) {
    return a.start - b.start ||
      a.priority - b.priority ||
      (b.end - b.start) - (a.end - a.start);
  });
  const accepted = [];
  let lastEnd = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].start >= lastEnd) {
      accepted.push(sorted[i]);
      lastEnd = sorted[i].end;
    }
  }
  return accepted;
}

/**
 * Find sensitive spans in text.
 * options.customPatterns: array of { name, source } — compiled and given top priority.
 * Returns findings sorted by position: { type, start, end, value }.
 */
function detect(text, options) {
  if (typeof text !== 'string') return [];
  const custom = ((options && options.customPatterns) || []).map(compileCustomPattern);
  const all = [];
  const detectors = custom.concat(BUILTIN_DETECTORS);
  for (let i = 0; i < detectors.length; i++) {
    const found = findMatches(text, detectors[i]);
    for (let j = 0; j < found.length; j++) all.push(found[j]);
  }
  return resolveOverlaps(all);
}

/** Mask one finding: '[REDACTED:type]' placeholder, or keep the last 4 characters. */
function maskValue(value, mode, type) {
  if (mode === 'partial') {
    const s = String(value);
    if (s.length <= 4) return '*'.repeat(s.length);
    return '*'.repeat(s.length - 4) + s.slice(-4);
  }
  return '[REDACTED:' + type + ']';
}

/**
 * Redact text.
 * options: { mode: 'placeholder' | 'partial', customPatterns: [{ name, source }] }
 * Returns { text, counts, findings } — counts keyed by detector type/name.
 */
function redact(text, options) {
  const mode = options && options.mode === 'partial' ? 'partial' : 'placeholder';
  const findings = detect(text, options);
  const counts = {};
  let out = '';
  let pos = 0;
  for (let i = 0; i < findings.length; i++) {
    const f = findings[i];
    out += text.slice(pos, f.start);
    out += maskValue(f.value, mode, f.type);
    counts[f.type] = (counts[f.type] || 0) + 1;
    pos = f.end;
  }
  out += text.slice(pos);
  return { text: out, counts: counts, findings: findings };
}

/**
 * Decide how a Copy action should run in the current environment.
 * Secure contexts (https/localhost) expose the async clipboard API; plain
 * http pages do not, so the legacy execCommand path applies; with neither,
 * copying is impossible and the UI must say so explicitly.
 * Returns 'async-clipboard' | 'exec-command' | 'unavailable'.
 */
function copyPlan(nav, doc) {
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    return 'async-clipboard';
  }
  if (doc && typeof doc.execCommand === 'function') {
    return 'exec-command';
  }
  return 'unavailable';
}

/**
 * The state the Reset button returns the UI to: cleared input and output,
 * empty detector counts. Pure so the wipe itself is unit-testable — the
 * click handler only applies this to the DOM and sets the confirmation.
 */
function resetState() {
  return { input: '', output: '', counts: {} };
}

export { DETECTOR_TYPES, luhnCheck, compileCustomPattern, detect, redact, maskValue, copyPlan, resetState };
