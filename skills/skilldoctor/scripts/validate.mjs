#!/usr/bin/env node
// skilldoctor — SKILL.md validator for the portable Agent Skills specification
// (Node >= 18, zero dependencies, Node builtins only)
//
// Spec basis: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview
// and https://code.claude.com/docs/en/skills (verified 2026-12). The spec evolves —
// re-check the docs before relying on a rule added here.

import { readdirSync, readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { join, basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTABLE_FIELDS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);
const RESOURCE_DIRS = new Set(['scripts', 'references', 'assets']);
const RESERVED_NAME_WORDS = ['anthropic', 'claude'];
const XML_TAG_RE = /<[A-Za-z/][^>]*>/;
const NAME_RE = /^[a-z0-9-]+$/;
const SOFT_LINE_LIMIT = 500;
// Heuristic: the spec asks descriptions to state *when* an agent should use the skill.
const WHEN_TO_USE_RE = /\b(use (this|it|when)|useful|when (to|you) use|when to use)\b/i;
const MD_LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)\)/g;

// ---------------------------------------------------------------------------
// Quote-aware scanning helpers. Quotes are `'` or `"`; inside quotes, `,` and
// ` #` are literal characters — this is what keeps `"a, b"` in one piece and
// preserves `#` inside quoted values.
// ---------------------------------------------------------------------------

// Returns the index where a YAML comment starts (a `#` outside quotes, at the
// start of the value or preceded by whitespace), or -1 if there is none.
function commentStart(raw) {
  let quote = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return i;
    }
  }
  return -1;
}

// Drops a trailing YAML comment from a raw value. A `#` inside quotes stays,
// so `note: "value # not a comment"` survives intact.
function stripTrailingComment(raw) {
  const i = commentStart(raw);
  return (i === -1 ? raw : raw.slice(0, i)).trim();
}

// Splits the inside of an inline list on commas that sit outside quotes.
function splitInlineListItems(raw) {
  const items = [];
  let quote = null;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ',') {
      items.push(raw.slice(start, i));
      start = i + 1;
    }
  }
  items.push(raw.slice(start));
  return items;
}

// ---------------------------------------------------------------------------
// YAML subset parser: top-level keys, nested maps (indentation), block lists
// (`- item`), inline lists (`[a, b]`), plain and quoted scalars. Deliberately
// NOT a full YAML implementation — see README Limitations.
// ---------------------------------------------------------------------------

export function parseYamlSubset(text) {
  const lines = text.split(/\r?\n/);
  const errors = [];
  let pos = 0;

  const scalar = (raw, lineNo) => {
    const s = stripTrailingComment(raw);
    if (s.startsWith('"') || s.startsWith("'")) {
      if (s.length < 2 || !s.endsWith(s[0])) {
        errors.push({ line: lineNo, message: 'unterminated quote' });
        return s;
      }
      return s.slice(1, -1);
    }
    return s;
  };

  const nextContent = () => {
    let j = pos;
    while (j < lines.length && (lines[j].trim() === '' || lines[j].trim().startsWith('#'))) j++;
    if (j >= lines.length) return null;
    const raw = lines[j];
    return { j, indent: raw.length - raw.trimStart().length, text: raw.trim() };
  };

  const parseMap = (indent) => {
    const map = {};
    while (pos < lines.length) {
      const raw = lines[pos];
      const lineNo = pos + 1;
      if (raw.trim() === '' || raw.trim().startsWith('#')) { pos++; continue; }
      const cur = raw.length - raw.trimStart().length;
      const t = raw.trim();
      if (cur < indent) break;
      if (cur > indent) {
        errors.push({ line: lineNo, message: 'unexpected indentation' });
        pos++;
        continue;
      }
      if (t.startsWith('- ')) {
        errors.push({ line: lineNo, message: 'list item where "key: value" was expected' });
        pos++;
        continue;
      }
      const ci = t.indexOf(':');
      const key = ci === -1 ? '' : t.slice(0, ci).trim();
      if (ci === -1 || key === '' || !/^[-\w.]+$/.test(key)) {
        errors.push({ line: lineNo, message: 'cannot parse line as "key: value"' });
        pos++;
        continue;
      }
      const rest = stripTrailingComment(t.slice(ci + 1));
      pos++;
      if (rest === '') {
        const next = nextContent();
        if (next && next.indent > indent && next.text.startsWith('- ')) {
          pos = next.j;
          map[key] = parseList(next.indent);
        } else if (next && next.indent > indent) {
          pos = next.j;
          map[key] = parseMap(next.indent);
        } else {
          map[key] = null;
        }
      } else if (rest.startsWith('[')) {
        if (!rest.endsWith(']')) {
          errors.push({ line: lineNo, message: 'unterminated inline list' });
        } else {
          map[key] = splitInlineListItems(rest.slice(1, -1)).map((s) => scalar(s, lineNo)).filter((s) => s !== '');
        }
      } else {
        map[key] = scalar(rest, lineNo);
      }
    }
    return map;
  };

  const parseList = (indent) => {
    const arr = [];
    while (pos < lines.length) {
      const raw = lines[pos];
      if (raw.trim() === '' || raw.trim().startsWith('#')) { pos++; continue; }
      const cur = raw.length - raw.trimStart().length;
      const t = raw.trim();
      if (cur === indent && (t.startsWith('- ') || t === '-')) {
        arr.push(scalar(t.slice(1).trim(), pos + 1));
        pos++;
      } else {
        break;
      }
    }
    return arr;
  };

  const data = parseMap(0);
  return { data, errors };
}

// Splits SKILL.md content into { data, body, bodyStartLine } or { error, line }.
export function parseFrontMatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return { error: 'missing YAML front matter — the file must start with a "---" marker line', line: 1 };
  }
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      const { data, errors } = parseYamlSubset(lines.slice(1, i).join('\n'));
      return { data, yamlErrors: errors, body: lines.slice(i + 1).join('\n'), bodyStartLine: i + 2 };
    }
  }
  return { error: 'unterminated YAML front matter — no closing "---" marker found', line: 1 };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

// Validates one skill directory. Returns findings:
// [{ severity: 'error'|'warn'|'info', file, line?, field?, message }]
export function validateSkill(dir) {
  const findings = [];
  const add = (severity, file, message, extra = {}) => findings.push({ severity, file, ...extra, message });

  const entries = readdirSync(dir, { withFileTypes: true });
  const skillMdVariants = entries.filter((e) => e.isFile() && e.name.toLowerCase() === 'skill.md');

  if (skillMdVariants.length === 0) {
    add('error', 'SKILL.md', 'SKILL.md not found — every skill directory must contain exactly one SKILL.md');
    return sortFindings(findings);
  }
  for (const v of skillMdVariants) {
    if (v.name !== 'SKILL.md') {
      add('error', v.name, `found "${v.name}" — the filename is case-sensitive and must be exactly "SKILL.md"`);
    }
  }
  if (skillMdVariants.length > 1) {
    add('error', 'SKILL.md', `multiple SKILL.md-like files found (${skillMdVariants.map((v) => v.name).join(', ')}) — exactly one is allowed`);
    return sortFindings(findings);
  }

  const skillPath = join(dir, 'SKILL.md');
  let text;
  try {
    text = readFileSync(skillPath, 'utf8');
  } catch (err) {
    add('error', 'SKILL.md', `cannot read file: ${err.message}`);
    return sortFindings(findings);
  }

  const fm = parseFrontMatter(text);
  if (fm.error) {
    add('error', 'SKILL.md', fm.error, { line: fm.line });
    return sortFindings(findings);
  }
  for (const e of fm.yamlErrors) {
    // Front matter starts on file line 2 (line 1 is the opening ---).
    add('error', 'SKILL.md', `invalid YAML: ${e.message}`, { line: e.line + 1, field: 'front matter' });
  }

  const data = fm.data ?? {};
  const dirName = basename(resolve(dir));

  // --- name ---
  const name = data.name;
  if (name === undefined || name === null || String(name).trim() === '') {
    add('error', 'SKILL.md', 'required field "name" is missing or empty', { field: 'name' });
  } else if (typeof name !== 'string') {
    add('error', 'SKILL.md', 'field "name" must be a string', { field: 'name' });
  } else {
    if (name.length < 1 || name.length > 64) {
      add('error', 'SKILL.md', `"name" must be 1-64 characters (got ${name.length})`, { field: 'name' });
    }
    if (!NAME_RE.test(name)) {
      add('error', 'SKILL.md', `"name" may contain only lowercase letters, digits, and hyphens (got "${name}")`, { field: 'name' });
    } else {
      if (name.startsWith('-') || name.endsWith('-')) {
        add('error', 'SKILL.md', `"name" must not start or end with a hyphen`, { field: 'name' });
      }
      if (name.includes('--')) {
        add('error', 'SKILL.md', `"name" must not contain consecutive hyphens`, { field: 'name' });
      }
    }
    if (XML_TAG_RE.test(name)) {
      add('error', 'SKILL.md', `"name" must not contain XML tags`, { field: 'name' });
    }
    for (const word of RESERVED_NAME_WORDS) {
      if (name.toLowerCase().includes(word)) {
        add('warn', 'SKILL.md', `"name" uses the reserved word "${word}" — the specification disallows reserved words in skill names; reported as a warning (not an error) for backward compatibility with existing skills, but stricter implementations may reject them`, { field: 'name' });
      }
    }
    if (name !== dirName) {
      add('error', 'SKILL.md', `"name" ("${name}") does not match the directory name ("${dirName}")`, { field: 'name' });
    }
  }

  // --- description ---
  const description = data.description;
  if (description === undefined || description === null || String(description).trim() === '') {
    add('error', 'SKILL.md', 'required field "description" is missing or empty', { field: 'description' });
  } else if (typeof description !== 'string') {
    add('error', 'SKILL.md', 'field "description" must be a string', { field: 'description' });
  } else {
    if (description.length > 1024) {
      add('error', 'SKILL.md', `"description" must be at most 1024 characters (got ${description.length})`, { field: 'description' });
    }
    if (XML_TAG_RE.test(description)) {
      add('error', 'SKILL.md', `"description" must not contain XML tags`, { field: 'description' });
    }
    if (!WHEN_TO_USE_RE.test(description)) {
      add('warn', 'SKILL.md', `"description" does not say when to use the skill — the spec asks it to state what the skill does AND when an agent should use it`, { field: 'description' });
    }
  }

  // --- compatibility ---
  const compatibility = data.compatibility;
  if (compatibility !== undefined && compatibility !== null) {
    if (typeof compatibility !== 'string') {
      add('error', 'SKILL.md', `"compatibility" must be a string (got ${Array.isArray(compatibility) ? 'list' : typeof compatibility})`, { field: 'compatibility' });
    } else if (compatibility.length > 500) {
      add('error', 'SKILL.md', `"compatibility" must be at most 500 characters (got ${compatibility.length})`, { field: 'compatibility' });
    }
  }

  // --- portable field allowlist ---
  for (const key of Object.keys(data)) {
    if (!PORTABLE_FIELDS.has(key)) {
      add('warn', 'SKILL.md', `field "${key}" is not part of the portable Agent Skills specification — Claude Code-specific fields are not portable and may be rejected elsewhere`, { field: key });
    }
  }

  // --- structure: optional scripts/, references/, assets/ ---
  for (const e of entries) {
    if (e.isDirectory() && !RESOURCE_DIRS.has(e.name)) {
      add('info', e.name + '/', `"${e.name}/" is not one of the optional resource directories (scripts/, references/, assets/)`);
    }
  }

  // --- body links must exist and use forward slashes ---
  const bodyLines = fm.body.split(/\r?\n/);
  let offset = 0;
  for (const line of bodyLines) {
    offset++;
    for (const match of line.matchAll(MD_LINK_RE)) {
      const target = match[1];
      if (/^(https?:|mailto:|#|\/)/i.test(target) || target === '') continue;
      const clean = target.split('#')[0];
      if (clean === '') continue;
      if (target.includes('\\')) {
        add('warn', 'SKILL.md', `link "${target}" uses a backslash — paths must use forward slashes`, { line: fm.bodyStartLine + offset - 1 });
      }
      // file:// URLs name a location outside the directory check — report and
      // skip instead of treating the URL as a relative path and failing it.
      if (/^file:/i.test(target)) {
        add('info', 'SKILL.md', `link "${target}" is an external link (file:// URL) — file existence is not checked`, { line: fm.bodyStartLine + offset - 1 });
        continue;
      }
      const normalized = clean.replaceAll('\\', '/');
      // A link into the parent directory is not portable — the skill is meant
      // to be self-contained; report it instead of silently passing or failing.
      if (normalized === '..' || normalized.startsWith('../')) {
        add('info', 'SKILL.md', `link "${target}" escapes the skill directory — keep links inside the skill; existence is not checked`, { line: fm.bodyStartLine + offset - 1 });
        continue;
      }
      const fsPath = join(dir, normalized);
      if (!existsSync(fsPath) || !statSync(fsPath).isFile()) {
        add('error', 'SKILL.md', `link target "${clean}" does not exist in the skill directory`, { line: fm.bodyStartLine + offset - 1 });
      }
    }
  }

  // --- soft line limit ---
  const totalLines = text.split(/\r?\n/).length;
  if (totalLines > SOFT_LINE_LIMIT) {
    add('warn', 'SKILL.md', `SKILL.md is ${totalLines} lines (soft limit ~${SOFT_LINE_LIMIT}) — keep instructions concise; move detail into references/`);
  }

  return sortFindings(findings);
}

const SEVERITY_ORDER = { error: 0, warn: 1, info: 2 };
function sortFindings(findings) {
  return [...findings].sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    (a.file ?? '').localeCompare(b.file ?? '') ||
    (a.line ?? 0) - (b.line ?? 0)
  );
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

export function formatFindings(findings) {
  if (findings.length === 0) return 'No issues found.';
  return findings
    .map((f) => {
      const where = f.line ? `${f.file}:${f.line}` : f.file;
      const field = f.field ? ` (${f.field})` : '';
      return `[${f.severity}] ${where}${field} ${f.message}`;
    })
    .join('\n');
}

export function buildJson(dir, findings) {
  const count = (s) => findings.filter((f) => f.severity === s).length;
  return {
    directory: resolve(dir),
    findings,
    summary: {
      errors: count('error'),
      warnings: count('warn'),
      infos: count('info'),
      ok: count('error') === 0,
    },
  };
}

const USAGE = `skilldoctor — validate a SKILL.md skill directory against the portable Agent Skills specification

Usage:
  node scripts/validate.mjs [dir] [options]

Arguments:
  dir          Skill directory to validate (default: current directory)

Options:
  --json       Machine-readable JSON output
  -h, --help   Show this help

Exit codes:
  0  no errors (warnings/info findings may still be present)
  1  validation errors found
  2  usage or runtime error (bad arguments, unreadable directory)`;

function main(argv) {
  let json = false;
  let dir = null;
  for (const arg of argv) {
    if (arg === '--json') {
      json = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      return 0;
    } else if (arg.startsWith('-')) {
      console.error(`skilldoctor: unknown option "${arg}" (see --help)`);
      return 2;
    } else if (dir !== null) {
      console.error('skilldoctor: unexpected extra argument (see --help)');
      return 2;
    } else {
      dir = arg;
    }
  }
  dir = dir ?? '.';

  try {
    // Resolve the target through the filesystem so validation (including the
    // name/directory match) sees the real directory, not a symlink's name.
    dir = realpathSync(dir);
    if (!statSync(dir).isDirectory()) {
      console.error(`skilldoctor: not a directory: ${dir}`);
      return 2;
    }
  } catch (err) {
    console.error(`skilldoctor: cannot access "${dir}": ${err.message}`);
    return 2;
  }

  let findings;
  try {
    findings = validateSkill(dir);
  } catch (err) {
    console.error(`skilldoctor: validation failed: ${err.message}`);
    return 2;
  }

  if (json) {
    console.log(JSON.stringify(buildJson(dir, findings), null, 2));
  } else {
    console.log(formatFindings(findings));
    const errors = findings.filter((f) => f.severity === 'error').length;
    const warns = findings.filter((f) => f.severity === 'warn').length;
    const infos = findings.filter((f) => f.severity === 'info').length;
    console.log(`\n${errors} error(s), ${warns} warning(s), ${infos} info`);
  }
  return findings.some((f) => f.severity === 'error') ? 1 : 0;
}

// Run as CLI only when executed directly (tests import the functions above).
// Both sides are resolved through realpathSync: argv[1] may be an npm link /
// bin symlink, and import.meta.url is percent-encoded — a plain string
// compare silently no-ops there (exit 0 with a "clean" report), which is
// exactly the bug this guard must prevent.
const invokedAs = (() => {
  try {
    return process.argv[1] ? realpathSync(process.argv[1]) : null;
  } catch {
    return null; // argv[1] does not resolve — it cannot be this script
  }
})();
if (invokedAs !== null && invokedAs === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
