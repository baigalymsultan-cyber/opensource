/**
 * mimescope — built-in signature table.
 *
 * Every entry is a byte pattern checked at a fixed offset (plus optional
 * secondary pattern). Pure data + a pure matcher; no filesystem, no network.
 * Magic values below were taken from the file-format specifications.
 */

export const SIGNATURES = [
  // ZIP-based Office formats first: they are ZIPs whose contents reveal the
  // real type. Markers are searched in the raw bytes (file names are stored
  // uncompressed in local headers and [Content_Types].xml references).
  {
    id: 'docx',
    label: 'Word document (OOXML)',
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    magic: '504b0304',
    markers: ['word/'],
  },
  {
    id: 'xlsx',
    label: 'Excel workbook (OOXML)',
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    magic: '504b0304',
    markers: ['xl/'],
  },
  {
    id: 'pptx',
    label: 'PowerPoint presentation (OOXML)',
    ext: 'pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    magic: '504b0304',
    markers: ['ppt/'],
  },
  {
    id: 'zip',
    label: 'ZIP archive',
    ext: 'zip',
    mime: 'application/zip',
    magic: '504b0304',
  },
  {
    id: 'zip-empty',
    label: 'ZIP archive (empty)',
    ext: 'zip',
    mime: 'application/zip',
    magic: '504b0506',
  },
  {
    id: 'zip-spanned',
    label: 'ZIP archive (spanned)',
    ext: 'zip',
    mime: 'application/zip',
    magic: '504b0708',
  },
  {
    id: 'png',
    label: 'PNG image',
    ext: 'png',
    mime: 'image/png',
    magic: '89504e470d0a1a0a',
  },
  {
    id: 'jpeg',
    label: 'JPEG image',
    ext: 'jpg',
    mime: 'image/jpeg',
    magic: 'ffd8ff',
  },
  {
    id: 'gif',
    label: 'GIF image',
    ext: 'gif',
    mime: 'image/gif',
    magic: '47494638',
  },
  {
    id: 'pdf',
    label: 'PDF document',
    ext: 'pdf',
    mime: 'application/pdf',
    magic: '255044462d',
  },
  {
    id: 'gzip',
    label: 'GZIP archive',
    ext: 'gz',
    mime: 'application/gzip',
    magic: '1f8b',
  },
  {
    id: 'elf',
    label: 'ELF binary',
    ext: 'elf',
    mime: 'application/x-elf',
    magic: '7f454c46',
  },
  {
    id: 'wasm',
    label: 'WebAssembly binary',
    ext: 'wasm',
    mime: 'application/wasm',
    magic: '0061736d',
  },
  {
    id: 'mp4',
    label: 'MP4 video (ISO base media)',
    ext: 'mp4',
    mime: 'video/mp4',
    magic: '66747970', // 'ftyp' box at offset 4
    offset: 4,
  },
  {
    id: 'wav',
    label: 'WAV audio (RIFF)',
    ext: 'wav',
    mime: 'audio/wav',
    magic: '52494646',
    magicAt8: '57415645', // 'WAVE'
  },
  {
    id: 'avi',
    label: 'AVI video (RIFF)',
    ext: 'avi',
    mime: 'video/x-msvideo',
    magic: '52494646',
    magicAt8: '41564920', // 'AVI '
  },
  {
    id: 'webp',
    label: 'WebP image (RIFF)',
    ext: 'webp',
    mime: 'image/webp',
    magic: '52494646',
    magicAt8: '57454250', // 'WEBP'
  },
  {
    id: 'riff',
    label: 'RIFF container',
    ext: 'riff',
    mime: 'application/octet-stream',
    magic: '52494646',
  },
  {
    id: 'sqlite',
    label: 'SQLite database',
    ext: 'sqlite',
    mime: 'application/vnd.sqlite3',
    magic: '53514c69746520666f726d6174203300', // "SQLite format 3\0"
  },
  {
    id: '7z',
    label: '7-Zip archive',
    ext: '7z',
    mime: 'application/x-7z-compressed',
    magic: '377abcaf271c',
  },
  {
    id: 'bz2',
    label: 'BZIP2 archive',
    ext: 'bz2',
    mime: 'application/x-bzip2',
    magic: '425a68', // 'BZh' — level digit checked in the matcher
  },
  {
    id: 'java-class',
    label: 'Java class file',
    ext: 'class',
    mime: 'application/java-vm',
    magic: 'cafebabe',
  },
  {
    id: 'exe',
    label: 'Windows executable (MZ)',
    ext: 'exe',
    mime: 'application/x-msdownload',
    magic: '4d5a',
  },
];

function hexToBytes(hex) {
  const clean = hex.replace(/\s+/g, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesAt(buf, offset, bytes) {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

/**
 * True when `buf` starts like `sig` describes.
 * BZ2 refinement: the byte after 'BZh' must be a digit 1-9.
 */
export function matchSignature(buf, sig) {
  if (!bytesAt(buf, sig.offset ?? 0, hexToBytes(sig.magic))) return false;
  if (sig.magicAt8 && !bytesAt(buf, 8, hexToBytes(sig.magicAt8))) return false;
  if (sig.id === 'bz2') {
    const level = buf[3];
    return level >= 0x31 && level <= 0x39;
  }
  if (sig.markers) {
    const window = buf.subarray(0, Math.min(buf.length, 65536));
    const text = window.toString('latin1');
    return sig.markers.some((m) => text.includes(m));
  }
  return true;
}

/** The table itself, exported for tests and tooling. */
export function signatureTable() {
  return SIGNATURES;
}
