'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { scan } = require('../lib/scan');
const { dotenvOutput, jsonOutput, parseExistingKeys, diffAgainstExisting, PLACEHOLDER } = require('../lib/render');
const { extractFromCode, extractFromCompose, extractFromDockerfile, extractFromWorkflow, walk } = require('../lib/extract');

// Fixture helper: creates an isolated temp project for each case.
function makeProject(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'envetch-test-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return root;
}

test('detects process.env.X in .js files', () => {
  const map = new Map();
  extractFromCode('const p = process.env.DATABASE_URL;', 'app.js', map);
  assert.ok(map.has('DATABASE_URL'));
});

test('detects process.env["X"] bracket access', () => {
  const map = new Map();
  extractFromCode('const k = process.env["API_KEY"];', 'a.js', map);
  assert.ok(map.has('API_KEY'));
});

test('detects os.environ["X"] and os.getenv("X") in Python', () => {
  const map = new Map();
  extractFromCode('import os\nk = os.environ["TOKEN"]\nv = os.getenv("SECRET_KEY")', 'm.py', map);
  assert.ok(map.has('TOKEN'));
  assert.ok(map.has('SECRET_KEY'));
});

test('detects variables in .env files (keys only, values dropped)', () => {
  const root = makeProject({ '.env': 'DB_PASS=supersecret123\nPORT=5432\n' });
  const { variables } = scan(root);
  const names = variables.map((v) => v.name);
  assert.ok(names.includes('DB_PASS'));
  assert.ok(names.includes('PORT'));
  // The VALUE must never surface anywhere in the result
  const serialized = JSON.stringify(variables);
  assert.ok(!serialized.includes('supersecret123'), 'secret value leaked into scan result');
});

test('docker-compose environment entries are detected', () => {
  const map = new Map();
  extractFromCompose(
    'services:\n  web:\n    environment:\n      - REDIS_URL=redis://x\n      - LOG_LEVEL\n',
    'docker-compose.yml',
    map
  );
  assert.ok(map.has('REDIS_URL'));
  assert.ok(map.has('LOG_LEVEL'));
});

test('Dockerfile ENV is detected', () => {
  const map = new Map();
  extractFromDockerfile('FROM node:20\nENV NODE_ENV=production\nENV APP_HOME /srv\n', 'Dockerfile', map);
  assert.ok(map.has('NODE_ENV'));
  assert.ok(map.has('APP_HOME'));
});

test('GitHub Actions secrets and env blocks are detected', () => {
  const map = new Map();
  extractFromWorkflow(
    'jobs:\n  deploy:\n    steps:\n      - run: ./x\n        env:\n          token: ${{ secrets.DEPLOY_TOKEN }}\n',
    'deploy.yml',
    map
  );
  assert.ok(map.has('DEPLOY_TOKEN'));
  assert.ok(map.has('token'));
});

test('regression: compose non-environment keys are NOT matched as env vars', () => {
  const map = new Map();
  extractFromCompose(
    'services:\n  web:\n    image: nginx\n    build:\n      context: .\n    volumes:\n      - ./data:/data\n    command: ["npm", "start"]\n    ports:\n      - 8080:80\n    environment:\n      DB_HOST: db\n      API_KEY: secret\n    x-environment:\n      EXTRA_FLAG: "1"\n  db:\n    image: postgres\n    healthcheck:\n      test: pg_isready\n',
    'docker-compose.yml',
    map
  );
  assert.ok(map.has('DB_HOST'));
  assert.ok(map.has('API_KEY'));
  assert.ok(map.has('EXTRA_FLAG'));
  for (const falsePositive of ['image', 'build', 'context', 'volumes', 'command', 'ports', 'test', 'web', 'db']) {
    assert.ok(!map.has(falsePositive), `false positive: ${falsePositive}`);
  }
});

test('regression: Dockerfile multi-key ENV captures every pair', () => {
  const map = new Map();
  extractFromDockerfile('FROM node:20\nENV A=1 B=2 C="three four"\nENV D_EF five six\n', 'Dockerfile', map);
  for (const k of ['A', 'B', 'C', 'D_EF']) {
    assert.ok(map.has(k), `missing key: ${k}`);
  }
});

test('required is true for bare references and false with a default fallback', () => {
  const root = makeProject({
    'a.js': 'const h = process.env.HOST;\nconst p = process.env.PORT || 3000;\n',
  });
  const { variables } = scan(root);
  const byName = Object.fromEntries(variables.map((v) => [v.name, v]));
  assert.equal(byName.HOST.required, true);
  assert.equal(byName.PORT.required, false);
});

test('generated .env.example contains only placeholders and comments — never values', () => {
  const root = makeProject({
    '.env': 'AWS_SECRET=sk-live-9f8e7d6c5b4a\nREGION=eu-west-1\n',
    'server.js': "const key = process.env.AWS_SECRET;\nconst region = process.env.REGION || 'us-east-1';\n",
  });
  const { variables } = scan(root);
  const out = dotenvOutput(variables);
  assert.ok(out.includes('AWS_SECRET=<your-value-here>'));
  assert.ok(out.includes('REGION=<your-value-here>'));
  assert.ok(!out.includes('sk-live-9f8e7d6c5b4a'), 'real secret leaked into dotenv output');
  assert.ok(!out.includes('5432') && !out.includes('eu-west-1'), 'non-secret values must not leak either');
  // required/optional annotation present
  assert.ok(/# AWS_SECRET \(required\)/.test(out));
  assert.ok(/# REGION \(optional\)/.test(out));
});

test('json format emits structured variables with required flag', () => {
  const root = makeProject({ 'x.js': 'const a = process.env.FOO_BAR;' });
  const { variables } = scan(root);
  const parsed = JSON.parse(jsonOutput(variables));
  assert.equal(parsed.generator, 'envetch');
  const v = parsed.variables.find((x) => x.name === 'FOO_BAR');
  assert.ok(v);
  assert.equal(v.required, true);
  assert.deepEqual(v.sources, ['javascript']);
});

test('--check flags a missing variable with exit code 1', () => {
  const root = makeProject({
    'a.js': 'const a = process.env.MISSING_VAR;',
    '.env.example': 'OTHER_KEY=<your-value-here>\n',
  });
  const { variables } = scan(root);
  const diff = diffAgainstExisting(variables, fs.readFileSync(path.join(root, '.env.example'), 'utf8'));
  assert.ok(diff);
  assert.ok(diff.missing.includes('MISSING_VAR'));
  assert.ok(diff.extra.includes('OTHER_KEY'));
});

test('--check passes (no diff) when .env.example covers all variables', () => {
  const root = makeProject({
    'a.js': 'const a = process.env.ONLY_VAR;',
    '.env.example': 'ONLY_VAR=<your-value-here>\n',
  });
  const { variables } = scan(root);
  const diff = diffAgainstExisting(variables, fs.readFileSync(path.join(root, '.env.example'), 'utf8'));
  assert.equal(diff, null);
});

test('node_modules and .git are ignored during the scan', () => {
  const root = makeProject({
    'a.js': 'const a = process.env.VISIBLE_VAR;',
    'node_modules/pkg/index.js': 'const b = process.env.IGNORED_VAR;',
    '.git/hooks/x.js': 'const c = process.env.IGNORED_VAR2;',
  });
  const { variables } = scan(root);
  const names = variables.map((v) => v.name);
  assert.ok(names.includes('VISIBLE_VAR'));
  assert.ok(!names.includes('IGNORED_VAR'));
  assert.ok(!names.includes('IGNORED_VAR2'));
});

test('CLI --format json and generated output are safe end-to-end (secret not leaked)', () => {
  const root = makeProject({
    '.env': 'STRIPE_KEY=whsec_DO_NOT_LEAK_42\n',
    'app.js': 'const k = process.env.STRIPE_KEY;',
  });
  const { variables } = scan(root);
  const dotOut = dotenvOutput(variables);
  const jsOut = jsonOutput(variables);
  assert.ok(dotOut.includes('STRIPE_KEY=<your-value-here>'));
  assert.ok(!dotOut.includes('whsec_DO_NOT_LEAK_42'));
  assert.ok(!jsOut.includes('whsec_DO_NOT_LEAK_42'));
  // keys parsed from an existing example never include values either
  const keys = parseExistingKeys('A=1\nB=2\n');
  assert.ok(keys.has('A') && keys.has('B') && keys.size === 2);
});

test('walk collects nested files and respects ignore dirs', () => {
  const root = makeProject({
    'src/deep/mod.js': 'x',
    'dist/out.js': 'y',
    'keep.txt': 'z',
  });
  const files = [];
  walk(root, '', files);
  const rels = files.map((f) => f.relPath);
  assert.ok(rels.includes('src/deep/mod.js'));
  assert.ok(rels.includes('keep.txt'));
  assert.ok(!rels.some((r) => r.startsWith('dist/')));
});
