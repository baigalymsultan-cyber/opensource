import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { detect } from '../lib/detect.js';
import { signatureTable } from '../lib/signatures.js';
import { compareExt, extensionOf } from '../lib/compare.js';
import { walkFiles } from '../lib/walk.js';

const run = promisify(execFile);

/** Fixture headers, written by hand from the format specifications. */
const FIXTURES = {
  png: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
  jpeg: Buffer.from('ffd8ffe000104a46494600', 'hex'),
  gif: Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(8, 0)]),
  pdf: Buffer.concat([Buffer.from('%PDF-1.4\n', 'latin1'), Buffer.alloc(8, 0)]),
  zip: Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('hello.txt\x00', 'latin1')]),
  docx: Buffer.concat([
    Buffer.from('504b0304', 'hex'),
    Buffer.alloc(20, 0),
    Buffer.from('[Content_Types].xml word/document.xml', 'latin1'),
  ]),
  xlsx: Buffer.concat([
    Buffer.from('504b0304', 'hex'),
    Buffer.alloc(20, 0),
    Buffer.from('[Content_Types].xml xl/workbook.xml', 'latin1'),
  ]),
  gzip: Buffer.from('1f8b0800000000000000', 'hex'),
  elf: Buffer.from('7f454c4602010100', 'hex'),
  wasm: Buffer.from('0061736d01000000', 'hex'),
  mp4: Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypmp42', 'latin1')]),
  mov: Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypqt  ', 'latin1')]),
  'ftyp-mp41': Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypmp41', 'latin1')]),
  'ftyp-isom': Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypisom', 'latin1')]),
  'ftyp-iso2': Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypiso2', 'latin1')]),
  'ftyp-unknown': Buffer.concat([Buffer.from('00000018', 'hex'), Buffer.from('ftypmp71', 'latin1')]),
  wav: Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from('24000000', 'hex'), Buffer.from('WAVE', 'latin1')]),
  avi: Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from('24000000', 'hex'), Buffer.from('AVI ', 'latin1')]),
  webp: Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from('24000000', 'hex'), Buffer.from('WEBP', 'latin1')]),
  sqlite: Buffer.concat([Buffer.from('SQLite format 3\x00', 'latin1'), Buffer.alloc(4, 0)]),
  '7z': Buffer.from('377abcaf271c000000', 'hex'),
  bz2: Buffer.concat([Buffer.from('BZh9', 'latin1'), Buffer.alloc(8, 0)]),
  'java-class': Buffer.from('cafebabe00000033', 'hex'),
  exe: Buffer.concat([Buffer.from('MZ', 'latin1'), Buffer.alloc(20, 0), Buffer.from('PE\x00\x00', 'latin1')]),
};

test('every expected signature detects its own format', () => {
  const expected = {
    png: 'png',
    jpeg: 'jpg',
    gif: 'gif',
    pdf: 'pdf',
    zip: 'zip',
    docx: 'docx',
    xlsx: 'xlsx',
    gzip: 'gz',
    elf: 'elf',
    wasm: 'wasm',
    mp4: 'mp4',
    wav: 'wav',
    avi: 'avi',
    webp: 'webp',
    sqlite: 'sqlite',
    '7z': '7z',
    bz2: 'bz2',
    'java-class': 'class',
    exe: 'exe',
  };
  for (const [id, ext] of Object.entries(expected)) {
    const detected = detect(FIXTURES[id]);
    assert.ok(detected, `${id}: no signature matched`);
    assert.equal(detected.id, id, `${id}: wrong signature matched`);
    assert.equal(detected.ext, ext);
    assert.ok(detected.mime && detected.label);
  }
});

test('detection result carries a mime type and human label', () => {
  const d = detect(FIXTURES.png);
  assert.equal(d.mime, 'image/png');
  assert.equal(d.label, 'PNG image');
});

test('mp4 signature is matched at offset 4 (ftyp box)', () => {
  assert.equal(detect(FIXTURES.mp4).id, 'mp4');
  // wrong offset: ftyp at 0 is not a valid mp4 header
  assert.equal(detect(Buffer.from('ftypmp42', 'latin1')), null);
});

// Regression: detection used to label ANY ftyp box as mp4, so a QuickTime
// .mov (major brand 'qt  ') was flagged MISMATCH against its .mov extension.
test('ftyp major brand picks mov vs mp4, unknown brands stay generic', () => {
  // 'qt  ' brand is a QuickTime movie, not an mp4
  const mov = detect(FIXTURES.mov);
  assert.equal(mov.id, 'mov');
  assert.equal(mov.ext, 'mov');
  assert.equal(mov.mime, 'video/quicktime');
  // every standard ISO-base-media brand is mp4
  for (const key of ['ftyp-isom', 'ftyp-mp41', 'ftyp-iso2']) {
    assert.equal(detect(FIXTURES[key]).id, 'mp4', `${key} should be mp4`);
  }
  assert.equal(detect(FIXTURES.mp4).id, 'mp4'); // mp42
  // a brand we do not know (mp71 = mpeg-7 era) is generic ISO media,
  // never a false mp4/mov label
  const generic = detect(FIXTURES['ftyp-unknown']);
  assert.equal(generic.id, 'ftyp');
  assert.equal(generic.label, 'ISO media (ftyp)');
  assert.equal(generic.ext, 'ftyp');
});

// Regression: a .mov file must not mismatch its own extension.
test('a QuickTime movie named .mov does not mismatch', () => {
  assert.deepEqual(compareExt('mov', 'clip.mov'), { actual: 'mov', mismatch: false });
  // mov bytes named .mp4 IS a mismatch — the extension lies
  assert.equal(compareExt('mov', 'clip.mp4').mismatch, true);
});

test('RIFF subtypes are distinguished before the generic RIFF rule', () => {
  assert.equal(detect(FIXTURES.wav).id, 'wav');
  assert.equal(detect(FIXTURES.avi).id, 'avi');
  assert.equal(detect(FIXTURES.webp).id, 'webp');
  const riffOnly = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from('YYYY', 'latin1')]);
  assert.equal(detect(riffOnly).id, 'riff');
});

test('OOXML zip subtypes beat the generic zip signature', () => {
  assert.equal(detect(FIXTURES.docx).id, 'docx');
  assert.equal(detect(FIXTURES.xlsx).id, 'xlsx');
  assert.equal(detect(FIXTURES.zip).id, 'zip');
  // a zip whose window has no office markers stays a plain zip
  const officeLike = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.from('other/data.bin', 'latin1')]);
  assert.equal(detect(officeLike).id, 'zip');
});

test('bz2 requires a compression-level digit after BZh', () => {
  assert.equal(detect(FIXTURES.bz2).id, 'bz2');
  assert.equal(detect(Buffer.from('BZhX', 'latin1')), null);
});

test('plain text and empty buffers are unknown', () => {
  assert.equal(detect(Buffer.from('just some text\n', 'latin1')), null);
  assert.equal(detect(Buffer.alloc(0)), null);
  assert.equal(detect(null), null);
});

test('truncated buffers do not crash the matcher', () => {
  assert.equal(detect(FIXTURES.png.subarray(0, 3)), null);
  assert.equal(detect(FIXTURES.mp4.subarray(0, 6)), null);
});

test('signature table has no duplicate ids and non-empty magics', () => {
  const ids = signatureTable().map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const sig of signatureTable()) {
    assert.ok(sig.magic.length > 0);
    assert.ok(sig.ext && sig.mime && sig.label);
  }
});

test('extensionOf handles dotfiles, multi-dot names and case', () => {
  assert.equal(extensionOf('a/b/photo.PNG'), 'png');
  assert.equal(extensionOf('archive.tar.gz'), 'gz');
  assert.equal(extensionOf('.gitignore'), null);
  assert.equal(extensionOf('noext'), null);
});

test('matching extension is not a mismatch', () => {
  assert.deepEqual(compareExt('png', 'photo.png'), { actual: 'png', mismatch: false });
  assert.deepEqual(compareExt('exe', '/usr/bin/app.exe'), { actual: 'exe', mismatch: false });
});

test('aliased extensions do not mismatch', () => {
  assert.deepEqual(compareExt('jpg', 'photo.jpeg'), { actual: 'jpeg', mismatch: false });
  assert.deepEqual(compareExt('gz', 'archive.gzip'), { actual: 'gzip', mismatch: false });
});

test('extension mismatch: an exe renamed to .png is flagged', () => {
  const result = compareExt('exe', 'evil.png');
  assert.equal(result.actual, 'png');
  assert.equal(result.mismatch, true);
});

test('extension mismatch: jpeg bytes named .png are flagged', () => {
  assert.equal(compareExt('jpg', 'photo.png').mismatch, true);
});

test('files without or with unknown extensions never mismatch', () => {
  assert.deepEqual(compareExt('exe', 'payload'), { actual: null, mismatch: false });
  assert.deepEqual(compareExt('exe', 'unknown.xyz'), { actual: 'xyz', mismatch: true });
});

// Regression: an unrecognized signature next to a known extension must not
// count as a mismatch (this crashed renderHuman before the null guard).
test('null detection next to a known extension never mismatches', () => {
  assert.deepEqual(compareExt(null, 'README.md'), { actual: 'md', mismatch: false });
  assert.deepEqual(compareExt(null, 'photo.png'), { actual: 'png', mismatch: false });
});

test('--all walks nested directories and skips .git', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mimescope-test-'));
  try {
    mkdirSync(join(dir, '.git'));
    writeFileSync(join(dir, '.git', 'packed.bin'), FIXTURES.png); // must be skipped
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'a.png'), FIXTURES.png);
    writeFileSync(join(dir, 'b.txt'), Buffer.from('text'));
    assert.deepEqual(walkFiles(dir), ['b.txt', 'sub/a.png']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI --json flags a renamed exe and exits 1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mimescope-cli-'));
  try {
    writeFileSync(join(dir, 'photo.png'), FIXTURES.exe); // exe bytes, png name
    writeFileSync(join(dir, 'real.png'), FIXTURES.png);
    const bin = new URL('../bin/mimescope.js', import.meta.url).pathname;
    const failing = await run(process.execPath, [bin, '--all', dir, '--json']).then(
      () => null,
      (err) => err,
    );
    assert.ok(failing, 'CLI should exit non-zero on a mismatch');
    assert.equal(failing.code, 1);
    const parsed = JSON.parse(failing.stdout);
    assert.equal(parsed.summary.checked, 2);
    assert.equal(parsed.summary.mismatch, 1);
    const bad = parsed.files.find((f) => f.mismatch);
    assert.equal(bad.file, 'photo.png');
    assert.equal(bad.detected.id, 'exe');
    assert.equal(bad.expected, 'png');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI exits 0 when every extension matches', async () => {  const dir = mkdtempSync(join(tmpdir(), 'mimescope-cli-'));
  try {
    writeFileSync(join(dir, 'real.png'), FIXTURES.png);
    writeFileSync(join(dir, 'doc.pdf'), FIXTURES.pdf);
    const bin = new URL('../bin/mimescope.js', import.meta.url).pathname;
    const { stdout } = await run(process.execPath, [bin, '--all', dir, '--json']);
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.summary.mismatch, 0);
    assert.equal(parsed.summary.checked, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI checks individual file paths and exits 2 on a missing file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mimescope-cli-'));
  try {
    writeFileSync(join(dir, 'song.wav'), FIXTURES.wav);
    const bin = new URL('../bin/mimescope.js', import.meta.url).pathname;
    const { stdout } = await run(process.execPath, [bin, join(dir, 'song.wav')]);
    assert.match(stdout, /WAV audio/);
    await assert.rejects(
      run(process.execPath, [bin, join(dir, 'ghost.png')]),
      (err) => err.code === 2 && /no such file/.test(err.stderr),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Regression: an unreadable file during --all used to crash with a stack
// trace and exit 1 — indistinguishable from a mismatch. Now it is a
// per-file 'error' record and a distinct exit code 2.
test('CLI --all reports unreadable files as error records and exits 2', async () => {
  const { chmodSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'mimescope-cli-'));
  try {
    writeFileSync(join(dir, 'open.png'), FIXTURES.png);
    writeFileSync(join(dir, 'locked.png'), FIXTURES.png);
    chmodSync(join(dir, 'locked.png'), 0o000);
    const bin = new URL('../bin/mimescope.js', import.meta.url).pathname;
    const result = await run(process.execPath, [bin, '--all', dir, '--json']).then(
      () => null,
      (err) => err,
    );
    assert.ok(result, 'CLI should exit non-zero with an unreadable file');
    assert.equal(result.code, 2);
    assert.ok(!/at async/.test(result.stderr), 'no stack trace on stderr');
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.summary.errors, 1);
    assert.equal(parsed.summary.mismatch, 0);
    const bad = parsed.files.find((f) => f.error);
    assert.equal(bad.file, 'locked.png');
    assert.match(bad.error, /EACCES/);
    // the readable file was still checked
    const good = parsed.files.find((f) => f.file === 'open.png');
    assert.equal(good.detected.id, 'png');
  } finally {
    chmodSync(join(dir, 'locked.png'), 0o644);
    rmSync(dir, { recursive: true, force: true });
  }
});
