/**
 * tododebt — git blame age.
 *
 * Age comes from `git blame --porcelain`: one invocation per file, parsed
 * into per-line ages in days. Outside a git repository (or with git missing)
 * the audit runs in no-age mode: age rules are skipped and --json reports
 * ageAvailable: false.
 */

import { execFile } from 'node:child_process';

function runGit(args, cwd) {
  return new Promise((resolvePromise) => {
    execFile('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      resolvePromise(err ? null : stdout);
    });
  });
}

export async function gitAvailable(root) {
  const out = await runGit(['rev-parse', '--is-inside-work-tree'], root);
  return out !== null && out.trim() === 'true';
}

// Uncommitted lines carry the zero oid and "Not Committed Yet" as author.
const ZERO_OID = '0'.repeat(40);

/**
 * Per-line commit ages for one file, in days relative to `now`.
 * Uncommitted lines report null. Returns null when blame fails
 * (untracked file, no git, not a work tree).
 */
export async function blameAges(root, relPath, now = Date.now()) {
  const raw = await runGit(['blame', '--porcelain', '--', relPath], root);
  if (raw === null) return null;

  const ages = []; // index 0 → line 1
  const commitTime = new Map(); // oid → epoch ms
  let oid = null;
  let currentMs = null;

  for (const line of raw.split('\n')) {
    if (line === '') continue;
    if (line.startsWith('\t')) {
      // Content line — the age we've accumulated for this entry applies.
      ages.push(oid === ZERO_OID ? null : currentMs);
      continue;
    }
    const header = /^([0-9a-f]{40}) \d+ \d+ \d+/.exec(line);
    if (header) {
      oid = header[1];
      currentMs = commitTime.get(oid) ?? null;
      continue;
    }
    const authorTime = /^author-time (-?\d+)/.exec(line);
    if (authorTime && oid !== null) {
      currentMs = Number(authorTime[1]) * 1000;
      commitTime.set(oid, currentMs);
    }
  }
  return ages.map((ms) => (ms === null ? null : Math.max(0, (now - ms) / 86_400_000)));
}
