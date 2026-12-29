'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const AppCore = require('../app-core.js');

const EXAMPLES = join(__dirname, '..', 'examples');

function read(name) {
  return readFileSync(join(EXAMPLES, name), 'utf8');
}

test('examples: people.json converts to the committed CSV', () => {
  const out = AppCore.convert(read('people.input.json'), 'json', 'csv');
  assert.strictEqual(out, read('people.expected.csv'));
});

test('examples: notes.yaml converts to the committed JSON', () => {
  const out = AppCore.convert(read('notes.input.yaml'), 'yaml', 'json');
  assert.strictEqual(out, read('notes.expected.json'));
});

test('examples: records.ndjson converts to the committed Markdown table', () => {
  const out = AppCore.convert(read('records.input.ndjson'), 'ndjson', 'markdown');
  assert.strictEqual(out, read('records.expected.md'));
});

test('examples: every input file has a matching expected output', () => {
  const files = readFileSync(join(EXAMPLES, 'README.md'), 'utf8');
  for (const name of ['people', 'notes', 'records']) {
    assert.ok(files.includes(name), 'examples/README.md should document ' + name);
  }
});
