// Workspace scanner: finds projects (directories with package.json and/or
// license-family files), detects licenses from their license files and
// SPDX headers, and assembles findings — without interpreting the law.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { detectFromText, detectFromHeaders } from './detect.js';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.cache']);

/** LICENSE, LICENCE, COPYING, UNLICENSE variants; NOTICE is handled apart. */
const LICENSE_FILE_RE = /^(?:un)?licen[cs]e|copying/i;
const NOTICE_FILE_RE = /^notice/i;
const SOURCE_EXT_RE = /\.(?:js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|c|h|cpp|hpp|sh|rb|php)$/i;

const MAX_LICENSE_BYTES = 512 * 1024;
const MAX_SOURCE_BYTES = 1024 * 1024;

/** @typedef {ReturnType<typeof scanWorkspace>} WorkspaceReport */

function isBinary(buf) {
  return buf.includes(0);
}

function readTextFile(absPath, maxBytes) {
  const buf = readFileSync(absPath);
  if (buf.length > maxBytes || isBinary(buf)) return null;
  return buf.toString('utf8');
}

/**
 * Walk the tree once, collecting per-directory facts.
 * @param {string} absRoot
 * @param {string} relDir
 * @param {Map<string, {licenseFiles: string[], noticeFiles: string[], hasPackageJson: boolean}>} out
 */
function collectDirFacts(absRoot, relDir, out) {
  const facts = { licenseFiles: [], noticeFiles: [], hasPackageJson: false };
  let entries;
  try {
    entries = readdirSync(join(absRoot, relDir), { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      collectDirFacts(absRoot, rel, out);
      continue;
    }
    if (NOTICE_FILE_RE.test(entry.name)) facts.noticeFiles.push(entry.name);
    else if (LICENSE_FILE_RE.test(entry.name)) facts.licenseFiles.push(entry.name);
    else if (entry.name === 'package.json') facts.hasPackageJson = true;
  }
  if (facts.licenseFiles.length || facts.noticeFiles.length || facts.hasPackageJson) {
    out.set(relDir, facts);
  }
  return out;
}

/**
 * @param {string} absRoot
 * @param {string[]} relProjectDirs project dirs, parents before children
 * @returns {Map<string, string[]>} project dir -> source files under it,
 *   excluding files inside nested project dirs
 */
function collectSourceFiles(absRoot, relProjectDirs) {
  const out = new Map(relProjectDirs.map((d) => [d, []]));
  /** @param {string} relDir */
  const walk = (relDir) => {
    let entries;
    try {
      entries = readdirSync(join(absRoot, relDir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(rel);
      } else if (SOURCE_EXT_RE.test(entry.name)) {
        // Innermost project dir containing the file owns it.
        const owner = relProjectDirs
          .filter((d) => (d === '.' ? true : rel === d || rel.startsWith(`${d}/`)))
          .sort((a, b) => b.length - a.length)[0];
        if (owner && out.has(owner)) out.get(owner).push(rel);
      }
    }
  };
  walk('.');
  return out;
}

function projectAbsolutePath(absRoot, relDir) {
  return relDir === '.' ? absRoot : join(absRoot, relDir);
}

/** @param {string} relDir @param {string} relFile */
function projectRelFile(relDir, relFile) {
  return relDir === '.' ? relFile : relFile.slice(relDir.length + 1);
}

/**
 * Scan every project under root and detect its licenses.
 * @param {string} root absolute path to the workspace root
 */
export function scanWorkspace(root) {
  const absRoot = root;
  const dirFacts = collectDirFacts(absRoot, '.', new Map());
  const projectDirs = [...dirFacts.keys()].sort();
  const sourcesByProject = collectSourceFiles(absRoot, projectDirs);

  const projects = projectDirs.map((relDir) => {
    const absDir = projectAbsolutePath(absRoot, relDir);
    const facts = dirFacts.get(relDir);
    const files = [];
    // lowercase id -> canonical SPDX id, so case-insensitive comparison
    // still reports the canonical form in findings and tables.
    const detectedById = new Map();

    for (const name of facts.licenseFiles) {
      const raw = readTextFile(join(absDir, name), MAX_LICENSE_BYTES);
      const result = raw === null
        ? { status: 'ambiguous', id: null, confidence: 0, topCandidates: [] }
        : detectFromText(raw);
      if (result.status === 'detected') detectedById.set(result.id.toLowerCase(), result.id);
      files.push({ file: name, source: 'license-file', ...result });
    }
    for (const name of facts.noticeFiles) {
      files.push({ file: name, source: 'notice-file', status: 'notice', id: null, confidence: null, topCandidates: [] });
    }

    const spdxHeaders = [];
    for (const relFile of sourcesByProject.get(relDir) ?? []) {
      const raw = readTextFile(join(absRoot, relFile), MAX_SOURCE_BYTES);
      if (raw === null) continue;
      const ids = detectFromHeaders(raw);
      if (ids.length) spdxHeaders.push({ file: projectRelFile(relDir, relFile), ids });
    }

    let packageJson = null;
    if (facts.hasPackageJson) {
      packageJson = { file: 'package.json', license: null, readable: true };
      try {
        const parsed = JSON.parse(readFileSync(join(absDir, 'package.json'), 'utf8'));
        packageJson.license = typeof parsed.license === 'string' ? parsed.license : null;
      } catch {
        packageJson.readable = false;
      }
    }

    return {
      path: relDir,
      absolutePath: absDir,
      files,
      spdxHeaders,
      packageJson,
      hasNotice: facts.noticeFiles.length > 0,
      detectedIds: [...detectedById.values()],
    };
  });

  return { root: absRoot, relativeRoot: relative('.', absRoot) || '.', projects, findings: [] };
}
