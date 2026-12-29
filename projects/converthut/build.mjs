#!/usr/bin/env node
// Builds dist/index.html by inlining app-core.js into template.html.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(join(root, 'template.html'), 'utf8');
const core = readFileSync(join(root, 'app-core.js'), 'utf8');

const marker = '//__APP_CORE__//';
if (!template.includes(marker)) {
  console.error('build: marker ' + marker + ' not found in template.html');
  process.exit(1);
}
const html = template.replace(marker, () => core);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/index.html'), html);
console.log('build: wrote dist/index.html (' + html.length + ' bytes)');
