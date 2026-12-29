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
