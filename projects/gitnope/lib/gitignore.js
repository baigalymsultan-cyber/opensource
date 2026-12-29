/**
 * gitnope — .gitignore parser and matcher.
 *
 * Pure logic: rules in, match decisions out. No filesystem, no git.
 * Implements the subset of gitignore(5) semantics that matters in practice:
 * comments, blank lines, negation (`!`), dir-only patterns (trailing `/`),
 * anchoring (leading `/` or an embedded `/`), `**`, `*`, `?`, char classes,
 * and backslash escapes. Last matching rule wins (git semantics), with one
 * git subtlety: a negation cannot re-include a file whose parent directory
 * was excluded by a directory pattern (git never descends into it).
 */

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

function escapeRe(ch) {
  return ch.replace(REGEX_SPECIAL, '\\$&');
}

/** Strip trailing spaces the way git does: unescaped trailing spaces are ignored. */
function stripTrailingSpaces(line) {
  let end = line.length;
  while (end > 0 && line[end - 1] === ' ' && line[end - 2] !== '\\') end -= 1;
  return line.slice(0, end);
}

/** Find the `]` closing a character class starting at `start` (the `[`). */
function findClassEnd(pattern, start) {
  let i = start + 1;
  if (pattern[i] === '!' || pattern[i] === '^') i += 1;
  if (pattern[i] === ']') i += 1; // first `]` is literal
  while (i < pattern.length && pattern[i] !== ']') i += 1;
  return i < pattern.length ? i : -1;
}

/**
 * Translate one glob pattern into a RegExp matched against full POSIX paths.
 * Unanchored patterns match the basename at any depth: `(?:^|/)pattern$`.
 */
function globToRegex(pattern, anchored) {
  let re = anchored ? '^' : '(?:^|/)';
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === '\\') {
      if (i + 1 < pattern.length) {
        re += escapeRe(pattern[i + 1]);
        i += 2;
      } else {
        re += escapeRe(c);
        i += 1;
      }
      continue;
    }
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        const prevSlash = i === 0 || pattern[i - 1] === '/';
        const nextIsSlash = pattern[i + 2] === '/';
        if (prevSlash && nextIsSlash) {
          // `a/**/b` also matches `a/b`: zero or more segments
          re += '(?:[^/]+/)*';
          i += 3;
        } else {
          // leading/trailing or undelimited `**` crosses directory borders
          re += '.*';
          i += 2;
        }
        continue;
      }
      re += '[^/]*';
      i += 1;
      continue;
    }
    if (c === '?') {
      re += '[^/]';
      i += 1;
      continue;
    }
    if (c === '[') {
      const close = findClassEnd(pattern, i);
      if (close === -1) {
        re += '\\[';
        i += 1;
        continue;
      }
      let cls = pattern.slice(i + 1, close);
      if (cls.startsWith('!')) cls = `^${cls.slice(1)}`;
      re += `[${cls}]`;
      i = close + 1;
      continue;
    }
    re += escapeRe(c);
    i += 1;
  }
  re += '$';
  return new RegExp(re);
}

/**
 * Parse .gitignore content into rules.
 * Each rule: { raw, pattern, negated, dirOnly, anchored, regex, source, line }.
 */
export function parseGitignore(content, source = '.gitignore') {
  const rules = [];
  const lines = String(content).split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    let line = stripTrailingSpaces(lines[i]);
    if (line.startsWith('#') || line === '') continue;
    let negated = false;
    if (line.startsWith('!')) {
      negated = true;
      line = line.slice(1);
    }
    let dirOnly = false;
    if (line.endsWith('/')) {
      dirOnly = true;
      line = line.slice(0, -1);
    }
    let anchored = line.startsWith('/');
    if (anchored) line = line.slice(1);
    else if (line.includes('/')) anchored = true;
    if (line === '' || line === '/') continue;
    rules.push({
      raw: lines[i],
      pattern: line,
      negated,
      dirOnly,
      anchored,
      regex: globToRegex(line, anchored),
      source,
      line: i + 1,
    });
  }
  return rules;
}

/** Directory ancestors of a POSIX path: `a/b/c.txt` -> `['a', 'a/b']`. */
export function ancestors(path) {
  const parts = path.split('/').slice(0, -1);
  const out = [];
  let acc = '';
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    out.push(acc);
  }
  return out;
}

/**
 * Does a single rule match this path?
 * A pattern that names a directory (dir-only, or matching a dir path) also
 * covers everything inside it — matching any ancestor directory is enough.
 */
export function ruleMatches(rule, path, isDir = false) {
  if (rule.regex.test(path)) return isDir || !rule.dirOnly;
  return ancestors(path).some((a) => rule.regex.test(a));
}

/**
 * Effective match: the LAST rule that matches the path wins (git semantics).
 * Returns the winning rule, or null when nothing matches or the winner is a
 * negation (path is not ignored).
 *
 * Git subtlety: "It is not possible to re-include a file if a parent
 * directory of that file is excluded" (gitignore(5)). When the winning rule
 * is a negation, it only re-includes if no ancestor directory is itself
 * ignored — `build/` excludes the whole directory and git never descends
 * into it, so `!build/important.md` under it is a no-op. In that case the
 * rule that excludes the ancestor is reported: it is the one git obeys.
 */
export function matchRule(rules, path, isDir = false) {
  let winner = null;
  for (const rule of rules) {
    if (ruleMatches(rule, path, isDir)) winner = rule;
  }
  if (!winner) return null;
  if (!winner.negated) return winner;
  // Negation winner: check the ancestor directories (recursively — a
  // directory re-included by a negation does not block its children).
  for (const dir of ancestors(path)) {
    const dirRule = matchRule(rules, dir, true);
    if (dirRule) return dirRule; // excluded parent: git never descends here
  }
  return null;
}
