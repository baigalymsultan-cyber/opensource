'use strict';
const test = require('node:test');
const assert = require('node:assert');
const AppCore = require('../app-core.js');

test('csvEscape quotes fields containing commas', () => {
  assert.strictEqual(AppCore.csvEscape('a,b'), '"a,b"');
});

test('csvEscape doubles embedded quotes', () => {
  assert.strictEqual(AppCore.csvEscape('say "hi"'), '"say ""hi"""');
});

test('csvEscape quotes fields with newlines', () => {
  assert.strictEqual(AppCore.csvEscape('line1\nline2'), '"line1\nline2"');
});

test('csvEscape leaves plain values untouched', () => {
  assert.strictEqual(AppCore.csvEscape('plain'), 'plain');
});

test('csv round-trips quoted values', () => {
  const csv = AppCore.serializeDelimited([{ name: 'Ada, "Lovelace"', note: 'multi\nline' }], ['name', 'note'], ',');
  const parsed = AppCore.parseCSV(csv);
  assert.deepStrictEqual(parsed, [{ name: 'Ada, "Lovelace"', note: 'multi\nline' }]);
});

test('parseNDJSON skips blank lines', () => {
  const parsed = AppCore.parseNDJSON('{"a":1}\n\n{"a":2}\n');
  assert.deepStrictEqual(parsed, [{ a: 1 }, { a: 2 }]);
});

test('parseNDJSON reports the offending line number', () => {
  assert.throws(() => AppCore.parseNDJSON('{"a":1}\n{broken}'), /line 2/);
});

test('parseNDJSON returns empty array for blank input', () => {
  assert.deepStrictEqual(AppCore.parseNDJSON('\n\n'), []);
});

test('parseYAML handles nested mappings, sequences and scalars', () => {
  const yaml = [
    'name: app',
    'version: 2',
    'enabled: true',
    'server:',
    '  host: localhost',
    '  port: 8080',
    'tags:',
    '  - red',
    '  - blue',
    'none: null'
  ].join('\n');
  assert.deepStrictEqual(AppCore.parseYAML(yaml), {
    name: 'app', version: 2, enabled: true,
    server: { host: 'localhost', port: 8080 },
    tags: ['red', 'blue'],
    none: null
  });
});

test('parseYAML handles inline flow collections and quoted strings', () => {
  const parsed = AppCore.parseYAML('list: [1, two, 3]\nmap: {k: v, n: 10}\nquote: "a: b"\nsingle: \'it\'\'s\'');
  assert.deepStrictEqual(parsed, {
    list: [1, 'two', 3],
    map: { k: 'v', n: 10 },
    quote: 'a: b',
    single: "it's"
  });
});

test('parseYAML rejects tab indentation', () => {
  assert.throws(() => AppCore.parseYAML('a:\n\tb: 1'), /tabs/);
});

test('parseYAML keeps # inside quoted values, strips real comments', () => {
  assert.deepStrictEqual(AppCore.parseYAML('a: "hash # inside"'), { a: 'hash # inside' });
  assert.deepStrictEqual(AppCore.parseYAML("note: 'cost #5'"), { note: 'cost #5' });
  assert.deepStrictEqual(AppCore.parseYAML('a: 1 # note'), { a: 1 });
  assert.deepStrictEqual(AppCore.parseYAML('# top\nkey: val # tail'), { key: 'val' });
  assert.deepStrictEqual(AppCore.parseYAML('esc: "quote \\" then # not comment"'), { esc: 'quote " then # not comment' });
});

test('parseYAML supports zero-indent sequences under a key', () => {
  assert.deepStrictEqual(AppCore.parseYAML('attendees:\n- Ada\n- Alan'), { attendees: ['Ada', 'Alan'] });
  assert.deepStrictEqual(AppCore.parseYAML('attendees:\n- Ada\n- Alan\ncount: 2'), { attendees: ['Ada', 'Alan'], count: 2 });
});

test('flattenRow flattens nested objects with dot notation', () => {
  assert.deepStrictEqual(AppCore.flattenRow({ a: { b: { c: 1 } } }, '', {}), { 'a.b.c': 1 });
});

test('flattenRow joins arrays of primitives with a pipe', () => {
  assert.deepStrictEqual(AppCore.flattenRow({ tags: ['x', 'y'], d: [1, 2] }, '', {}), { tags: 'x|y', d: '1|2' });
});

test('flattenRow expands arrays of objects into indexed keys', () => {
  const out = AppCore.flattenRow({ items: [{ id: 1 }, { id: 2 }] }, '', {});
  assert.deepStrictEqual(out, { 'items.0.id': 1, 'items.1.id': 2 });
});

test('toRows unions columns across rows', () => {
  const r = AppCore.toRows([{ a: 1 }, { b: 2 }]);
  assert.deepStrictEqual(r.columns, ['a', 'b']);
  assert.strictEqual(r.rows[1].b, 2);
});

test('convert JSON to NDJSON', () => {
  const out = AppCore.convert('[{"id":1},{"id":2}]', 'json', 'ndjson');
  assert.strictEqual(out, '{"id":1}\n{"id":2}');
});

test('convert NDJSON to JSON', () => {
  const out = AppCore.convert('{"id":1}\n{"id":2}', 'ndjson', 'json');
  assert.deepStrictEqual(JSON.parse(out), [{ id: 1 }, { id: 2 }]);
});

test('convert nested JSON to CSV flattens with dots and pipes', () => {
  const out = AppCore.convert('[{"user":{"name":"Ada","tags":["dev","ops"]}}]', 'json', 'csv');
  assert.strictEqual(out, 'user.name,user.tags\nAda,dev|ops');
});

test('convert TSV to JSON', () => {
  const out = AppCore.convert('id\tname\n1\tAda', 'tsv', 'json');
  assert.deepStrictEqual(JSON.parse(out), [{ id: '1', name: 'Ada' }]);
});

test('convert JSON to Markdown table escapes pipes', () => {
  const out = AppCore.convert('[{"a":"x|y","b":2}]', 'json', 'markdown');
  assert.ok(out.includes('x\\|y'));
  assert.ok(out.startsWith('| a | b |'));
});

test('convert YAML to JSON', () => {
  const out = AppCore.convert('name: app\ncount: 3', 'yaml', 'json');
  assert.deepStrictEqual(JSON.parse(out), { name: 'app', count: 3 });
});

test('detectFormat distinguishes JSON, NDJSON, YAML, TSV, CSV', () => {
  assert.strictEqual(AppCore.detectFormat('{"a":1}'), 'json');
  assert.strictEqual(AppCore.detectFormat('{"a":1}\n{"a":2}'), 'ndjson');
  assert.strictEqual(AppCore.detectFormat('a: 1\nb: 2'), 'yaml');
  assert.strictEqual(AppCore.detectFormat('a\tb\n1\t2'), 'tsv');
  assert.strictEqual(AppCore.detectFormat('a,b\n1,2'), 'csv');
});

// ---- YAML roundtrip: parse → serializeYAML → parse must be identity ----

test('YAML roundtrip: parse(serialize(parse(src))) is identity for a nested subset', () => {
  const yaml = [
    'name: app',
    'version: 2',
    'enabled: true',
    'ratio: 2.5',
    'none: null',
    'server:',
    '  host: localhost',
    '  port: 8080',
    'tags:',
    '  - red',
    '  - blue',
    'quoted: "a: b"',
    'empty: \'\''
  ].join('\n');
  const once = AppCore.parseYAML(yaml);
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(once)), once,
    'serialize output re-parses to the same value');
});

test('YAML roundtrip: array of objects survives', () => {
  const data = [
    { id: 1, name: 'Ada', active: true, note: null },
    { id: 2, name: 'Alan', active: false, note: 'co­worker' },
  ];
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data);
});

test('YAML roundtrip: strings that look like numbers or keywords are quoted', () => {
  const data = { version: '2', flag: 'true', name: 'null', empty: '', lead: '-dash' };
  const round = AppCore.parseYAML(AppCore.serializeYAML(data));
  assert.deepStrictEqual(round, { version: '2', flag: 'true', name: 'null', empty: '', lead: '-dash' });
  // The serializer must have quoted them, or the parser would coerce.
  assert.match(AppCore.serializeYAML(data), /'2'/);
  assert.match(AppCore.serializeYAML(data), /'true'/);
});

test('YAML roundtrip: single quotes and colons inside values survive', () => {
  const data = { msg: "it's", pair: 'a: b' };
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data);
});

test('serializeYAML rejects multi-line strings instead of emitting broken YAML', () => {
  assert.throws(() => AppCore.serializeYAML({ text: 'line1\nline2' }), /multi-line/);
});

// Regression: a bare "-" dash line parses back as null, so empty collections
// inside arrays were silently corrupted on the roundtrip ([{}] → [null]).
test('YAML roundtrip: empty collections inside arrays survive', () => {
  for (const data of [[{}], [[], {}], { a: {} }, [{}, []]]) {
    assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data, JSON.stringify(data));
  }
  // Inline after the dash, never a bare dash line.
  assert.match(AppCore.serializeYAML([{}]), /- \{\}/);
  assert.match(AppCore.serializeYAML([[], {}]), /- \[\]/);
});

// The serializer emits a bare scalar for scalar inputs; the parser reads it
// back instead of failing on mapping rules.
test('YAML roundtrip: top-level scalars read back through the own parser', () => {
  assert.strictEqual(AppCore.parseYAML(AppCore.serializeYAML(5)), 5);
  assert.strictEqual(AppCore.parseYAML(AppCore.serializeYAML('hello')), 'hello');
  assert.strictEqual(AppCore.parseYAML(AppCore.serializeYAML(true)), true);
  // A quoted string containing ": " is still one scalar line, not a mapping.
  assert.strictEqual(AppCore.parseYAML(AppCore.serializeYAML('a: b')), 'a: b');
});

// Regression: a key starting with an apostrophe fell through the quoted-key
// alternative and came back doubled and quoted ("'x" → "'''x'").
test('YAML roundtrip: keys with leading apostrophes survive', () => {
  const data = { "'x": 1, "it's": 2 };
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data);
});

// Regression: nested sequences lost their first line in the emitter's probe
// branch ([[1,2],[3]] emitted "-\n  - 2\n-\n" and roundtripped as [[2],null]).
test('YAML roundtrip: nested arrays of scalars survive', () => {
  for (const data of [
    [[1, 2], [3]],
    [[1, 2], [3, 4]],
    [1, [2, 3]],
    [{ a: 1 }, [2, 3]],
    [['a b'], [null]],
    [[[1]]],
    [[], [1]],
  ]) {
    assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data, JSON.stringify(data));
  }
  // Nested sequences stay in block style: a lone dash, then the child's lines.
  assert.match(AppCore.serializeYAML([[1, 2], [3]]), /^-\n  - 1\n  - 2\n-\n  - 3\n$/);
});

// Regression: the emitter's dash-line guard tested the padded probe line
// ("/^['"]/" never matched "  - ..."), so it was dead code. The guard now
// inlines only mapping starts ("- key: v"); sequences stay block-style.
test('YAML roundtrip: dash-line inlining applies only to mapping starts', () => {
  assert.match(AppCore.serializeYAML([{ a: 1 }, [2, 3]]), /- a: 1/);
  assert.doesNotMatch(AppCore.serializeYAML([[1], [2]]), /^- -/);
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML([{ a: 1 }, [2, 3]])), [{ a: 1 }, [2, 3]]);
});

// Regression: "- 'a: b'" was re-injected as a mapping start, so a quoted
// scalar containing ": " inside an array came back as an object.
test('YAML roundtrip: quoted scalars with colons stay scalars in arrays', () => {
  const data = ['a: b', "it's: fine", 'plain'];
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data);
});

// Regression: strings that YAML 1.1 parsers coerce (yes/no/on/off, signed
// and leading-zero numbers) must travel quoted, or other readers corrupt them.
test('YAML roundtrip: YAML 1.1 boolean-like and number-like strings are quoted', () => {
  const data = ['yes', 'no', 'on', 'off', 'y', 'n', 'Yes', 'NO', 'true', 'false', 'null',
    '01', '1.5', '+2', '1e5', 'lead'];
  const round = AppCore.parseYAML(AppCore.serializeYAML(data));
  assert.deepStrictEqual(round, data);
  for (const s of ['yes', 'no', 'on', 'off', '01', '1.5', '+2', '1e5']) {
    const out = AppCore.serializeYAML([s]);
    assert.ok(out.includes("- '" + s + "'\n"), 'expected quoted ' + JSON.stringify(s) + ' in ' + JSON.stringify(out));
  }
  // Plain strings without a special meaning stay unquoted.
  assert.match(AppCore.serializeYAML(['lead']), /- lead\n/);
});

// Special YAML characters keep their quoting: colons, hashes, dashes,
// leading/trailing whitespace, tildes and empty strings.
test('YAML roundtrip: strings with YAML special characters are quoted', () => {
  const data = ['a: b', '#c', '-d', ' x', 'x ', '~', ''];
  assert.deepStrictEqual(AppCore.parseYAML(AppCore.serializeYAML(data)), data);
  assert.match(AppCore.serializeYAML(['a: b']), /- 'a: b'\n/);
  assert.match(AppCore.serializeYAML(['#c']), /- '#c'\n/);
  assert.match(AppCore.serializeYAML(['-d']), /- '-d'\n/);
  assert.match(AppCore.serializeYAML([' x']), /- ' x'\n/);
});

// ---- NDJSON edge cases ----

test('parseNDJSON tolerates trailing newline and CRLF line endings', () => {
  assert.deepStrictEqual(AppCore.parseNDJSON('{"a":1}\n{"a":2}\n'), [{ a: 1 }, { a: 2 }]);
  assert.deepStrictEqual(AppCore.parseNDJSON('{"a":1}\r\n{"a":2}\r\n'), [{ a: 1 }, { a: 2 }]);
  assert.deepStrictEqual(AppCore.parseNDJSON('{"a":1}\r\n\r\n{"a":2}'), [{ a: 1 }, { a: 2 }]);
});

// ---- CSV with a UTF-8 BOM ----

test('parseCSV strips a leading UTF-8 BOM (Excel-exported files)', () => {
  const parsed = AppCore.parseCSV('\uFEFFname,city\nAda,London');
  assert.deepStrictEqual(parsed, [{ name: 'Ada', city: 'London' }]);
});

test('parseTSV strips a leading UTF-8 BOM too', () => {
  const parsed = AppCore.parseTSV('\uFEFFid\tname\n1\tAda');
  assert.deepStrictEqual(parsed, [{ id: '1', name: 'Ada' }]);
});

test('convert() from a BOM-prefixed CSV produces clean JSON keys', () => {
  const out = AppCore.convert('\uFEFFid,note\n1,"say ""hi"""', 'csv', 'json');
  assert.deepStrictEqual(JSON.parse(out), [{ id: '1', note: 'say "hi"' }]);
});

// ---- TSV → JSON with quotes in values ----

test('convert TSV to JSON keeps double quotes inside values (JSON-escaped)', () => {
  const out = AppCore.convert('id\tquote\n1\the said "hi"\n2\talready "quoted" text', 'tsv', 'json');
  assert.deepStrictEqual(JSON.parse(out), [
    { id: '1', quote: 'he said "hi"' },
    { id: '2', quote: 'already "quoted" text' },
  ]);
  // JSON.stringify escapes the embedded quotes; parsing restores them.
  assert.ok(out.includes('\\"hi\\"'));
});

test('convert JSON to YAML emits the block subset', () => {
  const out = AppCore.convert('[{"id":1,"tags":["red","blue"]}]', 'json', 'yaml');
  assert.deepStrictEqual(AppCore.parseYAML(out), [{ id: 1, tags: ['red', 'blue'] }]);
});
