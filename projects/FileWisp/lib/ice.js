// FileWisp — optional ICE-server (STUN/TURN) configuration.
//
// Self-hosters can point both browsers at their own STUN/TURN servers by
// appending a query parameter to the page URL:
//
//   ?ice=%5B%7B%22urls%22%3A%22turn%3Aturn.example.com%3A3478%22%2C%22username%22%3A%22u%22%2C%22credential%22%3A%22p%22%7D%5D
//
// i.e. `ice` is URL-encoded JSON of an RTCIceServer array. Without the
// parameter FileWisp uses the PeerJS defaults (public STUN) — the feature is
// off by default and pulls in no external dependencies. The parser is strict:
// anything malformed is rejected rather than partially applied.

// Bounds keep a hostile query string from doing anything expensive.
const MAX_JSON_LENGTH = 4096;
const MAX_SERVERS = 8;
const MAX_URLS_PER_SERVER = 4;
// ICE URI form: scheme + authority (`stun:host[:port]`, `turn:host[:port]?transport=tcp`).
// new URL() cannot be used here: for non-special schemes it puts everything
// after `stun:`/`turn:` into the opaque path and reports an empty hostname.
const ICE_URL_RE = /^(stun|turn|turns):(\/\/)?[a-z0-9._~%-]+(:\d{1,5})?([/?]\S*)?$/i;

function asUrlList(urls) {
  const list = Array.isArray(urls) ? urls : [urls];
  if (list.length === 0 || list.length > MAX_URLS_PER_SERVER) return null;
  const out = [];
  for (const u of list) {
    if (typeof u !== 'string' || u.length === 0 || u.length > 255) return null;
    if (!ICE_URL_RE.test(u)) return null;
    out.push(u);
  }
  return out;
}

/**
 * Parse an `ice` query-parameter value into an RTCIceServer array.
 * Accepts either a JSON array of {urls, username?, credential?} objects
 * or a JSON array of plain URL strings (STUN shorthand).
 * @param value {string|null} raw (still URL-encoded) parameter value
 * @returns {Array} validated RTCIceServer objects (empty when value is absent)
 * @throws {Error} with a clear message when the value is malformed
 */
export function parseIceConfig(value) {
  if (value == null || value === '') return [];
  if (typeof value !== 'string') throw new Error('ice config must be a string');
  let decoded;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    try {
      decoded = value; // tolerate values the browser already decoded
    } catch {
      throw new Error('ice config: undecodable parameter');
    }
  }
  if (decoded.length > MAX_JSON_LENGTH) {
    throw new Error('ice config too large');
  }
  let raw;
  try {
    raw = JSON.parse(decoded);
  } catch {
    throw new Error('ice config is not valid JSON');
  }
  if (!Array.isArray(raw)) {
    throw new Error('ice config must be a JSON array');
  }
  if (raw.length > MAX_SERVERS) {
    throw new Error(`ice config: too many servers (max ${MAX_SERVERS})`);
  }
  const servers = raw.map((entry, i) => {
    const invalid = `ice config: server #${i} has invalid urls (expected stun:/turn:/turns:)`;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const urls = asUrlList(entry.urls);
      if (!urls) throw new Error(invalid);
      if (entry.username !== undefined && typeof entry.username !== 'string') {
        throw new Error(`ice config: server #${i} username must be a string`);
      }
      if (entry.credential !== undefined && typeof entry.credential !== 'string') {
        throw new Error(`ice config: server #${i} credential must be a string`);
      }
      const server = { urls };
      if (entry.username !== undefined) server.username = entry.username;
      if (entry.credential !== undefined) server.credential = entry.credential;
      return server;
    }
    const urls = typeof entry === 'string' ? asUrlList(entry) : null;
    if (!urls) throw new Error(invalid);
    return { urls }; // shorthand: a bare STUN/TURN URL
  });
  return servers;
}

/** Read the `ice` parameter from a URL string. Returns null when absent. */
export function iceParamFromSearch(search) {
  const params = new URLSearchParams(search);
  const v = params.get('ice');
  return v === null ? null : v;
}
