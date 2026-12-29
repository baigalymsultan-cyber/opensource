'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Regexes are grouped by language and ordered most-specific first.
// Each match group 1 is the variable name.
const CODE_PATTERNS = {
  js: [
    // process.env.FOO / process.env['FOO'] / process.env["FOO"]
    /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
    /process\.env\[\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1\s*\]/g,
    // import.meta.env.FOO / import.meta.env['FOO'] (Vite-style)
    /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
    /import\.meta\.env\[\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1\s*\]/g,
    // Bun.env / Deno.env.get('FOO')
    /(?:Bun|Deno)\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
    /Deno\.env\.get\(\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1\s*\)/g,
  ],
  py: [
    // os.environ['X'] / os.environ.get('X') / os.getenv('X') / environ['X']
    /os\.environ\.get\(\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1/g,
    /os\.environ\[\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1\s*\]/g,
    /os\.getenv\(\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1/g,
    /\benviron\.get\(\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1/g,
    /\benviron\[\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1\s*\]/g,
    /\bgetenv\(\s*(['"])((?:(?!\1)[A-Za-z_][A-Za-z0-9_]*))\1/g,
  ],
};

// Dockerfile ENV and docker-compose environment are parsed line-based (see
// extractFromDockerfile / extractComposeEnv) so that multi-key ENV lines and
// non-environment compose keys are handled correctly.

// docker-compose env list entries (used by extractComposeEnv for `- KEY=value` lines)
const COMPOSE_LIST_ENV = /^[ \t]*-[ \t]*([A-Za-z_][A-Za-z0-9_]*)(?:[ \t]*=.*)?$/;
const COMPOSE_MAP_ENV = /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)[ \t]*:(?:[ \t].*)?$/;

// GitHub Actions: ${{ secrets.X }} / ${{ vars.X }} / env: KEY:
const ACTIONS_EXPR = /\$\{\{\s*(?:secrets|vars)\.([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const ACTIONS_ENV_KEY = /^[ \t]+([A-Za-z_][A-Za-z0-9_]*)[ \t]*:(?:[ \t].*)?$/gm;

// .env / .env.example: KEY=value (comments and blanks skipped)
const DOTENV_KEY = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=/gm;

const DEFAULT_IGNORES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.cache',
  '.venv',
  'venv',
  '__pycache__',
]);

function uniquePush(map, name, source, file) {
  if (!map.has(name)) {
    map.set(name, { name, sources: new Set(), files: new Set() });
  }
  const entry = map.get(name);
  entry.sources.add(source);
  if (file) entry.files.add(file);
}

function extractFromCode(content, relPath, map) {
  const isPy = relPath.endsWith('.py');
  const patterns = isPy ? CODE_PATTERNS.py : CODE_PATTERNS.js;
  for (const re of patterns) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      if (m[2] !== undefined) {
        uniquePush(map, m[2], isPy ? 'python' : 'javascript', relPath);
      } else {
        uniquePush(map, m[1], isPy ? 'python' : 'javascript', relPath);
      }
    }
  }
}

function extractFromDotenv(content, relPath, map, source) {
  let m;
  DOTENV_KEY.lastIndex = 0;
  while ((m = DOTENV_KEY.exec(content)) !== null) {
    uniquePush(map, m[1], source, relPath);
  }
}

// Collect env var names ONLY from `environment:` / `x-environment:` sections of a
// docker-compose file (list form `- KEY=value` / `- KEY`, or map form `KEY: value`).
// Any other YAML key (image:, build:, volumes:, ports:, ...) must never match.
function extractComposeEnv(content, relPath, map) {
  const lines = content.split(/\r?\n/);
  let inEnv = false;
  let envIndent = -1;
  for (const line of lines) {
    if (line.trim() === '' || /^[ \t]*#/.test(line)) continue;
    const indent = line.match(/^[ \t]*/)[0].length;
    if (inEnv) {
      if (indent > envIndent) {
        let m = COMPOSE_LIST_ENV.exec(line);
        if (m) {
          uniquePush(map, m[1], 'docker-compose', relPath);
          continue;
        }
        m = COMPOSE_MAP_ENV.exec(line);
        if (m) {
          uniquePush(map, m[1], 'docker-compose', relPath);
          continue;
        }
      }
      // a non-empty, non-comment line at indent <= envIndent ends the section
      inEnv = false;
    }
    const sec = /^([ \t]*)(x-)?[Ee]nvironment[ \t]*:(?:[ \t]*(?:#.*)?)?$/.exec(line);
    if (sec) {
      inEnv = true;
      envIndent = sec[1].length;
    }
  }
}

function extractFromCompose(content, relPath, map) {
  extractComposeEnv(content, relPath, map);
}

// Dockerfile ENV: supports multi-key `ENV A=1 B=2` (each key captured), quoted
// values, line continuations, and the legacy `ENV KEY value` form.
function extractFromDockerfile(content, relPath, map) {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    while (/\\[ \t]*$/.test(line) && i + 1 < lines.length) {
      line = line.replace(/\\[ \t]*$/, ' ') + lines[++i];
    }
    if (/^[ \t]*#/.test(line)) continue;
    const m = /^[ \t]*ENV[ \t]+(.+?)[ \t]*$/.exec(line);
    if (!m) continue;
    const rest = m[1];
    const pairRe = /([A-Za-z_][A-Za-z0-9_]*)=(?:"[^"]*"|'[^']*'|[^\s]*)/g;
    let matched = false;
    let p;
    while ((p = pairRe.exec(rest)) !== null) {
      uniquePush(map, p[1], 'dockerfile', relPath);
      matched = true;
    }
    if (matched) continue;
    // legacy form: ENV KEY value
    const legacy = /^([A-Za-z_][A-Za-z0-9_]*)[ \t]+/.exec(rest);
    if (legacy) uniquePush(map, legacy[1], 'dockerfile', relPath);
  }
}

function extractFromWorkflow(content, relPath, map) {
  let m;
  ACTIONS_EXPR.lastIndex = 0;
  while ((m = ACTIONS_EXPR.exec(content)) !== null) {
    uniquePush(map, m[1], 'github-actions', relPath);
  }
  // env: KEY: value blocks — keys appear as `  KEY:` under `env:`
  const lines = content.split(/\r?\n/);
  let inEnv = false;
  for (const line of lines) {
    const envDecl = /^(\s*)env\s*:\s*$/.exec(line);
    if (envDecl) {
      inEnv = true;
      continue;
    }
    if (inEnv) {
      // any non-blank line that is not indented deeper than the env: block ends it
      if (line.trim() !== '' && !/^\s/.test(line)) {
        inEnv = false;
        continue;
      }
      const keyMatch = /^\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(line);
      if (keyMatch) {
        uniquePush(map, keyMatch[1], 'github-actions', relPath);
      }
    }
  }
}

function walk(dir, relBase, files) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!DEFAULT_IGNORES.has(entry.name)) walk(abs, rel, files);
      continue;
    }
    if (entry.isFile()) files.push({ absPath: abs, relPath: rel });
  }
}

module.exports = {
  CODE_PATTERNS,
  COMPOSE_LIST_ENV,
  COMPOSE_MAP_ENV,
  ACTIONS_EXPR,
  ACTIONS_ENV_KEY,
  DOTENV_KEY,
  DEFAULT_IGNORES,
  uniquePush,
  extractFromCode,
  extractFromDotenv,
  extractFromCompose,
  extractFromDockerfile,
  extractFromWorkflow,
  walk,
};
