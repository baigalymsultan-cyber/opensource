#!/usr/bin/env node
// Builds dist/index.html by inlining redaction.js into template.html.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(join(root, 'template.html'), 'utf8');
const core = readFileSync(join(root, 'redaction.js'), 'utf8');

const marker = '//__REDACTION_CORE__//';
if (!template.includes(marker)) {
  console.error('build: marker ' + marker + ' not found in template.html');
  process.exit(1);
}
// The core uses bare `export` statements; inside the inlined module the UI
// imports nothing, so strip the export line and bind the names directly.
const inline = core.replace(/^export \{[^}]*\};\s*$/m, '');
if (inline === core) {
  console.error('build: export statement not found in redaction.js');
  process.exit(1);
}
const html = template.replace(marker, () => inline);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/index.html'), html);
console.log('build: wrote dist/index.html (' + html.length + ' bytes)');
