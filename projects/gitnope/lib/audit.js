/**
 * gitnope — audit engine.
 *
 * Three findings, all computed by pure functions over plain data so tests
 * never need git or the real filesystem:
 *
 * 1. tracked-ignored (blocker) — files git tracks that ignore rules match.
 *    The CLI feeds this from `git ls-files -ci --exclude-standard`; tests
 *    feed it a hand-built tracked list (the fallback parser path).
 * 2. dead patterns (warning) — non-negated rules that match nothing in the
 *    working tree, except possibly a .gitignore file itself.
 * 3. redundant rules (info) — a rule fully shadowed by an earlier, broader
 *    rule (checked over generated probe paths, conservatively).
 */

import { parseGitignore, ruleMatches, matchRule } from './gitignore.js';

/** Finding 1: tracked files that ignore rules match (git re-inclusion via later rules respected). */
export function findTrackedIgnored(rules, trackedFiles) {
  const out = [];
  for (const file of trackedFiles) {
    const rule = matchRule(rules, file, false);
    if (rule) {
      out.push({
        severity: 'blocker',
        type: 'tracked-ignored',
        file,
        rule: rule.raw,
        line: rule.line,
        source: rule.source,
      });
    }
  }
  return out;
}

/** Finding 2: rules that match nothing in the working tree. */
export function findDeadPatterns(rules, treeEntries) {
  const out = [];
  for (const rule of rules) {
    if (rule.negated) continue; // negation is intent, not a matcher
    // Symlink entries are included: the walker does not follow symlinks but
    // reports their paths, so a pattern matching only a symlink is alive.
    const alive = treeEntries.some((e) => ruleMatches(rule, e.path, e.isDir));
    if (!alive) {
      out.push({
        severity: 'warning',
        type: 'dead-pattern',
        rule: rule.raw,
        line: rule.line,
        source: rule.source,
      });
    }
  }
  return out;
}

/**
 * Sample paths a pattern could plausibly match: literal parts kept, each
 * wildcard replaced by a few deterministic expansions. Heuristic by design —
 * it powers the shadowed-rule check, and a conservative check is one that
 * flags fewer rules, not invented ones.
 */
export function generateProbes(rule, cap = 24) {
  const tokens = tokenize(rule.pattern);
  let probes = [''];
  for (const token of tokens) {
    const next = [];
    for (const prefix of probes) {
      for (const value of token.values) {
        next.push(prefix + value);
        if (next.length >= cap * token.values.length) break;
      }
    }
    probes = next.slice(0, cap);
  }
  const isDir = rule.dirOnly;
  return probes.map((p) => ({ path: p.replace(/\/+$/, ''), isDir })).filter((p) => p.path !== '');
}

function tokenize(pattern) {
  const tokens = [];
  let literal = '';
  let i = 0;
  const flush = () => {
    if (literal !== '') tokens.push({ values: [literal] });
    literal = '';
  };
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === '\\') {
      if (i + 1 < pattern.length) {
        literal += pattern[i + 1];
        i += 2;
      } else {
        literal += c;
        i += 1;
      }
      continue;
    }
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        const prevSlash = i === 0 || pattern[i - 1] === '/';
        const nextIsSlash = pattern[i + 2] === '/';
        flush();
        if (prevSlash && nextIsSlash) {
          tokens.push({ values: ['', 'a/', 'a/b/'] });
          i += 3;
        } else {
          tokens.push({ values: ['', 'a', 'a/b'] });
          i += 2;
        }
        continue;
      }
      flush();
      tokens.push({ values: ['a', 'log'] });
      i += 1;
      continue;
    }
    if (c === '?') {
      flush();
      tokens.push({ values: ['x'] });
      i += 1;
      continue;
    }
    if (c === '[') {
      flush();
      const close = pattern.indexOf(']', i + 1);
      if (close === -1) {
        literal += c;
        i += 1;
      } else {
        let cls = pattern.slice(i + 1, close);
        let negatedClass = false;
        if (cls.startsWith('!') || cls.startsWith('^')) {
          negatedClass = true;
          cls = cls.slice(1);
        }
        tokens.push({ values: [negatedClass ? 'z' : (cls[0] || 'a')] });
        i = close + 1;
      }
      continue;
    }
    literal += c;
    i += 1;
  }
  flush();
  return tokens;
}

/** Finding 3: rules shadowed by an earlier, broader rule. */
export function findRedundantRules(rules) {
  const out = [];
  for (let i = 1; i < rules.length; i += 1) {
    const rule = rules[i];
    if (rule.negated) continue;
    const probes = generateProbes(rule);
    if (probes.length === 0) continue;
    let shadower = null;
    let shadowerIndex = -1;
    for (let j = 0; j < i; j += 1) {
      const candidate = rules[j];
      if (candidate.negated) continue;
      if (probes.every((p) => ruleMatches(candidate, p.path, p.isDir))) {
        shadower = candidate;
        shadowerIndex = j;
        break;
      }
    }
    if (!shadower) continue;
    // A negation between the shadower and the rule can re-include paths:
    // without full negation semantics we stay conservative and stay silent.
    const negationBetween = rules
      .slice(shadowerIndex + 1, i)
      .some((r) => r.negated);
    if (negationBetween) continue;
    out.push({
      severity: 'info',
      type: 'redundant-rule',
      rule: rule.raw,
      line: rule.line,
      shadowedBy: shadower.raw,
      shadowedLine: shadower.line,
      source: rule.source,
    });
  }
  return out;
}

/**
 * Full audit over plain inputs.
 * @param {string} content    .gitignore text
 * @param {string[]|null} trackedFiles  git-tracked files (null when git is unavailable)
 * @param {{path: string, isDir: boolean}[]} treeEntries  working-tree entries (`.git` and `.gitignore` files excluded)
 * @param {string} [source]
 */
export function auditRules(content, trackedFiles, treeEntries, source = '.gitignore') {
  const rules = parseGitignore(content, source);
  const findings = [
    ...(trackedFiles ? findTrackedIgnored(rules, trackedFiles) : []),
    ...findDeadPatterns(rules, treeEntries),
    ...findRedundantRules(rules),
  ];
  const summary = { blocker: 0, warning: 0, info: 0 };
  for (const f of findings) summary[f.severity] += 1;
  return { rules, findings, summary };
}
