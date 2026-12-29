/**
 * tododebt — minimal glob matching for --ignore patterns.
 *
 * Supports `*` (within a path segment), `**` (across segments), `?` (one
 * non-separator character). A pattern without `/` also matches any basename,
 * so `*.log` ignores logs at any depth. A trailing `/` turns the pattern into
 * a directory prefix: `dist/` ignores everything under dist.
 */

export function globToRegExp(pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    throw new Error(`invalid --ignore pattern: ${JSON.stringify(pattern)}`);
  }
  if (pattern.startsWith('!')) {
    // A negation pattern would otherwise compile to a literal that matches
    // nothing — silently ignoring the caller's intent. Refuse loudly.
    throw new Error(`negative --ignore patterns ('!…') are not supported: ${pattern}`);
  }
  let body = pattern;
  const prefix = body.endsWith('/');
  if (prefix) body = body.slice(0, -1);

  let re = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '*') {
      if (body[i + 1] === '*') {
        if (body[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }

  if (prefix) return new RegExp(`^${re}/.+`); // directory: only paths below it
  // Pattern without a slash: match the basename at any depth too.
  const base = body.includes('/') ? '' : '(?:.*/)?';
  return new RegExp(`^${base}${re}$`);
}

export function compileIgnores(patterns) {
  return patterns.map(globToRegExp);
}

export function isIgnored(path, regexps) {
  return regexps.some((r) => r.test(path));
}
