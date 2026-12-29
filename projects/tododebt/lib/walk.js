/**
 * tododebt — working-tree walker and target collection.
 *
 * Skips `.git`, `node_modules`, `dist` outright. Files larger than 1 MiB or
 * containing a NUL byte in the first 8 KiB are treated as binary. Only
 * known-text extensions are scanned.
 */

import { readdirSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';

export const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);
export const BINARY_SIZE_LIMIT = 1024 * 1024; // 1 MiB
export const NUL_PROBE_BYTES = 8192;

export const SCANNABLE_EXTS = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'json', 'css', 'scss', 'less',
  'html', 'htm', 'xml', 'svg', 'vue', 'svelte', 'md', 'markdown', 'txt',
  'sh', 'bash', 'zsh', 'py', 'rb', 'go', 'rs', 'java', 'c', 'h', 'cpp',
  'hpp', 'cs', 'swift', 'kt', 'php', 'sql', 'lua', 'hs', 'yml', 'yaml',
  'toml', 'ini', 'env', 'conf', 'cfg', 'pl', 'r', 'dart', 'scala',
]);

export function walkTree(root) {
  const out = [];
  visit(root, '');
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  function visit(absDir, relDir) {
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return; // unreadable subtree: skip, don't fail the whole audit
    }
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(join(absDir, entry.name), rel);
      } else if (entry.isFile()) {
        out.push({ path: rel, abs: join(absDir, entry.name) });
      }
    }
  }
}

function extOf(path) {
  return path.includes('.') ? path.slice(path.lastIndexOf('.') + 1).toLowerCase() : '';
}

export function isBinaryFile(absPath, size) {
  if (size > BINARY_SIZE_LIMIT) return true;
  let fd;
  try {
    fd = openSync(absPath, 'r');
    const buf = Buffer.alloc(Math.min(NUL_PROBE_BYTES, size));
    const read = readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, read).includes(0);
  } catch {
    return true; // unreadable probe: let the later full read report it
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/**
 * Scannable files under root, with user-ignore globs applied.
 * Skipped-for-a-reason entries are appended to `notes` (never thrown).
 */
export function collectTargets(root, ignoreRegexps, notes = []) {
  const targets = [];
  for (const entry of walkTree(root)) {
    if (!SCANNABLE_EXTS.has(extOf(entry.path))) continue;
    if (ignoreRegexps.some((r) => r.test(entry.path))) continue;
    let size;
    try {
      size = statSync(entry.abs).size;
    } catch {
      notes.push(`could not stat: ${entry.path}`);
      continue;
    }
    if (isBinaryFile(entry.abs, size)) continue;
    targets.push(entry);
  }
  return targets;
}
