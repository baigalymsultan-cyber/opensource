#!/usr/bin/env bash
# Minimal repro: naive split('\n') vs a buffered line reader (node:readline)
# counting lines of a generated CSV. Rerunnable in one command.
set -euo pipefail

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

node -e "
const fs = require('node:fs');
let out = '';
for (let i = 0; i < 50000; i++) out += 'id,name,value\n';
fs.writeFileSync('$WORK/data.csv', out);
"

node -e "
const fs = require('node:fs');
const t0 = process.hrtime.bigint();
const n = fs.readFileSync('$WORK/data.csv', 'utf8').split('\n').length - 1;
const t1 = process.hrtime.bigint();
console.log('split:', n, 'lines in', Number(t1 - t0) / 1e6, 'ms');
"

node -e "
const fs = require('node:fs');
const readline = require('node:readline');
(async () => {
  const t0 = process.hrtime.bigint();
  const rl = readline.createInterface({ input: fs.createReadStream('$WORK/data.csv') });
  let n = 0;
  for await (const _ of rl) n++;
  const t1 = process.hrtime.bigint();
  console.log('readline:', n, 'lines in', Number(t1 - t0) / 1e6, 'ms');
})();
"
