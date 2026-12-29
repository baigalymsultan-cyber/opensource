'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { walk } = require('./extract');

const CODE_EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.py']);

// A code reference is "with default" when the statement falls back to a literal
// or an empty string, e.g. process.env.PORT || 3000 or os.getenv('X', 'y').
// We only need the rough shape: does the line NOT end in a bare reference.
const DEFAULT_HINT_RE = /(\|\||\?\?|,\s*['"][^'"]*['"]\s*\)|=\s*['"][^'"]*['"]\s*[),]|\|\|\s*['"][^'"]*['"]|\?\?\s*['"][^'"]*['"])/;

// Optional markers commonly used to gate env access at runtime.
const OPTIONAL_HINT_RE = /(?:^|\W)(optional|optionalEnv|maybeEnv)(?:\W|$)/;

function isCodeFile(relPath) {
  return CODE_EXTS.has(path.extname(relPath));
}

// Heuristic: a variable is "required" when every code reference has no
// fallback/default and no optional-helper wraps it. Defaults in .env files,
// docker-compose and Dockerfiles do NOT make a variable optional — the code
// determines the contract.
function computeRequired(entry, codeRefLines) {
  const withDefaults = codeRefLines.filter((l) => DEFAULT_HINT_RE.test(l));
  const optionalWrapped = codeRefLines.filter((l) => OPTIONAL_HINT_RE.test(l));
  const bareRefs = codeRefLines.length - withDefaults.length - optionalWrapped.length;
  return bareRefs > 0;
}

function scan(root, options = {}) {
  const { silent = false } = options;
  const variables = new Map(); // name -> { name, sources:Set, files:Set, required }
  const codeRefLines = new Map(); // name -> [lines of code referencing it]

  const files = [];
  walk(root, '', files);

  for (const { absPath, relPath } of files) {
    const base = path.basename(relPath);
    let content;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue; // unreadable files are skipped, never crash the scan
    }

    if (isCodeFile(relPath)) {
      scanCode(content, relPath, variables, codeRefLines);
    } else if (base === '.env' || base.startsWith('.env.')) {
      if (base === '.env.example') continue; // the artifact itself is not a source
      // .env: keys only. Values are read solely to find the '=' and are
      // immediately discarded — they never enter variables, reports or output.
      extractKeysOnly(content, relPath, variables, 'dotenv');
    } else if (/^docker-compose.*\.ya?ml$/.test(base)) {
      scanCompose(content, relPath, variables);
    } else if (base === 'Dockerfile' || base.endsWith('.Dockerfile')) {
      scanDockerfile(content, relPath, variables);
    } else if (relPath.startsWith('.github/workflows/') && /\.ya?ml$/.test(base)) {
      scanWorkflow(content, relPath, variables);
    }
  }

  for (const [name, entry] of variables) {
    entry.required = computeRequired(entry, codeRefLines.get(name) || []);
  }

  const list = [...variables.values()].sort((a, b) => a.name.localeCompare(b.name));
  return {
    variables: list.map((v) => ({
      name: v.name,
      sources: [...v.sources],
      files: [...v.files],
      required: v.required,
    })),
    fileCount: files.length,
  };
}

// Reads .env content and records only key names. Values (the text after '=') are
// dropped here and are not propagated anywhere in this module.
function extractKeysOnly(content, relPath, map, source) {
  for (const line of content.split(/\r?\n/)) {
    const m = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=/.exec(line);
    if (m) {
      if (!map.has(m[1])) {
        map.set(m[1], { name: m[1], sources: new Set(), files: new Set() });
      }
      map.get(m[1]).sources.add(source);
      map.get(m[1]).files.add(relPath);
    }
  }
}

function scanCode(content, relPath, variables, codeRefLines) {
  const isPy = relPath.endsWith('.py');
  const { CODE_PATTERNS, uniquePush } = require('./extract');
  for (const re of CODE_PATTERNS[isPy ? 'py' : 'js']) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      const name = m[2] !== undefined ? m[2] : m[1];
      uniquePush(variables, name, isPy ? 'python' : 'javascript', relPath);
      if (!codeRefLines.has(name)) codeRefLines.set(name, []);
      codeRefLines.get(name).push(lineAround(content, m.index));
    }
  }
}

function scanCompose(content, relPath, variables) {
  const { extractComposeEnv } = require('./extract');
  extractComposeEnv(content, relPath, variables);
}

function scanDockerfile(content, relPath, variables) {
  const { extractFromDockerfile } = require('./extract');
  extractFromDockerfile(content, relPath, variables);
}

function scanWorkflow(content, relPath, variables) {
  const { ACTIONS_EXPR, uniquePush } = require('./extract');
  let m;
  ACTIONS_EXPR.lastIndex = 0;
  while ((m = ACTIONS_EXPR.exec(content)) !== null) {
    uniquePush(variables, m[1], 'github-actions', relPath);
  }
  let inEnv = false;
  for (const line of content.split(/\r?\n/)) {
    if (/^\s*env\s*:\s*$/.test(line)) {
      inEnv = true;
      continue;
    }
    if (inEnv) {
      if (line.trim() !== '' && !/^\s/.test(line)) {
        inEnv = false;
        continue;
      }
      const keyMatch = /^\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(line);
      if (keyMatch) uniquePush(variables, keyMatch[1], 'github-actions', relPath);
    }
  }
}

function lineAround(content, index) {
  const start = content.lastIndexOf('\n', index) + 1;
  let end = content.indexOf('\n', index);
  if (end === -1) end = content.length;
  return content.slice(start, end);
}

module.exports = { scan, isCodeFile, computeRequired, DEFAULT_HINT_RE, OPTIONAL_HINT_RE };
