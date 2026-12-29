/**
 * gitnope — working-tree walker.
 * Returns relative POSIX paths for files and directories, skipping `.git`,
 * sorted by path for deterministic findings order. Symlinks (to files or
 * directories) are collected separately: the walker never follows them, but
 * their paths still count toward pattern liveness so a pattern that matches
 * only a symlink is not reported as dead.
 */

import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const SKIP_DIRS = new Set(['.git']);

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
      if (entry.isSymbolicLink()) {
        // Never followed, but the path itself is real enough for matching.
        out.push({ path: rel, isDir: false, isSymlink: true });
      } else if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        out.push({ path: rel, isDir: true });
        visit(join(absDir, entry.name), rel);
      } else if (entry.isFile()) {
        out.push({ path: rel, isDir: false });
      }
    }
  }
}
