/*
 * app-core.js — pure conversion logic for Converthut.
 * No DOM, no I/O. Parsers: JSON, NDJSON, CSV, TSV, YAML (subset).
 * Serializers: JSON, NDJSON, CSV, TSV, Markdown table.
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.AppCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Row normalisation ----------

  /** Flatten a nested object into dotted keys; arrays of primitives join with '|'. */
  function flattenRow(value, prefix, out) {
    prefix = prefix || '';
    out = out || {};
    if (Array.isArray(value)) {
      if (value.every(function (v) { return v === null || typeof v !== 'object'; })) {
        out[prefix || '(root)'] = value.map(function (v) {
          return v === null ? '' : String(v);
        }).join('|');
      } else {
        for (var i = 0; i < value.length; i++) {
          flattenRow(value[i], prefix ? prefix + '.' + i : String(i), out);
        }
      }
      return out;
    }
    if (value !== null && typeof value === 'object') {
      var keys = Object.keys(value);
      if (keys.length === 0) {
        out[prefix || '(root)'] = '';
        return out;
      }
      for (var j = 0; j < keys.length; j++) {
        var k = keys[j];
        var key = prefix ? prefix + '.' + k : k;
        var v = value[k];
        if (v !== null && typeof v === 'object') {
          flattenRow(v, key, out);
        } else {
          out[key] = v;
        }
      }
      return out;
    }
    out[prefix || '(root)'] = value;
    return out;
  }

  /** Convert arbitrary input (array, single object, scalar) into rows + columns. */
  function toRows(data) {
    var items;
    if (Array.isArray(data)) {
      items = data;
    } else if (data !== null && typeof data === 'object') {
      items = [data];
    } else {
      items = [data];
    }
    var flatRows = items.map(function (item) {
      return flattenRow(item, '', {});
    });
    var colSet = [];
    var seen = {};
    flatRows.forEach(function (row) {
      Object.keys(row).forEach(function (k) {
        if (!seen[k]) { seen[k] = true; colSet.push(k); }
      });
    });
    if (colSet.length === 0) colSet = ['(root)'];
    return { columns: colSet, rows: flatRows };
  }

  // ---------- Parsers ----------

  function parseJSON(text) {
    return JSON.parse(text);
  }

  function parseNDJSON(text) {
    var out = [];
    var lines = text.split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line === '') continue;
      try {
        out.push(JSON.parse(line));
      } catch (e) {
        throw new Error('NDJSON: invalid JSON on line ' + (i + 1) + ': ' + e.message);
      }
    }
    return out;
  }

  // RFC 4180 CSV parser: handles quoted fields, embedded commas/newlines/quotes.
  function parseDelimited(text, delimiter) {
    // Strip a UTF-8 BOM: Excel-exported CSV/TSV starts with \uFEFF, and
    // without this the first header name would carry an invisible prefix.
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var i = 0;
    var n = text.length;
    while (i < n) {
      var c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"' && field === '') { inQuotes = true; i++; continue; }
      if (c === delimiter) { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
    // Drop fully-empty trailing lines
    while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
      rows.pop();
    }
    if (rows.length === 0) return [];
    var header = rows[0];
    var result = [];
    for (var r = 1; r < rows.length; r++) {
      var obj = {};
      for (var col = 0; col < header.length; col++) {
        obj[header[col] === '' ? '(col' + col + ')' : header[col]] = rows[r][col] !== undefined ? rows[r][col] : '';
      }
      result.push(obj);
    }
    return result;
  }

  function parseCSV(text) { return parseDelimited(text, ','); }
  function parseTSV(text) { return parseDelimited(text, '\t'); }

  /*
   * Minimal YAML subset parser. Supports:
   *  - nested mappings and sequences via 2-space indentation
   *  - sequences indented under the key or at the key's own indent (zero-indent style)
   *  - scalars: strings (unquoted, 'single', "double"), numbers, true/false/null
   *  - inline flow: [a, b], {k: v}
   *  - line comments (stripped only outside quotes; '#' inside quoted values is data)
   *  - block scalars are NOT supported; anchors, multi-doc, tabs in indentation are NOT supported.
   */

  // Strips a '#' comment only outside quotes: '#' inside '...' or "..." is data,
  // and a '#' starting a comment must begin the line or follow whitespace.
  function stripYAMLComment(raw) {
    var out = '';
    var quote = null;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (quote) {
        out += c;
        if (quote === '"' && c === '\\') { out += raw[i + 1] || ''; i++; }
        else if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'") { quote = c; out += c; continue; }
      if (c === '#' && (i === 0 || raw[i - 1] === ' ' || raw[i - 1] === '\t')) break;
      out += c;
    }
    return out;
  }
  /** True when the whole line is one quoted scalar ("5", 'a: b'): the closing
   *  quote is the last character. Doubled '' inside single quotes and \ inside
   *  double quotes are skipped so embedded quotes do not end the scan early. */
  function wholeLineQuoted(s) {
    var q = s[0];
    if (q !== '"' && q !== "'") return false;
    for (var i = 1; i < s.length; i++) {
      if (q === '"' && s[i] === '\\') { i++; continue; }
      if (s[i] === q) {
        if (q === "'" && s[i + 1] === "'") { i++; continue; }
        return i === s.length - 1;
      }
    }
    return false;
  }

  function parseYAML(text) {
    var lines = [];
    text.split(/\r?\n/).forEach(function (raw) {
      var noComment = stripYAMLComment(raw);
      if (noComment.trim() === '') return;
      if (/^\t/.test(noComment)) throw new Error('YAML: tabs are not allowed in indentation');
      lines.push({ indent: noComment.match(/^ */)[0].length, text: noComment.trim() });
    });

    var pos = { i: 0 };

    function parseScalar(s) {
      s = s.trim();
      if (s === '' || s === '~') return null;
      if (s === 'true') return true;
      if (s === 'false') return false;
      if (s === 'null') return null;
      if ((s[0] === '"' && s[s.length - 1] === '"') || (s[0] === "'" && s[s.length - 1] === "'")) {
        var inner = s.slice(1, -1);
        if (s[0] === '"') return inner.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        return inner.replace(/''/g, "'");
      }
      if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) return Number(s);
      if (s[0] === '[' && s[s.length - 1] === ']') {
        var innerArr = s.slice(1, -1).trim();
        if (innerArr === '') return [];
        return splitFlow(innerArr).map(parseScalar);
      }
      if (s[0] === '{' && s[s.length - 1] === '}') {
        var obj = {};
        var innerObj = s.slice(1, -1).trim();
        if (innerObj === '') return obj;
        splitFlow(innerObj).forEach(function (pair) {
          var ci = pair.indexOf(':');
          if (ci === -1) throw new Error('YAML: bad flow mapping entry: ' + pair);
          obj[parseScalar(pair.slice(0, ci))] = parseScalar(pair.slice(ci + 1));
        });
        return obj;
      }
      return s; // plain string
    }

    function splitFlow(s) {
      var parts = [];
      var depth = 0;
      var cur = '';
      var quote = null;
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (quote) { cur += c; if (c === quote) quote = null; continue; }
        if (c === '"' || c === "'") { quote = c; cur += c; continue; }
        if (c === '[' || c === '{') { depth++; cur += c; continue; }
        if (c === ']' || c === '}') { depth--; cur += c; continue; }
        if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
        cur += c;
      }
      if (cur.trim() !== '') parts.push(cur.trim());
      return parts;
    }

    function parseBlock(indent) {
      if (pos.i >= lines.length) return null;
      var first = lines[pos.i];
      if (first.indent < indent) return null;
      if (first.text[0] === '-') return parseSequence(first.indent);
      return parseMapping(first.indent);
    }

    function parseMapping(indent) {
      var obj = {};
      while (pos.i < lines.length) {
        var line = lines[pos.i];
        if (line.indent < indent) break;
        if (line.indent > indent) throw new Error('YAML: unexpected indentation at "' + line.text + '"');
        var m = line.text.match(/^("([^"]*)"|'([^']*)'|[^:]+):(?:\s+(.*))?$/);
        if (!m) throw new Error('YAML: cannot parse mapping line: ' + line.text);
        var key = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : m[1]);
        // A key the quoted alternative could not match (it contains '' or a
        // leading quote) lands here as a raw quoted string: unwrap it the
        // same way parseScalar does, so the roundtrip keeps the original key.
        if (key.length > 1 && key[0] === "'" && key[key.length - 1] === "'") {
          key = key.slice(1, -1).replace(/''/g, "'");
        }
        var value = m[4];
        pos.i++;
        if (value === undefined || value === '') {
          var next = lines[pos.i];
          // Zero-indent style: a sequence may sit at the key's own indent.
          if (next && next.indent === indent && next.text[0] === '-') {
            obj[key] = parseSequence(indent);
          } else {
            obj[key] = parseBlock(indent + 1);
          }
        } else {
          obj[key] = parseScalar(value);
        }
      }
      return obj;
    }

    function parseSequence(indent) {
      var arr = [];
      while (pos.i < lines.length) {
        var line = lines[pos.i];
        if (line.indent < indent || line.text[0] !== '-') break;
        if (line.indent > indent) throw new Error('YAML: unexpected indentation at "' + line.text + '"');
        var item = line.text.slice(1).trim();
        pos.i++;
        if (item === '') {
          arr.push(parseBlock(indent + 1));
        } else {
          var im = item.match(/^("([^"]*)"|'([^']*)'|[^:]+):(?:\s+(.*))?$/);
          if (im && item.indexOf(':') !== -1 && !wholeLineQuoted(item)) {
            // inline mapping start: "- key: value" — re-inject as a mapping at indent+2
            lines.splice(pos.i, 0, { indent: indent + 2, text: item });
            arr.push(parseMapping(indent + 2));
          } else {
            arr.push(parseScalar(item));
          }
        }
      }
      return arr;
    }

    // Root-level scalar: the serializer emits one for scalar inputs, and a
    // bare (or fully quoted) single line is valid YAML — read it back as a
    // scalar instead of failing on mapping rules.
    if (lines.length === 1 && lines[0].text[0] !== '-' &&
        (lines[0].text.indexOf(':') === -1 || wholeLineQuoted(lines[0].text))) {
      return parseScalar(lines[0].text);
    }

    var result = parseBlock(0);
    if (pos.i < lines.length) throw new Error('YAML: could not parse line: "' + lines[pos.i].text + '"');
    return result;
  }

  // ---------- YAML serializer (subset, mirrors the parser above) ----------

  /** Strings that would be misread as another type or break block structure
   *  need single quotes; the parser unescapes '' back to '. Multi-line
   *  strings cannot be represented in the block subset at all. The boolean
   *  set follows YAML 1.1 (y/yes/n/no/on/off, any case): other YAML parsers
   *  coerce them, so they must never travel as plain scalars. */
  function needsYAMLQuote(s) {
    return s === '' ||
      s === '~' ||
      /^(y|yes|n|no|on|off|true|false|null)$/i.test(s) ||
      /^[-?:,[\]{}#&*!|>'"%@`\s]/.test(s) ||
      /[\s]$/.test(s) ||
      s.indexOf(': ') !== -1 || s.slice(-1) === ':' ||
      s.indexOf(' #') !== -1 ||
      /^[-+]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s);
  }

  function yamlScalar(value) {
    if (value === null || value === undefined) return 'null';
    if (typeof value === 'boolean' || typeof value === 'number') return String(value);
    var s = String(value);
    if (s.indexOf('\n') !== -1 || s.indexOf('\r') !== -1) {
      throw new Error('YAML: multi-line strings are not supported by the YAML subset');
    }
    if (needsYAMLQuote(s)) return "'" + s.replace(/'/g, "''") + "'";
    return s;
  }

  function serializeYAMLValue(data, indent, out) {
    var pad = new Array(indent + 1).join(' ');
    if (Array.isArray(data)) {
      data.forEach(function (item) {
        if (item !== null && typeof item === 'object') {
          // An empty collection must land inline after the dash: a bare "-"
          // parses back as null, silently corrupting the roundtrip.
          var isEmpty = Array.isArray(item) ? item.length === 0 : Object.keys(item).length === 0;
          if (isEmpty) {
            out.push(pad + '- ' + (Array.isArray(item) ? '[]' : '{}'));
            return;
          }
          // Render nested collections starting on the dash line ("- key: v").
          var probe = [];
          serializeYAMLValue(item, indent + 2, probe);
          var first = probe[0] || '';
          var rest = probe.slice(1);
          if (first.slice(indent + 2).indexOf(':') !== -1 && !/^\s*-\s/.test(first.slice(indent + 2))) {
            out.push(pad + '- ' + first.slice(indent + 2));
          } else {
            // Nested sequence: the dash stands alone and the child's first
            // line follows at indent+2 — dropping it here was the silent
            // data-loss bug ([[1,2],[3]] roundtripped as [[2],null]).
            out.push(pad + '-');
            out.push(first);
          }
          for (var r = 0; r < rest.length; r++) out.push(rest[r]);
        } else {
          out.push(pad + '- ' + yamlScalar(item));
        }
      });
      return;
    }
    if (data !== null && typeof data === 'object') {
      var keys = Object.keys(data);
      if (keys.length === 0) { out.push(pad + '{}'); return; }
      keys.forEach(function (k) {
        var key = needsYAMLQuote(k) ? "'" + k.replace(/'/g, "''") + "'" : k;
        var v = data[k];
        if (v !== null && typeof v === 'object') {
          if (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0) {
            out.push(pad + key + ': ' + (Array.isArray(v) ? '[]' : '{}'));
          } else {
            out.push(pad + key + ':');
            serializeYAMLValue(v, indent + 2, out);
          }
        } else {
          out.push(pad + key + ': ' + yamlScalar(v));
        }
      });
      return;
    }
    out.push(pad + yamlScalar(data));
  }

  /** Emit the YAML subset the parser above understands. Scalars, nested
   *  mappings/sequences via 2-space indentation; no anchors, no multi-doc,
   *  no block scalars (same limits as the parser). */
  function serializeYAML(data) {
    var out = [];
    serializeYAMLValue(data, 0, out);
    return out.join('\n') + '\n';
  }

  function detectFormat(text) {
    var t = text.trim();
    if (t === '') return 'json';
    if (t[0] === '{' || t[0] === '[') {
      // Could be JSON or NDJSON of objects
      var lines = t.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
      if (lines.length > 1 && lines.every(function (l) { return l.trim()[0] === '{' && l.trim()[l.trim().length - 1] === '}'; })) {
        try { JSON.parse(lines[0]); return 'ndjson'; } catch (e) { /* fall through */ }
      }
      return 'json';
    }
    if (t[0] === '-' || /:/.test(t.split(/\r?\n/)[0])) return 'yaml';
    if (t.indexOf('\t') !== -1) return 'tsv';
    return 'csv';
  }

  function parseInput(text, format) {
    switch (format) {
      case 'json': return parseJSON(text);
      case 'ndjson': return parseNDJSON(text);
      case 'csv': return parseCSV(text);
      case 'tsv': return parseTSV(text);
      case 'yaml': return parseYAML(text);
      default: throw new Error('Unknown format: ' + format);
    }
  }

  // ---------- Serializers ----------

  function csvEscape(value, delimiter) {
    var s = value === null || value === undefined ? '' : String(value);
    var d = delimiter || ',';
    if (s.indexOf('"') !== -1 || s.indexOf(d) !== -1 || s.indexOf('\n') !== -1 || s.indexOf('\r') !== -1) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function serializeDelimited(rows, columns, delimiter) {
    var d = delimiter || ',';
    var out = [columns.map(function (c) { return csvEscape(c, d); }).join(d)];
    rows.forEach(function (row) {
      out.push(columns.map(function (c) { return csvEscape(row[c], d); }).join(d));
    });
    return out.join('\n');
  }

  function serializeJSON(data) {
    return JSON.stringify(data, null, 2);
  }

  function serializeNDJSON(data) {
    var items = Array.isArray(data) ? data : [data];
    return items.map(function (item) { return JSON.stringify(item); }).join('\n');
  }

  function serializeMarkdown(rows, columns) {
    var header = '| ' + columns.join(' | ') + ' |';
    var sep = '| ' + columns.map(function () { return '---'; }).join(' | ') + ' |';
    var body = rows.map(function (row) {
      return '| ' + columns.map(function (c) {
        var v = row[c];
        var s = v === null || v === undefined ? '' : String(v);
        return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      }).join(' | ') + ' |';
    });
    return [header, sep].concat(body).join('\n');
  }

  function convert(text, inputFormat, outputFormat) {
    var data = parseInput(text, inputFormat);
    switch (outputFormat) {
      case 'json': return serializeJSON(data);
      case 'ndjson': return serializeNDJSON(data);
      case 'yaml': return serializeYAML(data);
      case 'csv': case 'tsv': {
        var r = toRows(data);
        return serializeDelimited(r.rows, r.columns, outputFormat === 'csv' ? ',' : '\t');
      }
      case 'markdown': {
        var m = toRows(data);
        return serializeMarkdown(m.rows, m.columns);
      }
      default: throw new Error('Unknown output format: ' + outputFormat);
    }
  }

  return {
    flattenRow: flattenRow,
    toRows: toRows,
    parseJSON: parseJSON,
    parseNDJSON: parseNDJSON,
    parseCSV: parseCSV,
    parseTSV: parseTSV,
    parseYAML: parseYAML,
    serializeYAML: serializeYAML,
    detectFormat: detectFormat,
    parseInput: parseInput,
    csvEscape: csvEscape,
    serializeJSON: serializeJSON,
    serializeNDJSON: serializeNDJSON,
    serializeMarkdown: serializeMarkdown,
    serializeDelimited: serializeDelimited,
    convert: convert
  };
});
