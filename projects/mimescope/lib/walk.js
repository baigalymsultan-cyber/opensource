/**
 * mimescope — recursive file walker for --all.
 */

import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const SKIP_DIRS = new Set(['.git']);

/** Relative POSIX paths of all regular files under `root` (`.git` skipped), sorted for deterministic output. */
export function walkFiles(root) {
  const out = [];
  visit(root, '');
  return out.sort();

  function visit(absDir, relDir) {
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return; // unreadable subtree: skip
    }
    for (const entry of entries) {
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(join(absDir, entry.name), rel);
      } else if (entry.isFile()) {
        out.push(rel);
      }
    }
  }
}
